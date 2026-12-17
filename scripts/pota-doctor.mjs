#!/usr/bin/env node
import { accessSync, constants as fsConstants, lstatSync, readFileSync, readdirSync, realpathSync, statSync } from "node:fs";
import { delimiter, dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { inspectLegacyManifest, legacyDirectories, readMigrationReports } from "./pota-legacy-migration.mjs";
import { findCommentCheckHook } from "./pota-comment-hook-detect.mjs";
import { readModelFallback } from "./pota-model-fallback.mjs";
import { discoverRepositoryRoot, potaHome, resolvePluginRoot } from "./pota-paths.mjs";

// Read-only diagnostics of this plugin copy and the shared POTA_HOME. Versions of other hosts' copies are never
// compared: each host installs and updates its own copy.
export const DOCTOR_USAGE = "Usage: pota doctor [--json]";
// Every manifest that carries the release version. A surface that is absent is listed but only disagreeing versions
// fail, because each host reads its own manifest.
export const VERSION_SURFACES = ["package.json", ".claude-plugin/plugin.json", ".codex-plugin/plugin.json", "plugin.json"];
export const REQUIRED_PATHS = [
  { path: "scripts/pota.mjs", type: "file" },
  { path: "scripts/pota-state.mjs", type: "file" },
  ...["pota-memory", "pota-plan", "pota-work", "pota-review", "pota-dag"].map((name) => ({ path: `skills/${name}/SKILL.md`, type: "file" })),
  { path: "templates", type: "directory" },
];
const MIN_NODE_MAJOR = 18;
const SMALL_FILE_LIMIT = 64 * 1024;
const OFF_VALUES = new Set(["0", "false", "off", "no"]);

if (isCliEntry()) {
  try {
    const json = parseArgs(process.argv.slice(2));
    if (json === null) console.log(DOCTOR_USAGE);
    else {
      const result = await runDoctor();
      console.log(json ? JSON.stringify(result, null, 2) : formatDoctor(result).join("\n"));
      if (!result.ok) process.exitCode = 1;
    }
  } catch (error) {
    console.error(`Pota doctor error: ${error.message}`);
    process.exitCode = 2;
  }
}

export async function runDoctor({ env = process.env, pluginRoot = resolvePluginRoot(import.meta.url), nodeVersion = process.version, cwd = process.cwd() } = {}) {
  const checks = [];
  const home = potaHome(env);
  const versionRead = readJson(join(pluginRoot, "package.json"));
  const version = typeof versionRead.value?.version === "string" ? versionRead.value.version : null;

  const nodeMajor = Number(String(nodeVersion).replace(/^v/, "").split(".")[0]);
  checks.push({ label: "node", ok: Number.isInteger(nodeMajor) && nodeMajor >= MIN_NODE_MAJOR, value: `${nodeVersion} (requires >=${MIN_NODE_MAJOR})` });

  const writable = writableDirectory(home);
  checks.push({ label: "potaHome", ok: writable, value: `${home} (${writable ? "writable" : "not writable"})` });

  checks.push(versionSurfaces(pluginRoot));

  const missing = REQUIRED_PATHS.filter((entry) => !hasType(join(pluginRoot, ...entry.path.split("/")), entry.type)).map((entry) => entry.path);
  checks.push({ label: "required files", ok: missing.length === 0, value: missing.length === 0 ? "present" : `missing ${missing.join(", ")}` });

  let legacy;
  try {
    legacy = await inspectLegacyManifest({ env });
  } catch (error) {
    legacy = { status: "blocked", reason: error.message };
  }
  const leftovers = legacy.status === "none" ? legacyDirectories(env).filter((path) => hasType(path, "directory")) : [];
  checks.push({
    label: "legacy install",
    ok: legacy.status !== "blocked",
    value: legacy.status === "none" ? `none${leftovers.length > 0 ? `; leftover directories: ${leftovers.join(", ")}` : ""}`
      : legacy.status === "present" ? `present ${legacy.version} (hosts: ${legacy.hosts.join(",")})`
        : `blocked ${legacy.reason}`,
  });

  const reports = readMigrationReports({ env });
  const blockedHosts = Object.values(reports).filter((report) => report.status === "blocked").map((report) => report.host);
  checks.push({
    label: "legacy migration",
    ok: legacy.status === "none" || blockedHosts.length === 0,
    value: Object.keys(reports).length === 0 ? "none" : Object.values(reports).map((report) => `${report.host} ${report.status}`).join(", "),
  });

  return {
    ok: checks.every((check) => check.ok),
    version,
    pluginRoot,
    node: nodeVersion,
    potaHome: { path: home, writable },
    checks,
    legacyInstall: { ...legacy, leftoverDirectories: leftovers },
    migration: reports,
    pluginAutoUpdate: pluginAutoUpdateStatus(env, home),
    commentChecker: commentCheckerStatus(env, home, cwd),
    agyDelegation: agyDelegationStatus(env, cwd),
    modelFallback: modelFallbackStatus(home),
  };
}

export function formatDoctor(result) {
  const lines = [`version: ${result.version ?? "unknown"}`, `pluginRoot: ${result.pluginRoot}`];
  for (const check of result.checks) {
    lines.push(`${check.ok ? "OK" : "FAIL"} ${check.label}: ${check.value}`);
    if (check.label !== "legacy migration") continue;
    for (const report of Object.values(result.migration)) {
      const reason = report.reason ? ` (${report.reason})` : "";
      lines.push(`  ${report.host}: ${report.status}${reason} at ${report.at}, removed ${listLength(report.removed)}, kept ${listLength(report.modified)}`);
      for (const path of Array.isArray(report.modified) ? report.modified : []) lines.push(`    kept: ${path}`);
      for (const command of Array.isArray(report.manual) ? report.manual : []) lines.push(`    manual: ${command}`);
    }
  }
  lines.push(`agy-delegation: ${result.agyDelegation}`);
  lines.push(`model-fallback: ${result.modelFallback}`);
  lines.push(`plugin-auto-update: ${result.pluginAutoUpdate}`);
  lines.push(`comment-checker: ${result.commentChecker}`);
  return lines;
}

function versionSurfaces(pluginRoot) {
  const found = [];
  const absent = [];
  const invalid = [];
  for (const surface of VERSION_SURFACES) {
    const read = readJson(join(pluginRoot, ...surface.split("/")));
    if (read.status === "missing") absent.push(surface);
    else if (read.status !== "ok" || typeof read.value?.version !== "string") invalid.push(surface);
    else found.push({ surface, version: read.value.version });
  }
  const versions = [...new Set(found.map((entry) => entry.version))];
  const packageFound = found.some((entry) => entry.surface === "package.json");
  const ok = packageFound && invalid.length === 0 && versions.length === 1;
  const parts = [found.map((entry) => `${entry.surface}=${entry.version}`).join(", ") || "no readable version"];
  if (absent.length > 0) parts.push(`absent: ${absent.join(", ")}`);
  if (invalid.length > 0) parts.push(`invalid: ${invalid.join(", ")}`);
  return { label: "version surfaces", ok, value: ok ? `${versions[0]} (${parts.join("; ")})` : parts.join("; ") };
}

// A ceiling Pota set after a rejected dispatch (pota-model-fallback.mjs); "none" when nothing is recorded or it expired.
function modelFallbackStatus(home) {
  const record = readModelFallback({ home });
  return record ? `ceiling ${record.ceiling} until ${record.until} (${record.unavailableModel ?? "unknown"} unavailable; pota model clear lifts it)` : "none";
}

// pota-plugin-auto-update.mjs를 import하지 않고 동일한 설정·파일 레이아웃을 읽기 전용으로 요약한다.
export function pluginAutoUpdateStatus(env = process.env, home = potaHome(env)) {
  const raw = env?.POTA_PLUGIN_AUTO_UPDATE;
  if (typeof raw === "string" && OFF_VALUES.has(raw.trim().toLowerCase())) return "disabled";
  const config = readJson(join(home, "config.json"));
  if (config.status === "ok" && config.value?.pluginAutoUpdate === false) return "disabled";
  const root = join(home, "plugin-update");
  try {
    const info = lstatSync(root);
    if (info.isSymbolicLink() || !info.isDirectory()) return "unavailable (invalid plugin-update directory)";
  } catch {
    return "enabled (no checks recorded yet)";
  }
  const summaries = [];
  for (const host of ["claude", "codex", "antigravity"]) {
    const state = readJson(join(root, `state-${host}.json`));
    if (state.status !== "ok" || state.value?.schemaVersion !== 1) continue;
    const status = typeof state.value.lastStatus === "string" ? cleanInline(state.value.lastStatus, 32) : "";
    if (!status) continue;
    const version = typeof state.value.currentVersion === "string" ? cleanInline(state.value.currentVersion, 32) : "";
    const lastError = typeof state.value.lastError === "string" ? cleanInline(state.value.lastError, 120) : "";
    if (status === "failed" && lastError) summaries.push(`${host} failed (${lastError})`);
    else {
      const checked = typeof state.value.lastCheckedAt === "string" && /^\d{4}-\d{2}-\d{2}T/.test(state.value.lastCheckedAt)
        ? ` as of ${state.value.lastCheckedAt.slice(0, 10)}` : "";
      summaries.push(version ? `${host} ${status} ${version}${checked}` : `${host} ${status}${checked}`);
    }
  }
  return summaries.length > 0 ? summaries.join(", ") : "enabled (no checks recorded yet)";
}

function cleanInline(value, limit) {
  return value.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, " ").trim().slice(0, limit);
}

