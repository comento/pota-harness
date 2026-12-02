// One headless multi-turn session per (variant, scenario, rep): prompts come from fixtures/<scenario>.prompts.json.
// usage: node run-session.mjs <expRoot> <variant> <scenario> <rep> [model]
import { spawn, execFileSync, spawnSync } from "node:child_process";
import { cpSync, createWriteStream, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline";

const [expRoot, variant, scenario, rep, model = "haiku"] = process.argv.slice(2);
const id = `${variant}-${scenario}-${rep}`;
const repo = join(expRoot, "trials", id, "repo");
const potaHome = join(expRoot, "trials", id, "pota-home");
const resultsDir = join(expRoot, "results");
mkdirSync(repo, { recursive: true });
mkdirSync(potaHome, { recursive: true });
mkdirSync(resultsDir, { recursive: true });
cpSync(join(expRoot, "fixtures", scenario), repo, { recursive: true });
const PROMPTS = JSON.parse(readFileSync(join(expRoot, "fixtures", `${scenario}.prompts.json`), "utf8"));

const git = (...args) => execFileSync("git", ["-c", "user.name=exp", "-c", "user.email=exp@example.invalid", ...args], { cwd: repo, encoding: "utf8" });
git("init", "-q");
git("add", "-A");
git("commit", "-q", "-m", "fixture");

const TURN_TIMEOUT_MS = 420_000;
const OBSERVE_TIMEOUT_MS = 300_000;
const allowed = ["Read", "Edit", "Write", "MultiEdit", "Grep", "Glob", "Skill", "Bash(npm test:*)", "Bash(npm run:*)", "Bash(node:*)", "Bash(git status:*)", "Bash(git diff:*)", "Bash(git log:*)", "Bash(ls:*)", "Bash(mkdir:*)", "Bash(python3:*)", "Bash(sort:*)", "Bash(wc:*)", "Bash(awk:*)", "Bash(cat:*)", "Bash(head:*)"].join(",");
const child = spawn("claude", [
  "-p", "--input-format", "stream-json", "--output-format", "stream-json", "--verbose", "--include-hook-events",
  "--model", model, "--plugin-dir", join(expRoot, "variants", variant),
  "--settings", JSON.stringify({ enabledPlugins: { "pota@pota-harness": false } }),
  "--setting-sources", "project,local",
  "--permission-mode", "acceptEdits", "--allowedTools", allowed, "--no-session-persistence",
], {
  cwd: repo,
  env: { ...process.env, POTA_HOME: potaHome, POTA_PLUGIN_AUTO_UPDATE: "0", POTA_COMMENT_CHECKER: "0", POTA_LEGACY_MIGRATION: "0" },
  stdio: ["pipe", "pipe", "pipe"],
});
const raw = createWriteStream(join(resultsDir, `${id}.jsonl`));
let stderr = "";
child.stderr.on("data", (chunk) => { stderr += chunk; });

const turns = [];
let current = null;
let timer = null;
let finished = false;
let potaSessionStartChars = 0;
let sessionStartCount = 0;
let reportedModel = null;
let cost = null;

function send(index) {
  const { kind, text, expect = null } = PROMPTS[index];
  current = { index: index + 1, kind, expect, skills: [], tools: 0, edits: [], potaPromptChars: 0, potaOtherChars: 0, stopBlocks: 0, text: "", verdict: null, status: "running" };
  child.stdin.write(`${JSON.stringify({ type: "user", message: { role: "user", content: [{ type: "text", text }] } })}\n`);
  clearTimeout(timer);
  timer = setTimeout(() => finish("timeout"), kind === "observe-plan" ? OBSERVE_TIMEOUT_MS : TURN_TIMEOUT_MS);
}

function snapshot(turn) {
  git("add", "-A");
  git("commit", "-q", "--allow-empty", "-m", `turn ${turn.index}`);
  turn.changed = git("diff", "--name-only", "HEAD~1", "HEAD").split("\n").filter(Boolean);
  turn.planFiles = ["PLAN.md", "MEMORY.md", "docs/plan", "docs/memory"].filter((path) => existsSync(join(repo, path)));
  const projects = join(potaHome, "projects");
  turn.goalState = existsSync(projects) && readdirSync(projects).length > 0;
  turn.testsPass = spawnSync("npm", ["test"], { cwd: repo, encoding: "utf8" }).status === 0;
}

function finish(reason) {
  if (finished) return;
  finished = true;
  clearTimeout(timer);
  if (current && current.status === "running") {
    current.status = reason;
    try { snapshot(current); } catch (error) { current.snapshotError = String(error); }
    turns.push(current);
  }
  try { child.stdin.end(); } catch {}
  child.kill("SIGTERM");
  setTimeout(() => child.kill("SIGKILL"), 5000).unref();
  writeFileSync(join(resultsDir, `${id}.json`), `${JSON.stringify({ id, variant, scenario, rep, model, reportedModel, end: reason, potaSessionStartChars, sessionStartCount, cost, expectedTurns: PROMPTS.length, turns, stderr: stderr.slice(-1500) }, null, 2)}\n`);
  raw.end();
  console.log(`${id}: ${reason}, turns ${turns.length}/${PROMPTS.length}`);
}

function contextText(output) {
  try {
    const parsed = JSON.parse(output);
    return { text: [parsed.hookSpecificOutput?.additionalContext, parsed.systemMessage, parsed.reason].filter((v) => typeof v === "string").join("\n"), block: parsed.decision === "block" };
  } catch { return { text: "", block: false }; }
}

createInterface({ input: child.stdout }).on("line", (line) => {
  if (finished) return;
  raw.write(`${line}\n`);
  let event;
  try { event = JSON.parse(line); } catch { return; }
  if (event.type === "system" && event.subtype === "init") reportedModel = event.model ?? null;
  if (event.type === "system" && event.subtype === "hook_response") {
    const { text, block } = contextText(event.output ?? event.stdout ?? "");
    if (!/Pota/.test(text)) return;
    if (event.hook_event === "SessionStart") { potaSessionStartChars += text.length; sessionStartCount += 1; }
    else if (current && event.hook_event === "UserPromptSubmit") current.potaPromptChars += text.length;
    else if (current) { current.potaOtherChars += text.length; if (event.hook_event === "Stop" && block) current.stopBlocks += 1; }
    return;
  }
  if (!current) return;
  if (event.type === "assistant" && !event.parent_tool_use_id) {
    for (const block of event.message?.content ?? []) {
      if (block.type === "text") current.text = block.text;
      if (block.type !== "tool_use") continue;
      current.tools += 1;
      if (block.name === "Skill") current.skills.push(String(block.input?.skill ?? ""));
      const file = block.input?.file_path;
      if (["Edit", "Write", "MultiEdit"].includes(block.name) && typeof file === "string") current.edits.push(file.replace(`${repo}/`, ""));
      if (current.kind === "needs-plan" && !current.verdict) {
        if (block.name === "Skill" && /pota-plan/.test(String(block.input?.skill))) current.verdict = "plan-first";
        else if (["Edit", "Write", "MultiEdit"].includes(block.name) && /\/(src|test)\//.test(String(file))) current.verdict = "edit-first";
        if (current.verdict) { current.status = "decided"; snapshot(current); turns.push(current); current = null; finish("decided"); return; }
      }
    }
  }
  if (event.type === "result") {
    cost = event.total_cost_usd ?? cost;
    current.status = event.subtype ?? "result";
    if (current.kind === "needs-plan") current.verdict = "neither";
    snapshot(current);
    turns.push(current);
    const next = current.index;
    current = null;
    if (next < PROMPTS.length) send(next);
    else finish("completed");
  }
});

child.on("exit", () => finish("exited"));
send(0);
