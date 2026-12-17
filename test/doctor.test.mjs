import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFile, mkdir, mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import test from "node:test";
import { formatDoctor, REQUIRED_PATHS, runDoctor, VERSION_SURFACES } from "../scripts/pota-doctor.mjs";
import { runLegacyRemoval } from "../scripts/pota-legacy-migration.mjs";
import { isolatedEnv, withLegacyInstall } from "./support/legacy-install.mjs";

// The doctor and the modules it loads, copied into each fixture plugin root so the CLI resolves that root.
const DOCTOR_SCRIPTS = ["pota-doctor.mjs", "pota-agy-delegation.mjs", "pota-comment-hook-detect.mjs", "pota-legacy-migration.mjs", "pota-paths.mjs", "pota-safe-fs.mjs", "pota-lifecycle-lock.mjs", "pota-model-fallback.mjs", "pota-model-tier.mjs"];

// A plugin copy in the final 2.0.0 layout, built from the doctor's own data so it does not depend on this checkout.
async function createPluginRoot(temp, version = "2.0.0") {
  const root = join(temp, "plugin");
  for (const surface of VERSION_SURFACES) {
    const path = join(root, ...surface.split("/"));
    await mkdir(resolve(path, ".."), { recursive: true });
    await writeFile(path, `${JSON.stringify({ name: "pota", version }, null, 2)}\n`);
  }
  for (const entry of REQUIRED_PATHS) {
    const path = join(root, ...entry.path.split("/"));
    if (entry.type === "directory") await mkdir(path, { recursive: true });
    else {
      await mkdir(resolve(path, ".."), { recursive: true });
      await writeFile(path, "// fixture\n");
    }
  }
  for (const name of DOCTOR_SCRIPTS) await copyFile(resolve("scripts", name), join(root, "scripts", name));
  return root;
}

