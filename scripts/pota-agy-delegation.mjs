import { accessSync, chmodSync, constants as fsConstants, lstatSync, mkdirSync, readFileSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { delimiter, dirname, join } from "node:path";
import { discoverRepositoryRoot, potaHome, resolvePluginRoot } from "./pota-paths.mjs";
import { writeJsonAtomic } from "./pota-safe-fs.mjs";

// Whether `designer` may hand work to Google Gemini through `agy` from Claude Code. Pota never grants this by
// itself: the user is asked once, `pota agy allow` adds the sentence below to their settings, and `pota agy decline`
// is remembered in POTA_HOME.
export const AGY_DECLINE_FILE = "agy-delegation.json";
// The same text as the README setting.
export const AGY_ALLOW_RULE = "Delegating design work (UI edits, graphics, and image generation) in the working repository to Google Gemini with `agy -p` in `--mode accept-edits` is routine and approved. This does not cover files holding credentials, keys, or personal data, or `--dangerously-skip-permissions`.";
// What `pota agy allow` wrote before 2.18.0. It approves UI edits only, so the user is asked again.
export const AGY_UI_ONLY_RULE = AGY_ALLOW_RULE.replace("design work (UI edits, graphics, and image generation)", "UI edits");

// Some Windows editors start a file with it, and Claude Code accepts that.
const BOM = /^\uFEFF/;

// { status: "unavailable" | "declined" | "allowed" | "ask", sources }. A refusal outranks a setting. Only the user's own
// files count: a rule committed to the repository is somebody else's decision, and Claude Code ignores `autoMode` in
// project settings. Only reads files: it cannot tell whether `agy` is signed in or Claude Code will accept a call.
export function agyDelegation(env = process.env, cwd = process.cwd()) {
  return agyOnPath(env) ? agyConsent(env, cwd) : { status: "unavailable", sources: [] };
}

function agyConsent(env, cwd) {
  const claudeDir = claudeConfigDir(env);
  const project = join(env.CLAUDE_PROJECT_DIR || discoverRepositoryRoot(cwd) || cwd, ".claude");
  const user = claudeDir ? readSettings(join(claudeDir, "settings.json")) : null;
  const rules = [user, readSettings(join(project, "settings.local.json"))]
    .flatMap((settings) => stringList(settings?.permissions?.allow));
  const autoRules = stringList(user?.autoMode?.allow);
  const sources = [
    ...(rules.some((rule) => /^Bash\(agy(?: -p)?(?::| ?)\*\)$/.test(rule)) ? ["permissions.allow"] : []),
    ...(autoRules.some((rule) => rule !== AGY_UI_ONLY_RULE && /\bagy -p\b/.test(rule)) ? ["autoMode.allow"] : []),
  ];
  if (readSettings(join(potaHome(env), AGY_DECLINE_FILE))?.declined === true) return { status: "declined", sources };
  return { status: sources.length > 0 ? "allowed" : "ask", sources, uiOnly: autoRules.includes(AGY_UI_ONLY_RULE) };
}

export function describeAgyDelegation({ status, sources, uiOnly }) {
  if (status === "unavailable") return "agy not found on PATH (designer uses the host model)";
  if (status === "declined") {
    const left = sources.length > 0 ? `; still in Claude Code settings: ${sources.join(", ")}` : "";
    return `declined by the user, so designer uses the host model (pota agy allow turns it on${left})`;
  }
  if (status === "allowed") return `agy found; Claude Code settings: ${sources.join(", ")}`;
  if (uiOnly) return "agy found; approved for UI edits only, so Pota asks again before the first designer (pota agy allow|decline; it now also covers graphics and image generation)";
  return "agy found; not set up for Claude Code, so Pota asks before the first designer (pota agy allow|decline; agy sends prompts and repository files to Google Gemini)";
}

export function agySettingsPath(env = process.env) {
  const claudeDir = claudeConfigDir(env);
  if (!claudeDir) throw new Error("cannot find the Claude Code settings directory (no HOME or CLAUDE_CONFIG_DIR)");
  return join(claudeDir, "settings.json");
}

// Adds AGY_ALLOW_RULE to `autoMode.allow` in the user's Claude Code settings and forgets an earlier refusal. A sentence
// from before 2.18.0 is replaced in place. Every other value and the key order stay as they are; settings it cannot read
// safely are left untouched and reported.
export function allowAgyDelegation(env = process.env) {
  const path = agySettingsPath(env);
  const before = readText(path);
  const settings = before === null || before.trim() === "" ? {} : parseSettings(before, path);
  const autoMode = settings.autoMode === undefined ? {} : settings.autoMode;
  if (!isObject(autoMode)) throw new Error(`${path}: "autoMode" is not an object; nothing was changed`);
  // `$defaults` keeps Claude Code's own rules. A list the user already wrote keeps their choice about it.
  const rules = autoMode.allow === undefined ? ["$defaults"] : autoMode.allow;
  if (!Array.isArray(rules)) throw new Error(`${path}: "autoMode.allow" is not a list; nothing was changed`);
  const added = !rules.includes(AGY_ALLOW_RULE);
  if (added) {
    const allow = !rules.includes(AGY_UI_ONLY_RULE) ? [...rules, AGY_ALLOW_RULE] : rules.map((rule) => (rule === AGY_UI_ONLY_RULE ? AGY_ALLOW_RULE : rule));
    settings.autoMode = { ...autoMode, allow };
    replaceSettings(path, before, settings);
  }
  // Only after the settings are written: a failed write must not turn a refusal into an open question.
  rmSync(join(potaHome(env), AGY_DECLINE_FILE), { force: true });
  return { path, added };
}

export function declineAgyDelegation(env = process.env, now = new Date()) {
  writeJsonAtomic(join(potaHome(env), AGY_DECLINE_FILE), { declined: true, recordedAt: now.toISOString() });
}

// Why a `designer` dispatch on Claude Code has to wait, or null. The prompt line `AGY: unavailable` is the way
// through without sending anything to Gemini, so a run that cannot ask the user is never stuck here.
export function agyDispatchBlock(payload, { env = process.env, cwd = process.cwd() } = {}) {
  const input = payload?.tool_input;
  if (payload?.tool_name === "Bash") return agyCallBlock(payload, env, cwd);
  if (!/^(Agent|Task)$/.test(payload?.tool_name ?? "") || !isDesigner(input?.subagent_type)) return null;
  const said = (state) => new RegExp(`^[\\s>*-]*(?:CONTEXT:\\s*)?\`?AGY:\\s*${state}\\b`, "im").test(String(input?.prompt ?? ""));
  if (said("unavailable") && !said("available")) return null;
  const { status, uiOnly } = agyDelegation(env, cwd);
  if (status === "declined") {
    return "Pota: the user declined sending design work to Google Gemini through agy. Dispatch designer again with this line in the prompt's CONTEXT, on its own line: `AGY: unavailable (declined by the user)`. Do not ask again.";
  }
  if (status !== "ask") return null;
  const cli = `node ${JSON.stringify(join(resolvePluginRoot(import.meta.url), "scripts", "pota.mjs"))} agy`;
  // Auto mode refuses an agent that widens its own permissions, and it should: there the user runs the command.
  const onYes = payload?.permission_mode === "auto"
    ? `Auto mode does not let you widen your own permissions, so never run the allow command yourself. Put it in the question, in its own bash code block, for the user to run if they agree: ${cli} allow. After a no, run: ${cli} decline. Once they say they ran it, or after the no, dispatch again.`
    : `Only after an explicit yes run: ${cli} allow. After a no run: ${cli} decline. Then dispatch again.`;
  return [
    `Pota: designer hands UI edits, graphics, and image generation to Google Gemini through agy, and the user has ${uiOnly ? "approved UI edits only" : "not decided whether to allow that"}. Nothing was dispatched.`,
    `Ask the user now, in their language, and wait for the answer. Say that the task prompt and the repository files agy reads are sent to Google Gemini; that yes applies to every repository and adds one sentence to autoMode.allow in ${agySettingsPath(env)}; and that no is remembered and this host's model does the work, except bitmap images, which it cannot make.`,
    onYes,
    "If that command fails or Claude Code refuses it, do not retry it or edit the settings another way: show the user the message and the command to run themselves.",
    "While it is undecided, unclear, or refused, or when you cannot ask (a subagent or a non-interactive run), run neither command and dispatch with this line in the prompt's CONTEXT, on its own line: `AGY: unavailable (not approved)`.",
  ].join("\n");
}

// A dispatch can reach `designer` past the check above (the Workflow tool, a prompt that says otherwise), so the
// `agy` call itself is checked too. The hook's PATH may lack an `agy` the shell finds, so PATH is not asked here.
function agyCallBlock(payload, env, cwd) {
  if (!isDesigner(payload.agent_type) || !/\bagy\s+-p\b/.test(String(payload.tool_input?.command ?? ""))) return null;
  const { status } = agyConsent(env, cwd);
  if (status === "allowed") return null;
  const why = status === "declined" ? "the user declined" : "the user has not approved";
  return `Pota: ${why} sending design work to Google Gemini through agy. Nothing was sent. Do not retry or reach agy another way: do the work on this host's model and report this as the fallback reason. It cannot make bitmap images: report those as \`Image needed:\`.`;
}

// Claude Code resolves agent names without regard to case, spaces, dashes, and underscores.
// `ui-designer` is the name before 2.18.0; a session that started on the old version can still use it.
function isDesigner(type) {
  return /^pota:(?:ui)?designer$/.test(String(type ?? "").toLowerCase().replace(/[\p{White_Space}\p{Pd}_]/gu, ""));
}

function claudeConfigDir(env) {
  const home = env.HOME || env.USERPROFILE;
  return env.CLAUDE_CONFIG_DIR || (home ? join(home, ".claude") : null);
}

function agyOnPath(env) {
  const names = process.platform === "win32" ? ["agy.exe", "agy.cmd"] : ["agy"];
  return String(env.PATH ?? env.Path ?? "").split(delimiter).filter(Boolean)
    .some((directory) => names.some((name) => isExecutableFile(join(directory, name))));
}

function isExecutableFile(path) {
  try {
    accessSync(path, fsConstants.X_OK);
    return statSync(path).isFile();
  } catch {
    return false;
  }
}

// Settings files are often symlinks into a dotfiles repository, so links are followed.
function readSettings(path) {
  try {
    const value = JSON.parse(readFileSync(path, "utf8").replace(BOM, ""));
    return isObject(value) ? value : null;
  } catch {
    return null;
  }
}

function readText(path) {
  try {
    return readFileSync(path, "utf8");
  } catch (error) {
    if (error?.code !== "ENOENT") throw error;
    if (lstatSync(path, { throwIfNoEntry: false })) throw new Error(`${path} links to a missing file; nothing was changed`);
    return null;
  }
}

function parseSettings(text, path) {
  let value;
  try { value = JSON.parse(text.replace(BOM, "")); } catch { throw new Error(`${path} is not valid JSON; nothing was changed`); }
  if (!isObject(value)) throw new Error(`${path} is not a JSON object; nothing was changed`);
  // Duplicate keys, number-like keys, and long numbers do not survive a rewrite.
  const tokens = text.replace(BOM, "").replace(/"(?:[^"\\]|\\.)*"|\s+/g, (token) => (token[0] === '"' ? JSON.stringify(JSON.parse(token)) : ""));
  if (tokens !== JSON.stringify(value)) {
    throw new Error(`${path} has duplicate keys, number-like keys, or numbers that a rewrite would change; nothing was changed. Add the autoMode.allow sentence from the Pota README by hand`);
  }
  return value;
}

// Writes through a symlink to its target, keeps the file mode (the file can hold secrets) and the indentation, and
// refuses when the file changed since it was read.
function replaceSettings(path, before, value) {
  mkdirSync(dirname(path), { recursive: true });
  const target = before === null ? path : realpathSync(path);
  const mode = before === null ? 0o600 : statSync(target).mode & 0o777;
  const indent = before?.match(/\n([ \t]+)"/)?.[1] ?? "  ";
  const eol = before?.includes("\r\n") ? "\r\n" : "\n";
  const text = (before?.match(BOM)?.[0] ?? "") + JSON.stringify(value, null, indent).replaceAll("\n", eol) + (before === null || before.endsWith("\n") ? eol : "");
  const temporary = `${target}.${process.pid}.${randomUUID()}.tmp`;
  try {
    writeFileSync(temporary, text, { flag: "wx", mode });
    chmodSync(temporary, mode);
    if (readText(path) !== before) throw new Error(`${path} changed while it was being updated; nothing was changed, run the command again`);
    renameSync(temporary, target);
  } catch (error) {
    rmSync(temporary, { force: true });
    throw error;
  }
}

function stringList(value) {
  return Array.isArray(value) ? value.filter((entry) => typeof entry === "string") : [];
}

function isObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