// The same on/off rule and file layout as the comment-checker module, read without importing it; the hook detection
// is the shared dependency-free module.
function commentCheckerStatus(env, home, cwd) {
  const raw = typeof env.POTA_COMMENT_CHECKER === "string" ? env.POTA_COMMENT_CHECKER.trim().toLowerCase() : "";
  if (OFF_VALUES.has(raw)) return "disabled";
  const config = readJson(join(home, "config.json"));
  if (config.status === "ok" && config.value?.commentChecker === false) return "disabled";
  const always = raw === "always" || (config.status === "ok" && config.value?.commentChecker === "always");
  const other = always ? null : findCommentCheckHook({ env, cwd });
  if (other) return `deferred (another comment check hook in ${other})`;
  const root = join(home, "tools", "comment-checker");
  let entries = [];
  try { entries = readdirSync(root); } catch { entries = []; }
  for (const entry of entries.filter((name) => /^v\d+\.\d+\.\d+$/.test(name)).sort().reverse()) {
    if (["comment-checker", "comment-checker.exe"].some((name) => hasType(join(root, entry, name), "file"))) return `ready ${entry.slice(1)}`;
  }
  const lastError = readJson(join(root, "state.json")).value?.lastError;
  return typeof lastError === "string" && lastError.length > 0
    ? `not downloaded (last attempt failed: ${lastError})`
    : "not downloaded yet (fetched in the background at the first checked edit)";
}