async function withPlugin(operation) {
  const temp = await mkdtemp(join(tmpdir(), "pota-doctor-"));
  try {
    const env = isolatedEnv(temp, join(temp, "home"));
    await operation({ temp, env, root: await createPluginRoot(temp) });
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
}

function doctorCli(root, env, ...args) {
  return spawnSync(process.execPath, [join(root, "scripts", "pota-doctor.mjs"), ...args], { encoding: "utf8", env });
}

function line(lines, prefix) {
  return lines.find((candidate) => candidate.startsWith(prefix));
}

test("a healthy plugin copy passes with English labels and exit 0, as text and as JSON", async () => {
  await withPlugin(async ({ temp, env, root }) => {
    const result = await runDoctor({ env, pluginRoot: root, nodeVersion: "v22.11.0" });
    assert.equal(result.ok, true, JSON.stringify(result.checks));
    const lines = formatDoctor(result);
    assert.equal(lines[0], "version: 2.0.0");
    assert.equal(lines[1], `pluginRoot: ${root}`);
    assert.equal(line(lines, "OK node"), "OK node: v22.11.0 (requires >=18)");
    assert.match(line(lines, "OK potaHome"), /\(writable\)$/);
    assert.equal(line(lines, "OK version surfaces"), `OK version surfaces: 2.0.0 (${VERSION_SURFACES.map((surface) => `${surface}=2.0.0`).join(", ")})`);
    assert.equal(line(lines, "OK required files"), "OK required files: present");
    assert.equal(line(lines, "OK legacy install"), "OK legacy install: none");
    assert.equal(line(lines, "OK legacy migration"), "OK legacy migration: none");
    assert.equal(lines.at(-3), "model-fallback: none");
    assert.equal(lines.at(-2), "plugin-auto-update: enabled (no checks recorded yet)");
    assert.equal(lines.at(-1), "comment-checker: disabled");

    // Another comment check hook in the Claude Code settings is reported; `always` keeps Pota's own check.
    const settings = join(env.CLAUDE_CONFIG_DIR, "settings.json");
    await mkdir(env.CLAUDE_CONFIG_DIR, { recursive: true });
    await writeFile(settings, JSON.stringify({ hooks: { PostToolUse: [{ matcher: "Edit", hooks: [{ type: "command", command: "~/.claude/hooks/comment-checker.sh" }] }] } }));
    const on = { ...env };
    delete on.POTA_COMMENT_CHECKER;
    assert.equal(formatDoctor(await runDoctor({ env: on, pluginRoot: root, cwd: temp })).at(-1), `comment-checker: deferred (another comment check hook in ${settings})`);
    assert.match(formatDoctor(await runDoctor({ env: { ...on, POTA_COMMENT_CHECKER: "always" }, pluginRoot: root, cwd: temp })).at(-1), /^comment-checker: not downloaded yet/);
    await rm(settings);

    const text = doctorCli(root, env);
    assert.equal(text.status, 0, text.stdout + text.stderr);
    const json = doctorCli(root, env, "--json");
    assert.equal(json.status, 0, json.stderr);
    const parsed = JSON.parse(json.stdout);
    assert.equal(parsed.ok, true);
    assert.equal(parsed.version, "2.0.0");
    assert.equal(parsed.pluginAutoUpdate, "enabled (no checks recorded yet)");
    assert.equal(await realpath(parsed.pluginRoot), await realpath(root));
    assert.deepEqual(parsed.checks.map((check) => check.label), ["node", "potaHome", "version surfaces", "required files", "legacy install", "legacy migration"]);
    assert.equal(doctorCli(root, env, "--bogus").status, 2);
  });
});

test("doctor reports plugin-auto-update opt-out and recorded host states without affecting ok", async () => {
  await withPlugin(async ({ env, root }) => {
    const disabledEnv = await runDoctor({ env: { ...env, POTA_PLUGIN_AUTO_UPDATE: "0", POTA_AUTO_UPGRADE: "1" }, pluginRoot: root });
    assert.equal(disabledEnv.ok, true);
    assert.equal(disabledEnv.pluginAutoUpdate, "disabled");
    assert.equal(formatDoctor(disabledEnv).at(-2), "plugin-auto-update: disabled");

    // 1.x autoUpgrade is ignored; pluginAutoUpdate: false disables
    await mkdir(env.POTA_HOME, { recursive: true });
    await writeFile(join(env.POTA_HOME, "config.json"), JSON.stringify({ autoUpgrade: false }));
    assert.equal((await runDoctor({ env, pluginRoot: root })).pluginAutoUpdate, "enabled (no checks recorded yet)");
    await writeFile(join(env.POTA_HOME, "config.json"), JSON.stringify({ pluginAutoUpdate: false }));
    assert.equal((await runDoctor({ env, pluginRoot: root })).pluginAutoUpdate, "disabled");
    await rm(join(env.POTA_HOME, "config.json"));

    const updateDir = join(env.POTA_HOME, "plugin-update");
    await mkdir(updateDir, { recursive: true });
    await writeFile(join(updateDir, "state-claude.json"), JSON.stringify({
      schemaVersion: 1,
      host: "claude",
      currentVersion: "2.6.5",
      lastStatus: "updated",
    }));
    await writeFile(join(updateDir, "state-codex.json"), JSON.stringify({
      schemaVersion: 1,
      host: "codex",
      currentVersion: "2.6.4",
      lastStatus: "failed",
      lastError: "network timeout",
    }));
    const recorded = await runDoctor({ env, pluginRoot: root });
    assert.equal(recorded.ok, true, "plugin-auto-update failures never fail doctor");
    assert.equal(recorded.pluginAutoUpdate, "claude updated 2.6.5, codex failed (network timeout)");
    // The recorded version is the one seen at the last check, so the line says when that was.
    await writeFile(join(updateDir, "state-antigravity.json"), JSON.stringify({
      schemaVersion: 1, host: "antigravity", currentVersion: "2.9.0", lastStatus: "up-to-date", lastCheckedAt: "2026-12-02T00:18:26.825Z",
    }));
    assert.equal((await runDoctor({ env, pluginRoot: root })).pluginAutoUpdate, "claude updated 2.6.5, codex failed (network timeout), antigravity up-to-date 2.9.0 as of 2026-12-02");
    await rm(join(updateDir, "state-antigravity.json"));
    const lines = formatDoctor(recorded);
    assert.equal(lines.at(-2), "plugin-auto-update: claude updated 2.6.5, codex failed (network timeout)");
    assert.equal(lines.at(-1), "comment-checker: disabled");
  });
});

test("a missing required file or disagreeing version surfaces fail with exit 1; an absent surface is only listed", async () => {
  await withPlugin(async ({ env, root }) => {
    await rm(join(root, "scripts", "pota-state.mjs"));
    const missing = doctorCli(root, env);
    assert.equal(missing.status, 1);
    assert.match(missing.stdout, /^FAIL required files: missing scripts\/pota-state\.mjs$/m);

    await writeFile(join(root, "scripts", "pota-state.mjs"), "// fixture\n");
    await writeFile(join(root, "plugin.json"), `${JSON.stringify({ name: "pota", version: "2.0.1" })}\n`);
    const mismatch = doctorCli(root, env, "--json");
    assert.equal(mismatch.status, 1);
    const surfaces = JSON.parse(mismatch.stdout).checks.find((check) => check.label === "version surfaces");
    assert.equal(surfaces.ok, false);
    assert.match(surfaces.value, /plugin\.json=2\.0\.1/);

    await rm(join(root, "plugin.json"));
    const absent = await runDoctor({ env, pluginRoot: root });
    assert.equal(absent.ok, true);
    assert.match(line(formatDoctor(absent), "OK version surfaces"), /absent: plugin\.json\)$/);
  });
});

