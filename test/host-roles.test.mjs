import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { AGY_ALLOW_RULE } from "../scripts/pota-agy-delegation.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const read = (path) => readFileSync(join(root, path), "utf8");
const names = ["explorer", "designer", "worker"];
const split = (text) => {
  const match = text.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
  assert.ok(match, "frontmatter present");
  return { front: match[1], body: match[2] };
};

test("each role body is byte-identical across the Claude, Antigravity, and role-file surfaces", () => {
  for (const name of names) {
    const claude = split(read(`claude/agents/${name}.md`)).body;
    assert.equal(split(read(`agents/${name}.md`)).body, claude, `agents/${name}.md`);
    assert.equal(read(`skills/pota-work/roles/${name}.md`), claude.replace(/^\n+/, ""), `roles/${name}.md`);
    assert.ok(read(`skills/pota-work/roles/${name}.md`).startsWith(`# ${name}\n`));
  }
});

test("Antigravity agents use the array-tools frontmatter with no model", () => {
  const tools = {
    explorer: "[read_file, run_command]",
    "designer": "[read_file, edit_file, write_file, run_command, generate_image]",
    worker: "[read_file, edit_file, write_file, run_command]",
  };
  for (const name of names) {
    const { front } = split(read(`agents/${name}.md`));
    const claudeDescription = split(read(`claude/agents/${name}.md`)).front.match(/^description: (.+)$/m)[1];
    assert.equal(front, `name: ${name}\ndescription: ${claudeDescription}\nsubagent: true\nmainAgent: false\ntools: ${tools[name]}`);
    assert.match(front, /^tools: \[/m);
    assert.doesNotMatch(front, /^model:/m);
  }
});

test("manifests keep Claude agents under claude/agents and Codex without an agents key", () => {
  const claude = JSON.parse(read(".claude-plugin/plugin.json"));
  assert.deepEqual(claude.agents, ["./claude/agents/explorer.md", "./claude/agents/designer.md", "./claude/agents/worker.md"]);
  const codex = JSON.parse(read(".codex-plugin/plugin.json"));
  assert.equal("agents" in codex, false);
});

test("both delegation files describe per-host role definitions with the same bullet", () => {
  const bullets = [];
  for (const path of ["skills/pota-plan/delegation.md", "skills/pota-work/delegation.md"]) {
    const text = read(path);
    for (const needle of [
      "pota://skills/pota-work/roles/explorer.md",
      "pota://skills/pota-work/roles/designer.md",
      "pota://skills/pota-work/roles/worker.md",
      "invoke_subagent",
      "~/.codex/agents",
    ]) {
      assert.ok(text.includes(needle), `${path} mentions ${needle}`);
    }
    const bullet = text.split("\n").find((line) => line.startsWith("- Role definitions per host:"));
    assert.ok(bullet, `${path} has the bullet`);
    bullets.push(bullet);
  }
  assert.equal(bullets[0], bullets[1]);
});

test("skills/pota-work/roles holds only the three role files", () => {
  assert.deepEqual(readdirSync(join(root, "skills/pota-work/roles")).sort(), ["designer.md", "explorer.md", "worker.md"]);
  assert.ok(existsSync(join(root, "agents/explorer.md")) && existsSync(join(root, "agents/designer.md")) && existsSync(join(root, "agents/worker.md")));
});

const roleText = read("skills/pota-work/roles/designer.md");
const agyCommand = roleText.match(/```sh\n(agy -p .*)\n```/)?.[1];

test("the agy command limits the shell to listing files and never skips permissions", () => {
  assert.ok(agyCommand, "the role has one agy command");
  assert.doesNotMatch(agyCommand, /dangerously-skip-permissions/);
  for (const flag of ["--mode accept-edits", "--disable-slash-commands", "--print-timeout 5m", "--output-format json"]) {
    assert.ok(agyCommand.includes(flag), flag);
  }
  const settings = JSON.parse(agyCommand.match(/--settings '(.+)'$/)[1]);
  assert.equal(settings.allowNonWorkspaceAccess, false);
  assert.deepEqual(settings.permissions.allow, ["command(ls)", "command(git ls-files)"]);
  // agy matches each whitespace-separated token of a `regex:` rule as ^(?:pattern)$ against the command prefix. A denied
  // command is reported back to the model; a command no rule covers ends the whole headless run.
  const denied = (command) => settings.permissions.deny.some((rule) => {
    const patterns = rule.match(/^command\(regex:(.+)\)$/)[1].split(" ");
    const tokens = command.split(" ");
    return patterns.every((pattern, index) => tokens[index] !== undefined && new RegExp(`^(?:${pattern})$`).test(tokens[index]));
  });
  for (const command of ["cat .env", "npm run build", "git diff", "git add -A", "git -c core.pager=cat log", "grep x", "gh pr list", "/bin/ls", "lsof"]) {
    assert.equal(denied(command), command !== "lsof", command);
  }
  for (const command of ["ls", "ls src", "git ls-files"]) assert.equal(denied(command), false, command);
});

test("designer judges an agy run by its output and diff, not by exit code 0", () => {
  const failure = roleText.split("\n").find((line) => line.startsWith("5. "));
  for (const needle of ["Exit code 0", '"status": "SUCCESS"', "do not prove success", "`response` is empty", "`denied_actions`", "`auto-denied`", "`no output produced`", "`writeScope` has no new change"]) {
    assert.ok(failure.includes(needle), needle);
  }
  assert.match(roleText, /Check the `writeScope` diff after every run, failed ones included: a failed run may already have edited files/);
  assert.match(roleText, /Never revert changes that were there before or that belong to others/);
  assert.match(roleText, /If Claude Code denies the `agy` call, do not retry it, reword it, or reach `agy` through another tool or script/);
  assert.match(roleText, /Fallback: <Claude Code \| agy>: <original message>/);
  assert.match(roleText, /--conversation <conversation_id>/);
  assert.match(roleText, /sends the prompt and every file it reads to Google Gemini/);
  assert.match(roleText, /contains only this command, starting with `agy -p`/);
});

test("designer makes bitmaps through agy's image generator and never substitutes them", () => {
  const section = roleText.slice(roleText.indexOf("Bitmap images:\n"), roleText.indexOf("When `agy` does not finish:"));
  for (const needle of ["On Antigravity, call `generate_image` yourself", "`image-generator` subagent", "`IMAGE: <absolute path>`", "Copy only that file into `writeScope`", "alpha channel", "`GenerateImage`", "Do not continue that conversation without subagents", "Never edit the user's hooks", "Never substitute an SVG, a placeholder, or a downloaded file", "for any reason", "Do not report a missing bitmap as `ESCALATE:`", "`Image needed: <target path> | <image prompt> | <original message>`"]) {
    assert.ok(section.includes(needle), needle);
  }
  assert.match(roleText, /For work other than a bitmap image, if `denied_actions` names only `Subagent`/);
  assert.match(roleText, /`heavy-design`\) is software architecture and never belongs to it/);
  for (const path of ["skills/pota-plan/delegation.md", "skills/pota-work/delegation.md"]) {
    const bullet = read(path).split("\n").find((line) => line.startsWith("- Use `designer` for visual design"));
    assert.match(bullet, /never takes a `kind: "design"` task/, path);
    assert.match(bullet, /reports `Image needed:`, do not re-dispatch it one tier up/, path);
  }
});