// Whether `ui-designer` can hand work to Gemini through `agy` from Claude Code. Only reads files: it cannot tell whether
// `agy` is signed in or whether Claude Code will accept a call. Claude Code reads `autoMode` from the user settings
// only, and permission rules from the project settings too.
export function agyDelegationStatus(env = process.env, cwd = process.cwd()) {
  const names = process.platform === "win32" ? ["agy.exe", "agy.cmd"] : ["agy"];
  const found = String(env.PATH ?? env.Path ?? "").split(delimiter).filter(Boolean)
    .some((directory) => names.some((name) => isExecutableFile(join(directory, name))));
  if (!found) return "agy not found on PATH (ui-designer uses the host model)";
  const home = env.HOME || env.USERPROFILE;
  const claudeDir = env.CLAUDE_CONFIG_DIR || (home ? join(home, ".claude") : null);
  const project = join(env.CLAUDE_PROJECT_DIR || discoverRepositoryRoot(cwd) || cwd, ".claude");
  const user = claudeDir ? readJson(join(claudeDir, "settings.json")).value : null;
  const rules = [user, ...["settings.json", "settings.local.json"].map((name) => readJson(join(project, name)).value)]
    .flatMap((settings) => stringList(settings?.permissions?.allow));
  const configured = [
    ...(rules.some((rule) => /^Bash\(agy\b/.test(rule)) ? ["permissions.allow"] : []),
    ...(stringList(user?.autoMode?.allow).some((rule) => /\bagy\b/.test(rule)) ? ["autoMode.allow"] : []),
  ];
  return configured.length > 0
    ? `agy found; Claude Code settings: ${configured.join(", ")}`
    : "agy found; no Claude Code setting for it, so Claude Code may ask or refuse (README: Delegation; sends prompts and repository files to Google Gemini)";
}

function stringList(value) {
  return Array.isArray(value) ? value.filter((entry) => typeof entry === "string") : [];
}

function isExecutableFile(path) {
  try {
    accessSync(path, fsConstants.X_OK);
    return statSync(path).isFile();
  } catch {
    return false;
  }
}

function writableDirectory(path) {
  let current = path;
  while (true) {
    try {
      if (!lstatSync(current).isDirectory() && !isDirectoryThroughLink(current)) return false;
      accessSync(current, fsConstants.W_OK);
      return true;
    } catch (error) {
      if (error?.code !== "ENOENT") return false;
      const parent = dirname(current);
      if (parent === current) return false;
      current = parent;
    }
  }
}

function isDirectoryThroughLink(path) {
  try { return lstatSync(realpathSync(path)).isDirectory(); } catch { return false; }
}

function hasType(path, type) {
  try {
    const info = lstatSync(path);
    return type === "directory" ? info.isDirectory() : info.isFile();
  } catch {
    return false;
  }
}

function readJson(path) {
  let info;
  try { info = lstatSync(path); } catch (error) { return { status: error?.code === "ENOENT" ? "missing" : "invalid" }; }
  if (!info.isFile() || info.size > SMALL_FILE_LIMIT) return { status: "invalid" };
  try { return { status: "ok", value: JSON.parse(readFileSync(path, "utf8")) }; } catch { return { status: "invalid" }; }
}

function listLength(value) {
  return Array.isArray(value) ? value.length : 0;
}

function parseArgs(args) {
  let json = false;
  for (const arg of args) {
    if (arg === "--help" || arg === "help") return null;
    if (arg === "--json" && !json) json = true;
    else throw new Error(`Unexpected argument: ${arg}\n${DOCTOR_USAGE}`);
  }
  return json;
}

function isCliEntry() {
  if (!process.argv[1]) return false;
  try {
    return realpathSync(fileURLToPath(import.meta.url)) === realpathSync(process.argv[1]);
  } catch {
    return import.meta.url === pathToFileURL(process.argv[1]).href;
  }
}