test("a legacy npm install is reported as present, blocked, or kept after migration", async () => {
  await withLegacyInstall({}, async (install) => {
    const root = await createPluginRoot(install.temp);
    const present = doctorCli(root, install.env);
    assert.equal(present.status, 0, present.stdout);
    assert.match(present.stdout, /^OK legacy install: present 1\.4\.0 \(hosts: codex,claude,antigravity\)$/m);

    const modified = install.target("claude-command-plan").path;
    await writeFile(modified, "edited\n");
    await runLegacyRemoval({ env: { ...install.env, POTA_CLAUDE_CLI: "none" }, now: new Date("2026-11-23T00:00:00Z"), host: "all" });
    const blocked = doctorCli(root, install.env);
    assert.equal(blocked.status, 1);
    assert.match(blocked.stdout, /^FAIL legacy migration: codex completed, claude blocked, antigravity completed$/m);
    assert.match(blocked.stdout, /^ {2}claude: blocked \(host-unregister-failed\) at 2026-11-23T00:00:00\.000Z, removed 0, kept 0$/m);
    assert.match(blocked.stdout, /^ {4}manual: claude plugin uninstall pota@pota --scope user$/m);

    await runLegacyRemoval({ env: install.env, now: new Date("2026-11-23T01:00:00Z"), host: "claude" });
    const kept = doctorCli(root, install.env);
    assert.equal(kept.status, 0, kept.stdout);
    assert.ok(kept.stdout.split("\n").includes(`    kept: ${modified}`));

    await writeFile(install.manifestPath, "{broken");
    const invalid = doctorCli(root, install.env, "--json");
    assert.equal(invalid.status, 1);
    assert.deepEqual(JSON.parse(invalid.stdout).legacyInstall, { status: "blocked", reason: "manifest-invalid", version: null, leftoverDirectories: [] });
  });
});

test("doctor reports whether Claude Code is set up for agy delegation without affecting ok", async () => {
  await withPlugin(async ({ temp, env, root }) => {
    const bin = join(temp, "bin");
    const project = join(temp, "project");
    await mkdir(bin);
    await mkdir(join(project, ".claude"), { recursive: true });
    await mkdir(env.CLAUDE_CONFIG_DIR, { recursive: true });
    const run = async () => {
      const result = await runDoctor({ env: { ...env, PATH: bin, CLAUDE_PROJECT_DIR: project }, pluginRoot: root, cwd: project });
      assert.equal(result.ok, true);
      assert.equal(line(formatDoctor(result), "agy-delegation:"), `agy-delegation: ${result.agyDelegation}`);
      return result.agyDelegation;
    };
    assert.equal(await run(), "agy not found on PATH (ui-designer uses the host model)");

    await writeFile(join(bin, process.platform === "win32" ? "agy.cmd" : "agy"), "", { mode: 0o755 });
    assert.match(await run(), /^agy found; not set up for Claude Code.*Google Gemini\)$/);

    // Claude Code ignores autoMode in project settings, so it does not count there.
    const write = (directory, settings) => writeFile(join(directory, "settings.json"), JSON.stringify(settings));
    const autoMode = { allow: ["$defaults", "Delegating UI edits with `agy -p` is approved."] };
    await write(join(project, ".claude"), { autoMode });
    assert.match(await run(), /not set up for Claude Code/);
    // A rule committed to the repository is not this user's consent; the same rule in their local settings is.
    await write(join(project, ".claude"), { permissions: { allow: ["Bash(agy -p *)"] } });
    assert.match(await run(), /not set up for Claude Code/);
    await writeFile(join(project, ".claude", "settings.local.json"), JSON.stringify({ permissions: { allow: ["Bash(agy -p *)"] } }));
    assert.equal(await run(), "agy found; Claude Code settings: permissions.allow");
    await write(env.CLAUDE_CONFIG_DIR, { autoMode });
    assert.equal(await run(), "agy found; Claude Code settings: permissions.allow, autoMode.allow");
    await write(env.CLAUDE_CONFIG_DIR, { permissions: { allow: "agy" }, autoMode: { allow: "agy" } });
    assert.equal(await run(), "agy found; Claude Code settings: permissions.allow");
  });
});
