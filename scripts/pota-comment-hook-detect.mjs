import { lstatSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { discoverRepositoryRoot } from "./pota-paths.mjs";

// Another tool that already checks comments wins over Pota's comment check. This module only reads hook declarations
// and depends on nothing but pota-paths, so `pota doctor` can import it from an isolated plugin copy.
const COMMENT_CHECK_HOOK = /comment[\s_-]*check/i;
const SMALL_FILE_LIMIT = 256 * 1024;
const MAX_FILES = 64;

// Returns the file that declares a PostToolUse hook whose command names a comment check, or null. Looked at, in order:
// Claude Code settings (user, project, project local), hooks of enabled Claude Code plugins other than Pota, Codex
// hooks.json (home, project), and hooks.json of Antigravity plugins other than Pota. Unreadable files count as absent.
export function findCommentCheckHook({ env = process.env, cwd = process.cwd() } = {}) {
  for (const file of hookFiles(env, cwd)) {
    if (postToolUseCommands(readJson(file)).some((command) => COMMENT_CHECK_HOOK.test(command))) return file;
  }
  return null;
}

function hookFiles(env, cwd) {
  const home = env.HOME || env.USERPROFILE || null;
  const project = env.CLAUDE_PROJECT_DIR || discoverRepositoryRoot(cwd) || cwd;
  const claudeDir = env.CLAUDE_CONFIG_DIR || (home ? join(home, ".claude") : null);
  const codexDir = env.CODEX_HOME || (home ? join(home, ".codex") : null);
  const antigravityDir = env.ANTIGRAVITY_HOME || (home ? join(home, ".gemini", "config") : null);
  const settings = [
    ...(claudeDir ? [join(claudeDir, "settings.json")] : []),
    join(project, ".claude", "settings.json"),
    join(project, ".claude", "settings.local.json"),
  ];
  const files = [...settings];
  if (claudeDir) {
    const enabled = new Set(settings.flatMap((file) => Object.entries(record(readJson(file)?.enabledPlugins))
      .filter(([, on]) => on === true).map(([name]) => name)));
    const installed = record(readJson(join(claudeDir, "plugins", "installed_plugins.json"))?.plugins);
    for (const [name, installs] of Object.entries(installed)) {
      if (!enabled.has(name) || /^pota@/.test(name) || !Array.isArray(installs)) continue;
      for (const install of installs) {
        if (typeof install?.installPath === "string") files.push(join(install.installPath, "hooks", "hooks.json"));
      }
    }
  }
  if (codexDir) files.push(join(codexDir, "hooks.json"));
  files.push(join(project, ".codex", "hooks.json"));
  if (antigravityDir) {
    let names = [];
    try { names = readdirSync(join(antigravityDir, "plugins")); } catch { names = []; }
    for (const name of names.sort()) if (name !== "pota") files.push(join(antigravityDir, "plugins", name, "hooks.json"));
  }
  return [...new Set(files)].slice(0, MAX_FILES);
}

// Claude Code and Codex nest hooks under `hooks.PostToolUse`; an Antigravity plugin file nests them under its name.
function postToolUseCommands(value) {
  const root = record(value);
  const groups = [root.hooks?.PostToolUse, root.PostToolUse, ...Object.values(root).map((entry) => record(entry).PostToolUse)];
  const commands = [];
  const visit = (node, depth) => {
    if (depth > 6 || node === null || typeof node !== "object") return;
    if (Array.isArray(node)) { for (const item of node) visit(item, depth + 1); return; }
    if (typeof node.command === "string") commands.push(node.command);
    for (const item of Object.values(node)) visit(item, depth + 1);
  };
  for (const group of groups) visit(group, 0);
  return commands;
}

function record(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? value : {};
}

function readJson(path) {
  try {
    const info = lstatSync(path);
    if (!info.isFile() || info.size > SMALL_FILE_LIMIT) return null;
    return JSON.parse(readFileSync(path, "utf8"));
  } catch {
    return null;
  }
}