test("both delegation files check agy once and pass the result on with the same bullet", () => {
  const bullets = ["skills/pota-plan/delegation.md", "skills/pota-work/delegation.md"]
    .map((path) => read(path).split("\n").find((line) => line.startsWith("- Check `agy` once per session")));
  assert.ok(bullets[0]);
  assert.equal(bullets[0], bullets[1]);
  for (const needle of ["send the first `designer` alone", "AGY: available", "AGY: unavailable (<who refused>: <reason>)", "pota agy status", "pota agy allow", "pota agy decline", "explicit yes", "PreToolUse", "Google Gemini"]) {
    assert.ok(bullets[0].includes(needle), needle);
  }
});

test("every README shows the same agy settings and says files go to Google Gemini", () => {
  for (const locale of ["", ".ko", ".ja", ".zh", ".es", ".fr", ".de", ".pt"]) {
    const text = read(`README${locale}.md`);
    const section = text.slice(text.indexOf("### Gemini Delegation From Claude Code"));
    const [auto, manual] = [...section.matchAll(/```json\n([\s\S]*?)\n```/g)].map((match) => JSON.parse(match[1]));
    assert.equal(auto.autoMode.allow[0], "$defaults", locale);
    assert.match(auto.autoMode.allow[1], /`agy -p`.*does not cover files holding credentials/, locale);
    assert.deepEqual(manual, { permissions: { allow: ["Bash(agy -p *)"], deny: ["Bash(agy *--dangerously-skip-permissions*)"] } }, locale);
    assert.equal(auto.autoMode.allow[1], AGY_ALLOW_RULE, locale);
    for (const command of ["pota agy allow", "pota agy decline", "pota agy status"]) assert.ok(section.includes(command), `${locale} ${command}`);
    assert.match(section, /\*\*[^*]*Google Gemini[^*]*\*\*/, locale);
  }
});
