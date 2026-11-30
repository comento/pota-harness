import assert from "node:assert/strict";
import { spawn as spawnProcess, spawnSync } from "node:child_process";
import { createServer } from "node:http";
import { existsSync, realpathSync } from "node:fs";
import {
  chmod,
  cp,
  lstat,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  realpath,
  rm,
  symlink,
  utimes,
  writeFile,
} from "node:fs/promises";
import { hostname, tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import test from "node:test";
import { createHash } from "node:crypto";
import {
  BACKOFF_BASE_MS,
  BACKOFF_MAX_MS,
  CHECK_INTERVAL_MS,
  DEFAULT_REMOTE_PACKAGE_URL,
  LOCK_MAX_AGE_MS,
  SPAWN_THROTTLE_MS,
  SUPPORTED_HOSTS,
  claimUpdateNotice,
  compareSemver,
  detectInstalledPlugin,
  fetchRemoteVersion,
  isPluginAutoUpdateEnabled,
  parseSemver,
  pluginAutoUpdatePaths,
  runPluginAutoUpdate,
  sessionStartPluginAutoUpdate,
  updateNoticeLine,
} from "../scripts/pota-plugin-auto-update.mjs";
import { runStateResult } from "../scripts/pota-state.mjs";
import { runAntigravityHook } from "../scripts/pota-state-antigravity.mjs";
import { createLegacyInstall } from "./support/legacy-install.mjs";

const posix = process.platform !== "win32";
const NOW = new Date("2026-11-30T00:00:00.000Z");
const at = (offsetMs) => new Date(NOW.getTime() + offsetMs);

function isolatedEnv(temp, home, extra = {}) {
  return {
    PATH: process.env.PATH ?? "",
    ...(process.env.SystemRoot ? { SystemRoot: process.env.SystemRoot } : {}),
    HOME: home,
    USERPROFILE: home,
    POTA_HOME: join(home, ".pota"),
    CLAUDE_HOME: join(home, ".claude"),
    CLAUDE_CONFIG_DIR: join(home, ".claude"),
    CODEX_HOME: join(home, ".codex"),
    CODEX_CONFIG_PATH: join(home, ".codex", "config.toml"),
    ANTIGRAVITY_HOME: join(home, ".gemini", "config"),
    ANTIGRAVITY_CLI_HOME: join(home, ".gemini", "antigravity-cli"),
    POTA_CLAUDE_CLI: "none",
    POTA_CODEX_CLI: "none",
    POTA_AGY_CLI: "none",
    POTA_COMMENT_CHECKER: "0",
    LANG: "en_US.UTF-8",
    ...extra,
  };
}

async function withWorkspace(fn) {
  const temp = await mkdtemp(join(tmpdir(), "pota-auto-update-"));
  const home = join(temp, "home");
  await mkdir(home, { recursive: true });
  const env = isolatedEnv(temp, home);
  try {
    await fn({ temp, home, env });
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
}

async function writePluginPkg(dir, { name = "@comento/pota-harness", version = "2.6.4", withGit = false } = {}) {
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, "package.json"), `${JSON.stringify({ name, version }, null, 2)}\n`);
  if (withGit) await mkdir(join(dir, ".git"), { recursive: true });
  return dir;
}

async function setupClaudeInstall(
  env,
  {
    version = "2.6.4",
    scope = "user",
    enabled = true,
    projectPath,
    extraEntries = [],
    knownMarketplaceSource = "github",
    withGit = false,
    settingsEnabled,
  } = {},
) {
  const claudeDir = env.CLAUDE_CONFIG_DIR || env.CLAUDE_HOME || join(env.HOME, ".claude");
  const pluginRoot = join(claudeDir, "plugins", "cache", "pota-harness", "pota", version);
  await writePluginPkg(pluginRoot, { version, withGit });
  await mkdir(join(claudeDir, "plugins"), { recursive: true });
  const primaryEntry = { scope, installPath: pluginRoot, version, enabled };
  if (projectPath !== undefined) primaryEntry.projectPath = projectPath;
  await writeFile(
    join(claudeDir, "plugins", "installed_plugins.json"),
    JSON.stringify({
      version: 2,
      plugins: {
        "pota@pota-harness": [...extraEntries, primaryEntry],
      },
    }, null, 2),
  );
  if (knownMarketplaceSource !== null) {
    await writeFile(
      join(claudeDir, "plugins", "known_marketplaces.json"),
      JSON.stringify({
        "pota-harness": {
          source: typeof knownMarketplaceSource === "string"
            ? { source: knownMarketplaceSource, repo: "comento/pota-harness" }
            : knownMarketplaceSource,
        },
      }, null, 2),
    );
  }
  if (settingsEnabled !== undefined) {
    await writeFile(
      join(claudeDir, "settings.json"),
      JSON.stringify({ enabledPlugins: { "pota@pota-harness": settingsEnabled } }, null, 2),
    );
  }
  return { claudeDir, pluginRoot };
}

async function setupCodexInstall(env, { version = "2.6.4", withGit = false, configToml } = {}) {
  const codexHome = env.CODEX_HOME || join(env.HOME, ".codex");
  const pluginRoot = join(codexHome, "plugins", "cache", "pota-harness", "pota", version);
  await writePluginPkg(pluginRoot, { version, withGit });
  if (configToml !== undefined) {
    const configPath = env.CODEX_CONFIG_PATH || join(codexHome, "config.toml");
    await mkdir(dirname(configPath), { recursive: true });
    await writeFile(configPath, configToml);
  }
  return { codexHome, pluginRoot };
}

async function setupAntigravityInstall(env, { version = "2.6.4", withGit = true, configJson } = {}) {
  const agyHome = env.ANTIGRAVITY_HOME || join(env.HOME, ".gemini", "config");
  const pluginRoot = join(agyHome, "plugins", "pota");
  await writePluginPkg(pluginRoot, { version, withGit });
  if (configJson !== undefined) {
    await mkdir(agyHome, { recursive: true });
    await writeFile(join(agyHome, "config.json"), typeof configJson === "string" ? configJson : JSON.stringify(configJson, null, 2));
  }
  return { agyHome, pluginRoot };
}

async function snapshotDir(root) {
  const entries = {};
  async function walk(dir) {
    const items = await readdir(dir, { withFileTypes: true });
    for (const item of items) {
      const full = join(dir, item.name);
      const rel = full.slice(root.length + 1);
      if (item.isSymbolicLink()) entries[rel] = "symlink";
      else if (item.isDirectory()) {
        entries[`${rel}/`] = "dir";
        await walk(full);
      } else {
        entries[rel] = createHash("sha256").update(await readFile(full)).digest("hex");
      }
    }
  }
  await walk(root);
  return entries;
}

async function withLoopbackServer(handler, fn) {
  const server = createServer(handler);
  await new Promise((resolveListen) => server.listen(0, "127.0.0.1", resolveListen));
  const { port } = server.address();
  try {
    await fn(`http://127.0.0.1:${port}/package.json`);
  } finally {
    await new Promise((resolveClose) => server.close(resolveClose));
  }
}

test("constants, semver parsing, and semver precedence follow strict rules", () => {
  assert.deepEqual(SUPPORTED_HOSTS, ["claude", "codex", "antigravity"]);
  assert.equal(DEFAULT_REMOTE_PACKAGE_URL, "https://raw.githubusercontent.com/comento/pota-harness/main/package.json");
  assert.equal(CHECK_INTERVAL_MS, 6 * 60 * 60 * 1000);
  assert.equal(SPAWN_THROTTLE_MS, 10 * 60 * 1000);
  assert.equal(BACKOFF_BASE_MS, 60 * 60 * 1000);
  assert.equal(BACKOFF_MAX_MS, 24 * 60 * 60 * 1000);
  assert.equal(LOCK_MAX_AGE_MS, 10 * 60 * 1000);

  assert.deepEqual(parseSemver("2.6.4"), {
    raw: "2.6.4",
    major: 2,
    minor: 6,
    patch: 4,
    prerelease: [],
    build: null,
  });
  assert.deepEqual(parseSemver("2.7.0-rc.1+build.9"), {
    raw: "2.7.0-rc.1+build.9",
    major: 2,
    minor: 7,
    patch: 0,
    prerelease: ["rc", "1"],
    build: "build.9",
  });
  for (const bad of ["v2.6.4", "2.6", "02.6.4", "2.6.4 ", " 2.6.4", "2.6.4-", "2.6.4+", "", null, 123]) {
    assert.equal(parseSemver(bad), null, `reject ${String(bad)}`);
  }

  assert.equal(compareSemver("2.6.5", "2.6.4"), 1);
  assert.equal(compareSemver("2.6.4", "2.6.5"), -1);
  assert.equal(compareSemver("2.6.4+a", "2.6.4+b"), 0);
  assert.equal(compareSemver("2.6.4", "2.6.4-rc.1"), 1);
  assert.equal(compareSemver("2.6.4-1", "2.6.4-alpha"), -1);
  assert.equal(compareSemver("2.6.4-beta.2", "2.6.4-beta.10"), -1);
  assert.equal(compareSemver("2.6.4-alpha", "2.6.4-alpha.1"), -1);
  assert.throws(() => compareSemver("bad", "2.6.4"));
});

test("opt-out honors POTA_PLUGIN_AUTO_UPDATE and config.json pluginAutoUpdate while ignoring 1.x settings", async () => {
  await withWorkspace(async ({ env }) => {
    assert.equal(isPluginAutoUpdateEnabled(env), true);
    for (const off of ["0", "false", "OFF", " no "]) {
      assert.equal(isPluginAutoUpdateEnabled({ ...env, POTA_PLUGIN_AUTO_UPDATE: off }), false);
    }
    assert.equal(isPluginAutoUpdateEnabled({ ...env, POTA_AUTO_UPGRADE: "0" }), true);

    await mkdir(env.POTA_HOME, { recursive: true });
    await writeFile(join(env.POTA_HOME, "config.json"), JSON.stringify({ autoUpgrade: false }));
    assert.equal(isPluginAutoUpdateEnabled(env), true);

    await writeFile(join(env.POTA_HOME, "config.json"), JSON.stringify({ pluginAutoUpdate: false }));
    assert.equal(isPluginAutoUpdateEnabled(env), false);
    assert.equal(isPluginAutoUpdateEnabled({ ...env, POTA_PLUGIN_AUTO_UPDATE: "1" }), false);

    await writeFile(join(env.POTA_HOME, "config.json"), "{broken");
    assert.equal(isPluginAutoUpdateEnabled(env), true);
  });
});

test("detectInstalledPlugin verifies Claude Code path, markers, settings, local marketplace, and symlinks", async () => {
  await withWorkspace(async ({ temp, env }) => {
    const repo = join(temp, "repo");
    await mkdir(repo, { recursive: true });
    const { claudeDir, pluginRoot } = await setupClaudeInstall(env, {
      version: "2.6.4",
      scope: "project",
      projectPath: repo,
    });
    const detected = detectInstalledPlugin("claude", { pluginRoot, env });
    assert.equal(detected.installed, true);
    assert.equal(detected.version, "2.6.4");
    assert.equal(detected.scope, "project");
    assert.equal(detected.projectPath, await realpath(repo));

    // local scope는 유효한 projectPath를 반환하고 user scope는 null을 반환한다.
    await setupClaudeInstall(env, { version: "2.6.4", scope: "local", projectPath: repo });
    const localDetected = detectInstalledPlugin("claude", { pluginRoot, env });
    assert.equal(localDetected.installed, true);
    assert.equal(localDetected.scope, "local");
    assert.equal(localDetected.projectPath, await realpath(repo));

    await setupClaudeInstall(env, { version: "2.6.4", scope: "user" });
    const userDetected = detectInstalledPlugin("claude", { pluginRoot, env });
    assert.equal(userDetected.installed, true);
    assert.equal(userDetected.scope, "user");
    assert.equal(userDetected.projectPath, null);

    // 존재하지 않거나 파일이거나 심볼릭 링크인 projectPath는 fail-closed로 거부한다.
    await setupClaudeInstall(env, { version: "2.6.4", scope: "project", projectPath: join(temp, "missing-repo") });
    assert.equal(detectInstalledPlugin("claude", { pluginRoot, env }).installed, false);
    const notDir = join(temp, "not-a-dir");
    await writeFile(notDir, "file\n");
    await setupClaudeInstall(env, { version: "2.6.4", scope: "project", projectPath: notDir });
    assert.equal(detectInstalledPlugin("claude", { pluginRoot, env }).installed, false);
    if (posix) {
      const linkedRepo = join(temp, "linked-repo");
      await symlink(repo, linkedRepo);
      await setupClaudeInstall(env, { version: "2.6.4", scope: "project", projectPath: linkedRepo });
      const linkedRes = detectInstalledPlugin("claude", { pluginRoot, env });
      assert.equal(linkedRes.installed, false);
      assert.equal(linkedRes.reason, "symlink-escape");
    }

    await setupClaudeInstall(env, { version: "2.6.4", scope: "project", projectPath: repo });

    // CLAUDE_HOME fallback when CLAUDE_CONFIG_DIR is unset
    const claudeHomeOnly = { ...env, CLAUDE_CONFIG_DIR: "", CLAUDE_HOME: claudeDir };
    assert.equal(detectInstalledPlugin("claude", { pluginRoot, env: claudeHomeOnly }).installed, true);

    // Unsupported host / missing dir / checkout outside cache
    assert.equal(detectInstalledPlugin("unknown", { pluginRoot, env }).installed, false);
    assert.equal(detectInstalledPlugin("claude", { pluginRoot: join(temp, "missing"), env }).installed, false);
    const checkout = await writePluginPkg(join(temp, "checkout"), { version: "2.6.4", withGit: true });
    assert.equal(detectInstalledPlugin("claude", { pluginRoot: checkout, env }).installed, false);

    // .git inside cache copy is rejected
    await mkdir(join(pluginRoot, ".git"), { recursive: true });
    assert.equal(detectInstalledPlugin("claude", { pluginRoot, env }).installed, false);
    await rm(join(pluginRoot, ".git"), { recursive: true, force: true });

    // Local marketplace directory is skipped with reason local-marketplace
    await setupClaudeInstall(env, { version: "2.6.4", knownMarketplaceSource: "directory" });
    const localMkt = detectInstalledPlugin("claude", { pluginRoot, env });
    assert.equal(localMkt.installed, false);
    assert.equal(localMkt.reason, "local-marketplace");

    // settings.json enabledPlugins false disables detection
    await setupClaudeInstall(env, { version: "2.6.4", knownMarketplaceSource: "github", settingsEnabled: false });
    assert.equal(detectInstalledPlugin("claude", { pluginRoot, env }).installed, false);

    // installed_plugins.json enabled: false or mismatched installPath fails closed
    await setupClaudeInstall(env, { version: "2.6.4", enabled: false });
    assert.equal(detectInstalledPlugin("claude", { pluginRoot, env }).installed, false);
    await setupClaudeInstall(env, { version: "2.6.4", enabled: true });
    await writeFile(
      join(claudeDir, "plugins", "installed_plugins.json"),
      JSON.stringify({ version: 2, plugins: { "pota@pota-harness": [{ scope: "user", installPath: checkout, enabled: true }] } }),
    );
    assert.equal(detectInstalledPlugin("claude", { pluginRoot, env }).installed, false);

    if (posix) {
      // Symlinked pluginRoot or symlink component from claudeDir is rejected
      await setupClaudeInstall(env, { version: "2.6.4" });
      const linked = join(claudeDir, "plugins", "cache", "pota-harness", "pota", "2.6.5");
      await symlink(checkout, linked);
      assert.equal(detectInstalledPlugin("claude", { pluginRoot: linked, env }).installed, false);

      const cachePota = join(claudeDir, "plugins", "cache", "pota-harness", "pota");
      await rm(cachePota, { recursive: true, force: true });
      await symlink(temp, cachePota);
      const fakeVer = await writePluginPkg(join(temp, "2.6.6"), { version: "2.6.6" });
      assert.equal(detectInstalledPlugin("claude", { pluginRoot: join(cachePota, "2.6.6"), env }).installed, false);
      assert.equal(detectInstalledPlugin("claude", { pluginRoot: fakeVer, env }).installed, false);
    }
  });
});

test("detectInstalledPlugin verifies Codex path, TOML sections, and symlink/non-file config rejection", async () => {
  await withWorkspace(async ({ temp, env }) => {
    const validToml = [
      '[plugins."other@other"]',
      "enabled = false",
      "",
      '[marketplaces.pota-harness]',
      'source_type = "git"',
      'description = """',
      '[plugins."pota@pota-harness"]',
      "enabled = false",
      '"""',
      "",
      '[plugins."pota@pota-harness"]',
      "enabled = true # enabled in codex",
      "",
    ].join("\n");
    const { codexHome, pluginRoot } = await setupCodexInstall(env, { version: "2.6.4", configToml: validToml });
    const detected = detectInstalledPlugin("codex", { pluginRoot, env });
    assert.equal(detected.installed, true);
    assert.equal(detected.version, "2.6.4");

    // Disabled in config.toml
    await writeFile(env.CODEX_CONFIG_PATH, '[plugins."pota@pota-harness"]\nenabled = false\n');
    assert.equal(detectInstalledPlugin("codex", { pluginRoot, env }).installed, false);

    // Local marketplace in config.toml
    await writeFile(env.CODEX_CONFIG_PATH, '[marketplaces.pota-harness]\nsource_type = "local"\n');
    const localMkt = detectInstalledPlugin("codex", { pluginRoot, env });
    assert.equal(localMkt.installed, false);
    assert.equal(localMkt.reason, "local-marketplace");

    // .git inside Codex cache dir is rejected
    await writeFile(env.CODEX_CONFIG_PATH, validToml);
    await mkdir(join(pluginRoot, ".git"), { recursive: true });
    assert.equal(detectInstalledPlugin("codex", { pluginRoot, env }).installed, false);
    await rm(join(pluginRoot, ".git"), { recursive: true, force: true });

    // Non-file or symlinked config.toml fails closed
    await rm(env.CODEX_CONFIG_PATH);
    await mkdir(env.CODEX_CONFIG_PATH, { recursive: true });
    assert.equal(detectInstalledPlugin("codex", { pluginRoot, env }).installed, false);
    await rm(env.CODEX_CONFIG_PATH, { recursive: true });
    if (posix) {
      const targetToml = join(temp, "real.toml");
      await writeFile(targetToml, validToml);
      await symlink(targetToml, env.CODEX_CONFIG_PATH);
      assert.equal(detectInstalledPlugin("codex", { pluginRoot, env }).installed, false);
      await rm(env.CODEX_CONFIG_PATH);
      const cacheVer = join(codexHome, "plugins", "cache", "pota-harness", "pota", "2.6.9");
      const elsewhere = await writePluginPkg(join(temp, "elsewhere"), { version: "2.6.9" });
      await symlink(elsewhere, cacheVer);
      assert.equal(detectInstalledPlugin("codex", { pluginRoot: cacheVer, env }).installed, false);
    }
  });
});

test("detectInstalledPlugin allows .git in Antigravity installs and checks config.json and symlinks", async () => {
  await withWorkspace(async ({ temp, env }) => {
    const { agyHome, pluginRoot } = await setupAntigravityInstall(env, {
      version: "2.6.4",
      withGit: true,
      configJson: { plugins: { pota: { enabled: true } } },
    });
    const detected = detectInstalledPlugin("antigravity", { pluginRoot, env });
    assert.equal(detected.installed, true);
    assert.equal(detected.version, "2.6.4");

    // Disabled in config.json
    await writeFile(join(agyHome, "config.json"), JSON.stringify({ plugins: { pota: { enabled: false } } }));
    assert.equal(detectInstalledPlugin("antigravity", { pluginRoot, env }).installed, false);

    // Invalid JSON config.json fails closed
    await writeFile(join(agyHome, "config.json"), "{broken");
    assert.equal(detectInstalledPlugin("antigravity", { pluginRoot, env }).installed, false);

    // Checkout outside ~/.gemini/config/plugins/pota is rejected
    await rm(join(agyHome, "config.json"));
    const checkout = await writePluginPkg(join(temp, "checkout"), { version: "2.6.4", withGit: true });
    assert.equal(detectInstalledPlugin("antigravity", { pluginRoot: checkout, env }).installed, false);

    if (posix) {
      const realTarget = join(temp, "real-agy-config.json");
      await writeFile(realTarget, JSON.stringify({ plugins: { pota: { enabled: true } } }));
      await symlink(realTarget, join(agyHome, "config.json"));
      assert.equal(detectInstalledPlugin("antigravity", { pluginRoot, env }).installed, false);
      await rm(join(agyHome, "config.json"));

      await rm(pluginRoot, { recursive: true, force: true });
      await symlink(checkout, pluginRoot);
      assert.equal(detectInstalledPlugin("antigravity", { pluginRoot, env }).installed, false);
    }
  });
});

test("fetchRemoteVersion validates URL scheme, redirects, size limit, package name, and stable semver", async () => {
  await withWorkspace(async ({ env }) => {
    // Disallowed schemes / non-loopback HTTP rejected before fetch
    let called = false;
    const guardFetch = async () => { called = true; return new Response("{}"); };
    await assert.rejects(() => fetchRemoteVersion({ url: "http://example.com/package.json", fetchImpl: guardFetch }));
    await assert.rejects(() => fetchRemoteVersion({ url: "file:///tmp/package.json", fetchImpl: guardFetch }));
    assert.equal(called, false);

    // Loopback hosts allowed
    for (const hostUrl of [
      "http://localhost:8080/package.json",
      "http://127.0.0.1:8080/package.json",
      "http://[::1]:8080/package.json",
    ]) {
      const ok = await fetchRemoteVersion({
        url: hostUrl,
        fetchImpl: async () => new Response(JSON.stringify({ name: "@comento/pota-harness", version: "2.7.0" }), { status: 200 }),
      });
      assert.equal(ok.version, "2.7.0");
    }

    // Redirect to non-HTTPS non-loopback response.url rejected
    await assert.rejects(() => fetchRemoteVersion({
      url: "https://raw.githubusercontent.com/comento/pota-harness/main/package.json",
      fetchImpl: async () => ({
        ok: true,
        status: 200,
        url: "http://evil.example.com/package.json",
        headers: new Headers(),
        arrayBuffer: async () => Buffer.from(JSON.stringify({ name: "@comento/pota-harness", version: "2.7.0" })),
      }),
    }));

    // Wrong package name, non-object JSON, and prerelease version rejected
    for (const body of [
      JSON.stringify([]),
      JSON.stringify({ name: "other-pkg", version: "2.7.0" }),
      JSON.stringify({ name: "@comento/pota-harness", version: "2.7.0-rc.1" }),
      JSON.stringify({ name: "@comento/pota-harness", version: "invalid" }),
    ]) {
      await assert.rejects(() => fetchRemoteVersion({
        url: "https://example.test/package.json",
        fetchImpl: async () => new Response(body, { status: 200 }),
      }));
    }

    // Content-Length > 64 KiB rejected
    await assert.rejects(() => fetchRemoteVersion({
      url: "https://example.test/package.json",
      fetchImpl: async () => ({
        ok: true,
        status: 200,
        url: "https://example.test/package.json",
        headers: new Headers({ "content-length": String(65 * 1024) }),
        arrayBuffer: async () => Buffer.from("{}"),
      }),
    }));

    // Real loopback HTTP server: valid payload, chunked > 64 KiB body, and timeout
    let mode = "ok";
    await withLoopbackServer((_req, res) => {
      if (mode === "ok") {
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ name: "@comento/pota-harness", version: "2.6.5" }));
      } else if (mode === "oversized") {
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ name: "@comento/pota-harness", version: "2.6.5", pad: "x".repeat(70 * 1024) }));
      } else if (mode === "slow") {
        setTimeout(() => {
          if (!res.destroyed) {
            res.writeHead(200);
            res.end(JSON.stringify({ name: "@comento/pota-harness", version: "2.6.5" }));
          }
        }, 400);
      }
    }, async (url) => {
      const result = await fetchRemoteVersion({ env: { ...env, POTA_PLUGIN_AUTO_UPDATE_URL: url } });
      assert.equal(result.version, "2.6.5");
      assert.equal(result.name, "@comento/pota-harness");

      mode = "oversized";
      await assert.rejects(() => fetchRemoteVersion({ url }));

      mode = "slow";
      await assert.rejects(() => fetchRemoteVersion({ url, timeoutMs: 50 }));
    });
  });
});

function buildFakeClaudeCliSource(logPath) {
  return `
import { appendFileSync, existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const dir = process.env.CLAUDE_CONFIG_DIR;
if (!dir) { console.error("missing CLAUDE_CONFIG_DIR"); process.exit(2); }
const args = process.argv.slice(2);
const realpathNative = realpathSync.native ?? realpathSync;
const cwdReal = realpathNative(process.cwd());
appendFileSync(${JSON.stringify(logPath)}, JSON.stringify({ cwd: process.cwd(), cwdReal, args, dir }) + "\\n");
const statePath = join(dir, "fake-state.json");
const state = JSON.parse(readFileSync(statePath, "utf8"));
const noJson = args.filter((a) => a !== "--json");

function isEnabledForCwd(p) {
  if (p.enabled === false) return false;
  if (p.scope === "project" || p.scope === "local") {
    if (typeof p.projectPath !== "string" || !existsSync(p.projectPath)) return false;
    return realpathNative(p.projectPath) === cwdReal;
  }
  return true;
}

if (noJson[0] === "plugin" && noJson[1] === "list") {
  const list = state.plugins.map((p) => {
    const item = {
      id: p.id,
      scope: p.scope,
      enabled: isEnabledForCwd(p),
      version: p.version,
      installPath: p.installPath,
    };
    if (!state.omitCliProjectPath && p.projectPath !== undefined) item.projectPath = p.projectPath;
    return item;
  });
  console.log(JSON.stringify(list));
} else if (noJson[0] === "plugin" && noJson[1] === "marketplace" && noJson[2] === "list") {
  console.log(JSON.stringify(state.marketplaces));
} else if (noJson[0] === "plugin" && noJson[1] === "marketplace" && noJson[2] === "update") {
  state.marketplaceUpdated = noJson[3];
  writeFileSync(statePath, JSON.stringify(state));
  console.log(JSON.stringify({ ok: true }));
} else if (noJson[0] === "plugin" && noJson[1] === "update") {
  const sIdx = noJson.indexOf("-s");
  const scopeArg = sIdx !== -1 ? noJson[sIdx + 1] : "user";
  const entry = state.plugins.find((p) => {
    if (p.id !== noJson[2]) return false;
    if (scopeArg === "project" || scopeArg === "local") {
      return p.scope === scopeArg && typeof p.projectPath === "string" && existsSync(p.projectPath) && realpathNative(p.projectPath) === cwdReal;
    }
    return p.scope === "user";
  });
  if (!entry) {
    console.error("plugin not installed in cwd for scope " + scopeArg);
    process.exit(1);
  }
  if (!state.skipBump) {
    const nextDir = join(dir, "plugins", "cache", "pota-harness", "pota", state.nextVersion);
    mkdirSync(nextDir, { recursive: true });
    writeFileSync(join(nextDir, "package.json"), JSON.stringify({ name: "@comento/pota-harness", version: state.nextVersion }));
    entry.version = state.nextVersion;
    entry.installPath = nextDir;
    const ipPath = join(dir, "plugins", "installed_plugins.json");
    const installedList = state.plugins.map((p) => {
      const rec = { scope: p.scope, installPath: p.installPath, version: p.version, enabled: p.enabled !== false };
      if (p.projectPath !== undefined) rec.projectPath = p.projectPath;
      return rec;
    });
    writeFileSync(ipPath, JSON.stringify({ version: 2, plugins: { "pota@pota-harness": installedList } }, null, 2));
  }
  writeFileSync(statePath, JSON.stringify(state));
  console.log(JSON.stringify({ ok: true }));
} else {
  process.exit(1);
}
`;
}

test("runPluginAutoUpdate updates Claude Code with pre-flight, scope forwarding, CLAUDE_HOME forwarding, and post-check", async () => {
  await withWorkspace(async ({ temp, env }) => {
    const fakeCli = join(temp, "fake-claude.mjs");
    const logPath = join(temp, "claude-calls.log");
    await writeFile(fakeCli, buildFakeClaudeCliSource(logPath));
    const projectRepo = join(temp, "repo-project");
    await mkdir(projectRepo, { recursive: true });
    const { claudeDir, pluginRoot } = await setupClaudeInstall(env, {
      version: "2.6.4",
      scope: "project",
      projectPath: projectRepo,
    });
    await writeFile(join(claudeDir, "fake-state.json"), JSON.stringify({
      nextVersion: "2.6.5",
      marketplaces: [{ name: "pota-harness", source: "github" }],
      plugins: [{
        id: "pota@pota-harness",
        scope: "project",
        enabled: true,
        version: "2.6.4",
        installPath: pluginRoot,
        projectPath: projectRepo,
      }],
    }));

    // Unset CLAUDE_CONFIG_DIR to verify CLAUDE_HOME -> CLAUDE_CONFIG_DIR forwarding
    const runEnv = { ...env, CLAUDE_CONFIG_DIR: "", CLAUDE_HOME: claudeDir, POTA_CLAUDE_CLI: fakeCli };
    const beforeSnapshot = await snapshotDir(pluginRoot);

    // 실제 claude CLI 동작 대조: ~/.pota(POTA_HOME)에서 실행한 plugin list는 project scope를 enabled: false로 반환한다.
    await mkdir(runEnv.POTA_HOME, { recursive: true });
    const listFromPotaHome = spawnSync(process.execPath, [fakeCli, "plugin", "list", "--json"], {
      cwd: runEnv.POTA_HOME,
      env: { ...runEnv, CLAUDE_CONFIG_DIR: claudeDir },
      encoding: "utf8",
    });
    assert.equal(listFromPotaHome.status, 0);
    assert.equal(JSON.parse(listFromPotaHome.stdout)[0].enabled, false);
    await rm(logPath);

    const updated = await runPluginAutoUpdate({
      host: "claude",
      pluginRoot,
      env: runEnv,
      now: NOW,
      fetchImpl: async () => new Response(JSON.stringify({ name: "@comento/pota-harness", version: "2.6.5" }), { status: 200 }),
    });
    assert.equal(updated.status, "updated");
    assert.equal(updated.fromVersion, "2.6.4");
    assert.equal(updated.toVersion, "2.6.5");
    assert.deepEqual(await snapshotDir(pluginRoot), beforeSnapshot, "pluginRoot is never written");

    const calls = (await readFile(logPath, "utf8")).trim().split("\n").map((line) => JSON.parse(line));
    assert.deepEqual(calls.map((c) => c.args), [
      ["plugin", "list", "--json"],
      ["plugin", "marketplace", "list", "--json"],
      ["plugin", "marketplace", "update", "pota-harness"],
      ["plugin", "update", "pota@pota-harness", "-s", "project"],
      ["plugin", "list", "--json"],
    ]);
    assert.equal(await realpath(calls[0].cwd), await realpath(projectRepo));
    assert.equal(await realpath(calls[1].cwd), await realpath(runEnv.POTA_HOME));
    assert.equal(await realpath(calls[2].cwd), await realpath(runEnv.POTA_HOME));
    assert.equal(await realpath(calls[3].cwd), await realpath(projectRepo));
    assert.equal(await realpath(calls[4].cwd), await realpath(projectRepo));

    // Notice is claimed once and formatted <= 240 chars in en and ko
    const claimed = claimUpdateNotice({ host: "claude", env: runEnv, now: at(1000) });
    assert.equal(claimed.fromVersion, "2.6.4");
    assert.equal(claimed.toVersion, "2.6.5");
    assert.equal(claimUpdateNotice({ host: "claude", env: runEnv, now: at(2000) }), null);

    const enLine = updateNoticeLine({ ko: false, notice: claimed });
    const koLine = updateNoticeLine({ ko: true, notice: claimed });
    assert.equal(enLine, "Pota: updated the Claude Code plugin (2.6.4 -> 2.6.5). Restart the session to apply the new version.");
    assert.equal(koLine, "Pota: Claude Code 플러그인을 업데이트했습니다(2.6.4 -> 2.6.5). 새 버전을 적용하려면 세션을 다시 시작하세요.");
    assert.ok(enLine.length <= 240 && koLine.length <= 240);

    // local scope도 projectPath를 cwd로 사용하고 marketplace 호출은 POTA_HOME에서 실행한다.
    await rm(logPath);
    const localRepo = join(temp, "repo-local");
    await mkdir(localRepo, { recursive: true });
    const { pluginRoot: localRoot } = await setupClaudeInstall(env, {
      version: "2.6.4",
      scope: "local",
      projectPath: localRepo,
    });
    await writeFile(join(claudeDir, "fake-state.json"), JSON.stringify({
      nextVersion: "2.6.5",
      marketplaces: [{ name: "pota-harness", source: "github" }],
      plugins: [{
        id: "pota@pota-harness",
        scope: "local",
        enabled: true,
        version: "2.6.4",
        installPath: localRoot,
        projectPath: localRepo,
      }],
    }));
    const localUpdated = await runPluginAutoUpdate({
      host: "claude",
      pluginRoot: localRoot,
      env: runEnv,
      now: at(5000),
      fetchImpl: async () => new Response(JSON.stringify({ name: "@comento/pota-harness", version: "2.6.5" }), { status: 200 }),
    });
    assert.equal(localUpdated.status, "updated");
    assert.equal(localUpdated.toVersion, "2.6.5");
    const localCalls = (await readFile(logPath, "utf8")).trim().split("\n").map((line) => JSON.parse(line));
    assert.deepEqual(localCalls.map((c) => c.args), [
      ["plugin", "list", "--json"],
      ["plugin", "marketplace", "list", "--json"],
      ["plugin", "marketplace", "update", "pota-harness"],
      ["plugin", "update", "pota@pota-harness", "-s", "local"],
      ["plugin", "list", "--json"],
    ]);
    assert.equal(await realpath(localCalls[0].cwd), await realpath(localRepo));
    assert.equal(await realpath(localCalls[1].cwd), await realpath(runEnv.POTA_HOME));
    assert.equal(await realpath(localCalls[2].cwd), await realpath(runEnv.POTA_HOME));
    assert.equal(await realpath(localCalls[3].cwd), await realpath(localRepo));
    assert.equal(await realpath(localCalls[4].cwd), await realpath(localRepo));
    claimUpdateNotice({ host: "claude", env: runEnv, now: at(5500) });

    // project/local scope에 projectPath가 없으면 CLI를 호출하지 않고 fail-closed로 중단한다.
    await rm(logPath);
    const { pluginRoot: noProjectRoot } = await setupClaudeInstall(env, { version: "2.6.4", scope: "project" });
    const missingProject = await runPluginAutoUpdate({
      host: "claude",
      pluginRoot: noProjectRoot,
      env: runEnv,
      now: at(7000),
      fetchImpl: async () => new Response(JSON.stringify({ name: "@comento/pota-harness", version: "2.6.5" }), { status: 200 }),
    });
    assert.equal(missingProject.status, "not-installed");
    assert.equal(missingProject.reason, "missing-project-path");
    assert.equal(await readFile(logPath, "utf8").catch(() => ""), "");

    // Pre-flight absent plugin returns not-installed without running marketplace update / plugin update
    await rm(logPath, { force: true });
    const { pluginRoot: root2 } = await setupClaudeInstall(env, { version: "2.6.4", scope: "user" });
    await writeFile(join(claudeDir, "fake-state.json"), JSON.stringify({
      nextVersion: "2.6.5",
      marketplaces: [{ name: "pota-harness", source: "github" }],
      plugins: [],
    }));
    const notInstalled = await runPluginAutoUpdate({
      host: "claude",
      pluginRoot: root2,
      env: runEnv,
      now: at(10_000),
      fetchImpl: async () => new Response(JSON.stringify({ name: "@comento/pota-harness", version: "2.6.5" }), { status: 200 }),
    });
    assert.equal(notInstalled.status, "not-installed");
    const calls2 = (await readFile(logPath, "utf8")).trim().split("\n").map((line) => JSON.parse(line));
    assert.deepEqual(calls2.map((c) => c.args), [["plugin", "list", "--json"]]);
    assert.equal(await realpath(calls2[0].cwd), await realpath(runEnv.POTA_HOME));

    // Post-check unchanged version emits unchanged and no notice (user scope uses POTA_HOME everywhere)
    await rm(logPath);
    await writeFile(join(claudeDir, "fake-state.json"), JSON.stringify({
      nextVersion: "2.6.5",
      skipBump: true,
      marketplaces: [{ name: "pota-harness", source: "github" }],
      plugins: [{ id: "pota@pota-harness", scope: "user", enabled: true, version: "2.6.4", installPath: root2 }],
    }));
    const unchanged = await runPluginAutoUpdate({
      host: "claude",
      pluginRoot: root2,
      env: runEnv,
      now: at(20_000),
      fetchImpl: async () => new Response(JSON.stringify({ name: "@comento/pota-harness", version: "2.6.5" }), { status: 200 }),
    });
    assert.equal(unchanged.status, "unchanged");
    assert.equal(claimUpdateNotice({ host: "claude", env: runEnv, now: at(21_000) }), null);
    const calls3 = (await readFile(logPath, "utf8")).trim().split("\n").map((line) => JSON.parse(line));
    for (const c of calls3) assert.equal(await realpath(c.cwd), await realpath(runEnv.POTA_HOME));
  });
});

test("runPluginAutoUpdate isolates two Claude project-scope installs by projectPath and rejects symlinked projectPath", async () => {
  await withWorkspace(async ({ temp, env }) => {
    const fakeCli = join(temp, "fake-claude.mjs");
    const logPath = join(temp, "claude-two-projects.log");
    await writeFile(fakeCli, buildFakeClaudeCliSource(logPath));

    const repo1 = join(temp, "repo1");
    const repo2 = join(temp, "repo2");
    await mkdir(repo1, { recursive: true });
    await mkdir(repo2, { recursive: true });

    const claudeDir = env.CLAUDE_CONFIG_DIR;
    const repo2Root = join(claudeDir, "plugins", "cache", "pota-harness", "pota", "2.6.7");
    await writePluginPkg(repo2Root, { version: "2.6.7" });

    // repo2(2.6.7)를 배열 첫 번째에, repo1(2.6.4)을 두 번째에 배치해 scope만으로 고르는 버그를 검증한다.
    const { pluginRoot: repo1Root } = await setupClaudeInstall(env, {
      version: "2.6.4",
      scope: "project",
      projectPath: repo1,
      extraEntries: [{
        scope: "project",
        installPath: repo2Root,
        version: "2.6.7",
        enabled: true,
        projectPath: repo2,
      }],
    });
    await writeFile(join(claudeDir, "fake-state.json"), JSON.stringify({
      nextVersion: "2.6.5",
      marketplaces: [{ name: "pota-harness", source: "github" }],
      plugins: [
        {
          id: "pota@pota-harness",
          scope: "project",
          enabled: true,
          version: "2.6.7",
          installPath: repo2Root,
          projectPath: repo2,
        },
        {
          id: "pota@pota-harness",
          scope: "project",
          enabled: true,
          version: "2.6.4",
          installPath: repo1Root,
          projectPath: repo1,
        },
      ],
    }));

    const runEnv = { ...env, POTA_CLAUDE_CLI: fakeCli };
    const updated = await runPluginAutoUpdate({
      host: "claude",
      pluginRoot: repo1Root,
      env: runEnv,
      now: NOW,
      fetchImpl: async () => new Response(JSON.stringify({ name: "@comento/pota-harness", version: "2.6.5" }), { status: 200 }),
    });
    assert.equal(updated.status, "updated");
    assert.equal(updated.fromVersion, "2.6.4");
    assert.equal(updated.toVersion, "2.6.5");

    const calls = (await readFile(logPath, "utf8")).trim().split("\n").map((line) => JSON.parse(line));
    assert.equal(await realpath(calls[0].cwd), await realpath(repo1));
    assert.equal(await realpath(calls[1].cwd), await realpath(runEnv.POTA_HOME));
    assert.equal(await realpath(calls[2].cwd), await realpath(runEnv.POTA_HOME));
    assert.equal(await realpath(calls[3].cwd), await realpath(repo1));
    assert.equal(await realpath(calls[4].cwd), await realpath(repo1));

    // installed_plugins.json에서 repo1만 2.6.5로 바뀌고 repo2(2.6.7)는 그대로 유지되어야 한다.
    const installedAfter = JSON.parse(await readFile(join(claudeDir, "plugins", "installed_plugins.json"), "utf8"));
    const entriesAfter = installedAfter.plugins["pota@pota-harness"];
    const entry1 = entriesAfter.find((item) => item.projectPath === repo1);
    const entry2 = entriesAfter.find((item) => item.projectPath === repo2);
    assert.equal(entry1.version, "2.6.5");
    assert.equal(entry2.version, "2.6.7");
    assert.equal(entry2.installPath, repo2Root);

    const notice = claimUpdateNotice({ host: "claude", env: runEnv, now: at(1000) });
    assert.equal(notice?.fromVersion, "2.6.4");
    assert.equal(notice?.toVersion, "2.6.5");

    // CLI 출력에 projectPath가 없고(또는 skipBump로 미갱신) repo2(2.6.7)가 앞단에 있어도 repo1이 미갱신이면 unchanged여야 한다.
    await rm(logPath);
    const repo3 = join(temp, "repo3");
    await mkdir(repo3, { recursive: true });
    const { pluginRoot: repo3Root } = await setupClaudeInstall(env, {
      version: "2.6.4",
      scope: "project",
      projectPath: repo3,
      extraEntries: [{
        scope: "project",
        installPath: repo2Root,
        version: "2.6.7",
        enabled: true,
        projectPath: repo2,
      }],
    });
    await writeFile(join(claudeDir, "fake-state.json"), JSON.stringify({
      nextVersion: "2.6.5",
      skipBump: true,
      omitCliProjectPath: true,
      marketplaces: [{ name: "pota-harness", source: "github" }],
      plugins: [
        {
          id: "pota@pota-harness",
          scope: "project",
          enabled: true,
          version: "2.6.7",
          installPath: repo2Root,
          projectPath: repo2,
        },
        {
          id: "pota@pota-harness",
          scope: "project",
          enabled: true,
          version: "2.6.4",
          installPath: repo3Root,
          projectPath: repo3,
        },
      ],
    }));
    const unchanged = await runPluginAutoUpdate({
      host: "claude",
      pluginRoot: repo3Root,
      env: runEnv,
      now: at(5000),
      fetchImpl: async () => new Response(JSON.stringify({ name: "@comento/pota-harness", version: "2.6.5" }), { status: 200 }),
    });
    assert.equal(unchanged.status, "unchanged");
    assert.equal(claimUpdateNotice({ host: "claude", env: runEnv, now: at(6000) }), null);

    // 심볼릭 링크 projectPath는 CLI를 실행하지 않고 not-installed(symlink-escape)로 거부한다.
    if (posix) {
      await rm(logPath);
      const linkedProject = join(temp, "linked-project");
      await symlink(repo1, linkedProject);
      const { pluginRoot: symRoot } = await setupClaudeInstall(env, {
        version: "2.6.4",
        scope: "project",
        projectPath: linkedProject,
      });
      const rejected = await runPluginAutoUpdate({
        host: "claude",
        pluginRoot: symRoot,
        env: runEnv,
        now: at(10_000),
        fetchImpl: async () => new Response(JSON.stringify({ name: "@comento/pota-harness", version: "2.6.5" }), { status: 200 }),
      });
      assert.equal(rejected.status, "not-installed");
      assert.equal(rejected.reason, "symlink-escape");
      assert.equal(await readFile(logPath, "utf8").catch(() => ""), "");
    }
  });
});

test("runPluginAutoUpdate updates Codex, skips when newer cache version exists, and includes /hooks in notice", async () => {
  await withWorkspace(async ({ temp, env }) => {
    const fakeCodex = join(temp, "fake-codex.mjs");
    const logPath = join(temp, "codex-calls.log");
    await writeFile(fakeCodex, `
import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const args = process.argv.slice(2);
appendFileSync(${JSON.stringify(logPath)}, JSON.stringify(args) + "\\n");
if (args.join(" ") === "plugin marketplace upgrade pota-harness") {
  const newDir = join(process.env.CODEX_HOME, "plugins", "cache", "pota-harness", "pota", "2.6.5");
  mkdirSync(newDir, { recursive: true });
  writeFileSync(join(newDir, "package.json"), JSON.stringify({ name: "@comento/pota-harness", version: "2.6.5" }));
} else process.exit(1);
`);
    const { codexHome, pluginRoot } = await setupCodexInstall(env, {
      version: "2.6.4",
      configToml: '[marketplaces.pota-harness]\nsource_type = "git"\n[plugins."pota@pota-harness"]\nenabled = true\n',
    });
    const runEnv = { ...env, POTA_CODEX_CLI: fakeCodex };

    const updated = await runPluginAutoUpdate({
      host: "codex",
      pluginRoot,
      env: runEnv,
      now: NOW,
      fetchImpl: async () => new Response(JSON.stringify({ name: "@comento/pota-harness", version: "2.6.5" }), { status: 200 }),
    });
    assert.equal(updated.status, "updated");
    assert.equal(updated.toVersion, "2.6.5");

    const notice = claimUpdateNotice({ host: "codex", env: runEnv, now: at(1000) });
    const enLine = updateNoticeLine({ ko: false, notice });
    const koLine = updateNoticeLine({ ko: true, notice });
    assert.match(enLine, /\/hooks/);
    assert.match(koLine, /\/hooks/);
    assert.equal(enLine, "Pota: updated the Codex plugin (2.6.4 -> 2.6.5). Restart the session and re-approve hooks in /hooks if needed.");
    assert.equal(koLine, "Pota: Codex 플러그인을 업데이트했습니다(2.6.4 -> 2.6.5). 세션을 다시 시작하고 필요하면 /hooks에서 hook을 다시 승인하세요.");
    assert.ok(enLine.length <= 240 && koLine.length <= 240);

    // Running from old 2.6.4 session while 2.6.5 is already in cache skips upgrade
    await rm(logPath);
    const skipped = await runPluginAutoUpdate({
      host: "codex",
      pluginRoot,
      env: runEnv,
      now: at(5000),
      fetchImpl: async () => new Response(JSON.stringify({ name: "@comento/pota-harness", version: "2.6.5" }), { status: 200 }),
    });
    assert.equal(skipped.status, "up-to-date");
    assert.equal(await readFile(logPath, "utf8").catch(() => ""), "");

    // Verify symlinked higher version directory inside cache does not spoof cache max
    if (posix) {
      await rm(join(codexHome, "plugins", "cache", "pota-harness", "pota", "2.6.5"), { recursive: true });
      const fakeHigh = join(temp, "fake-high");
      await writePluginPkg(fakeHigh, { version: "9.9.9" });
      await symlink(fakeHigh, join(codexHome, "plugins", "cache", "pota-harness", "pota", "9.9.9"));
      const callsBefore = await readFile(logPath, "utf8").catch(() => "");
      const res = await runPluginAutoUpdate({
        host: "codex",
        pluginRoot,
        env: runEnv,
        now: at(10_000),
        fetchImpl: async () => new Response(JSON.stringify({ name: "@comento/pota-harness", version: "2.6.5" }), { status: 200 }),
      });
      assert.equal(res.status, "updated");
      assert.notEqual(await readFile(logPath, "utf8"), callsBefore);
    }
  });
});

test("runPluginAutoUpdate Codex does not emit duplicate notice when cache already has 2.6.5 and upgrade does not advance to 2.6.6", async () => {
  await withWorkspace(async ({ temp, env }) => {
    const fakeCodex = join(temp, "fake-codex-noop.mjs");
    const logPath = join(temp, "codex-noop.log");
    await writeFile(fakeCodex, `
import { appendFileSync } from "node:fs";
const args = process.argv.slice(2);
appendFileSync(${JSON.stringify(logPath)}, JSON.stringify(args) + "\\n");
if (args.join(" ") !== "plugin marketplace upgrade pota-harness") process.exit(1);
`);
    const { codexHome, pluginRoot } = await setupCodexInstall(env, {
      version: "2.6.4",
      configToml: '[marketplaces.pota-harness]\nsource_type = "git"\n[plugins."pota@pota-harness"]\nenabled = true\n',
    });
    await writePluginPkg(join(codexHome, "plugins", "cache", "pota-harness", "pota", "2.6.5"), { version: "2.6.5" });

    const runEnv = { ...env, POTA_CODEX_CLI: fakeCodex };
    const res = await runPluginAutoUpdate({
      host: "codex",
      pluginRoot,
      env: runEnv,
      now: NOW,
      fetchImpl: async () => new Response(JSON.stringify({ name: "@comento/pota-harness", version: "2.6.6" }), { status: 200 }),
    });
    assert.equal(res.status, "unchanged");
    assert.deepEqual(
      (await readFile(logPath, "utf8")).trim().split("\n").map((line) => JSON.parse(line)),
      [["plugin", "marketplace", "upgrade", "pota-harness"]],
    );
    assert.equal(claimUpdateNotice({ host: "codex", env: runEnv, now: at(1000) }), null);
    assert.equal(existsSync(pluginAutoUpdatePaths(runEnv, "codex").notice), false);
  });
});

test("runPluginAutoUpdate updates Antigravity only when installed in agy plugin list and handles unchanged/absent", async () => {
  await withWorkspace(async ({ temp, env }) => {
    const fakeAgy = join(temp, "fake-agy.mjs");
    const logPath = join(temp, "agy-calls.log");
    await writeFile(fakeAgy, `
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const agyHome = process.env.ANTIGRAVITY_HOME;
const args = process.argv.slice(2);
appendFileSync(${JSON.stringify(logPath)}, JSON.stringify(args) + "\\n");
const state = JSON.parse(readFileSync(join(agyHome, "fake-agy.json"), "utf8"));
if (args[0] === "plugin" && args[1] === "list") {
  console.log(JSON.stringify(state.plugins));
} else if (args[0] === "plugin" && args[1] === "install" && args[2] === "https://github.com/comento/pota-harness") {
  writeFileSync(join(agyHome, "plugins", "pota", "package.json"), JSON.stringify({ name: "@comento/pota-harness", version: state.nextVersion }));
} else process.exit(1);
`);
    const { agyHome, pluginRoot } = await setupAntigravityInstall(env, { version: "2.6.4", withGit: true });
    const runEnv = { ...env, POTA_AGY_CLI: fakeAgy };

    // Absent in `agy plugin list --json` -> never runs `agy plugin install`
    await writeFile(join(agyHome, "fake-agy.json"), JSON.stringify({ plugins: [], nextVersion: "2.6.5" }));
    const absent = await runPluginAutoUpdate({
      host: "antigravity",
      pluginRoot,
      env: runEnv,
      now: NOW,
      fetchImpl: async () => new Response(JSON.stringify({ name: "@comento/pota-harness", version: "2.6.5" }), { status: 200 }),
    });
    assert.equal(absent.status, "not-installed");
    assert.deepEqual(
      (await readFile(logPath, "utf8")).trim().split("\n").map((l) => JSON.parse(l)),
      [["plugin", "list", "--json"]],
    );

    // Present and enabled -> installs update and emits notice
    await rm(logPath);
    await writeFile(join(agyHome, "fake-agy.json"), JSON.stringify({
      plugins: [{ name: "pota", enabled: true, path: "~/.gemini/config/plugins/pota" }],
      nextVersion: "2.6.5",
    }));
    const updated = await runPluginAutoUpdate({
      host: "antigravity",
      pluginRoot,
      env: runEnv,
      now: at(5000),
      fetchImpl: async () => new Response(JSON.stringify({ name: "@comento/pota-harness", version: "2.6.5" }), { status: 200 }),
    });
    assert.equal(updated.status, "updated");
    const claimed = claimUpdateNotice({ host: "antigravity", env: runEnv, now: at(6000) });
    const enLine = updateNoticeLine({ ko: false, notice: claimed });
    const koLine = updateNoticeLine({ ko: true, notice: claimed });
    assert.equal(enLine, "Pota: updated the Antigravity plugin (2.6.4 -> 2.6.5). Restart the session to apply the new version.");
    assert.equal(koLine, "Pota: Antigravity 플러그인을 업데이트했습니다(2.6.4 -> 2.6.5). 새 버전을 적용하려면 세션을 다시 시작하세요.");
    assert.ok(enLine.length <= 240 && koLine.length <= 240);
  });
});

test("downgrades and remote prereleases never run CLIs; prerelease local updates to stable", async () => {
  await withWorkspace(async ({ env }) => {
    const { pluginRoot } = await setupClaudeInstall(env, { version: "2.6.4" });
    const downgrade = await runPluginAutoUpdate({
      host: "claude",
      pluginRoot,
      env,
      now: NOW,
      fetchImpl: async () => new Response(JSON.stringify({ name: "@comento/pota-harness", version: "2.6.3" }), { status: 200 }),
    });
    assert.equal(downgrade.status, "up-to-date");

    const prerelease = await runPluginAutoUpdate({
      host: "claude",
      pluginRoot,
      env,
      now: at(1000),
      fetchImpl: async () => new Response(JSON.stringify({ name: "@comento/pota-harness", version: "2.7.0-rc.1" }), { status: 200 }),
    });
    assert.equal(prerelease.status, "up-to-date");

    // Local prerelease 2.7.0-rc.1 with remote stable 2.7.0 proceeds to CLI (fails because POTA_CLAUDE_CLI=none)
    const { pluginRoot: preRoot } = await setupClaudeInstall(env, { version: "2.7.0-rc.1" });
    const upgradeAttempt = await runPluginAutoUpdate({
      host: "claude",
      pluginRoot: preRoot,
      env,
      now: at(2000),
      fetchImpl: async () => new Response(JSON.stringify({ name: "@comento/pota-harness", version: "2.7.0" }), { status: 200 }),
    });
    assert.equal(upgradeAttempt.status, "failed");
  });
});

test("failures record exponential backoff capped at 24h and locks enforce concurrency and stale recovery", async () => {
  await withWorkspace(async ({ env }) => {
    const { pluginRoot } = await setupClaudeInstall(env, { version: "2.6.4" });
    const paths = pluginAutoUpdatePaths(env, "claude");
    const failFetch = async () => new Response("server error", { status: 503 });

    const expectedHours = [1, 2, 4, 8, 16, 24, 24];
    for (let i = 0; i < expectedHours.length; i += 1) {
      const t = at(i * 1000);
      const res = await runPluginAutoUpdate({ host: "claude", pluginRoot, env, now: t, fetchImpl: failFetch });
      assert.equal(res.status, "failed");
      const state = JSON.parse(await readFile(paths.state, "utf8"));
      assert.equal(state.consecutiveFailures, i + 1);
      assert.equal(
        state.nextAttemptAt,
        new Date(t.getTime() + expectedHours[i] * 60 * 60 * 1000).toISOString(),
      );
    }

    // Live PID lock blocks run without overwriting state
    const lockRecord = (pid) => JSON.stringify({
      schemaVersion: 1,
      pid,
      hostname: hostname(),
      nonce: "test-nonce",
      acquiredAt: NOW.toISOString(),
    });
    await writeFile(paths.lock, lockRecord(process.pid));
    const locked = await runPluginAutoUpdate({
      host: "claude",
      pluginRoot,
      env,
      now: at(100_000),
      fetchImpl: async () => new Response(JSON.stringify({ name: "@comento/pota-harness", version: "2.6.4" }), { status: 200 }),
    });
    assert.equal(locked.status, "locked");

    // Aged lock (> 10m even with live PID) is abandoned and cleaned up
    const oldTime = new Date(Date.now() - LOCK_MAX_AGE_MS - 60_000);
    await utimes(paths.lock, oldTime, oldTime);
    const recovered = await runPluginAutoUpdate({
      host: "claude",
      pluginRoot,
      env,
      now: at(200_000),
      fetchImpl: async () => new Response(JSON.stringify({ name: "@comento/pota-harness", version: "2.6.4" }), { status: 200 }),
    });
    assert.equal(recovered.status, "up-to-date");
    const resetState = JSON.parse(await readFile(paths.state, "utf8"));
    assert.equal(resetState.consecutiveFailures, 0);
    assert.equal(resetState.nextAttemptAt, null);
    assert.equal(resetState.lastError, null);
  });
});

test("sessionStartPluginAutoUpdate enforces install check, opt-out, throttle, cooldown, backoff, lock, and one-shot notice", async () => {
  await withWorkspace(async ({ temp, env }) => {
    const calls = [];
    const spawn = (command, args, options) => {
      calls.push({ command, args, options });
      return { on() {}, unref() {} };
    };

    // Not installed (local checkout) -> never creates plugin-update/
    const checkout = await writePluginPkg(join(temp, "checkout"), { version: "2.6.4", withGit: true });
    assert.deepEqual(
      sessionStartPluginAutoUpdate({ host: "claude", pluginRoot: checkout, env, now: NOW, spawn }),
      { started: false, notice: null, reason: "not-installed" },
    );
    await assert.rejects(lstat(join(env.POTA_HOME, "plugin-update")));

    // Installed but disabled -> never creates plugin-update/
    const { pluginRoot } = await setupClaudeInstall(env, { version: "2.6.4" });
    assert.equal(
      sessionStartPluginAutoUpdate({
        host: "claude",
        pluginRoot,
        env: { ...env, POTA_PLUGIN_AUTO_UPDATE: "0" },
        now: NOW,
        spawn,
      }).started,
      false,
    );
    await assert.rejects(lstat(join(env.POTA_HOME, "plugin-update")));
    assert.equal(calls.length, 0);

    // First due run spawns detached runner and records checking state
    const first = sessionStartPluginAutoUpdate({ host: "claude", pluginRoot, env, now: NOW, spawn });
    assert.equal(first.started, true);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].command, process.execPath);
    assert.deepEqual(calls[0].args, [join(pluginRoot, "scripts", "pota-plugin-auto-update.mjs"), "run", "--host", "claude"]);
    assert.equal(calls[0].options.detached, true);
    assert.equal(calls[0].options.stdio, "ignore");
    assert.equal(calls[0].options.windowsHide, true);
    assert.equal(await realpath(calls[0].options.cwd), await realpath(env.POTA_HOME));

    // Throttled within 10m
    assert.equal(sessionStartPluginAutoUpdate({ host: "claude", pluginRoot, env, now: at(5 * 60 * 1000), spawn }).reason, "throttled");
    assert.equal(calls.length, 1);

    // After 10m with no lastCheckedAt -> spawns again
    assert.equal(sessionStartPluginAutoUpdate({ host: "claude", pluginRoot, env, now: at(SPAWN_THROTTLE_MS), spawn }).started, true);
    assert.equal(calls.length, 2);

    // Cooldown within 6h of lastCheckedAt, but still claims a pending notice once
    const paths = pluginAutoUpdatePaths(env, "claude");
    await writeFile(paths.state, JSON.stringify({
      schemaVersion: 1,
      host: "claude",
      currentVersion: "2.6.5",
      lastCheckedAt: at(SPAWN_THROTTLE_MS).toISOString(),
      lastSpawnedAt: at(SPAWN_THROTTLE_MS).toISOString(),
      lastStatus: "updated",
      consecutiveFailures: 0,
      nextAttemptAt: null,
      lastError: null,
    }));
    await writeFile(paths.notice, JSON.stringify({
      schemaVersion: 1,
      host: "claude",
      fromVersion: "2.6.4",
      toVersion: "2.6.5",
      updatedAt: at(SPAWN_THROTTLE_MS).toISOString(),
      shownAt: null,
    }));
    const duringCooldown = sessionStartPluginAutoUpdate({ host: "claude", pluginRoot, env, now: at(2 * 60 * 60 * 1000), spawn });
    assert.equal(duringCooldown.started, false);
    assert.equal(duringCooldown.reason, "cooldown");
    assert.equal(duringCooldown.notice?.toVersion, "2.6.5");

    const secondDuringCooldown = sessionStartPluginAutoUpdate({ host: "claude", pluginRoot, env, now: at(3 * 60 * 60 * 1000), spawn });
    assert.equal(secondDuringCooldown.started, false);
    assert.equal(secondDuringCooldown.notice, null);

    // After 6h cooldown -> spawns again
    assert.equal(sessionStartPluginAutoUpdate({ host: "claude", pluginRoot, env, now: at(SPAWN_THROTTLE_MS + CHECK_INTERVAL_MS), spawn }).started, true);
    assert.equal(calls.length, 3);

    // Backoff blocks until nextAttemptAt
    await writeFile(paths.state, JSON.stringify({
      schemaVersion: 1,
      host: "claude",
      currentVersion: "2.6.5",
      lastCheckedAt: at(SPAWN_THROTTLE_MS + CHECK_INTERVAL_MS).toISOString(),
      lastSpawnedAt: at(SPAWN_THROTTLE_MS + CHECK_INTERVAL_MS).toISOString(),
      lastStatus: "failed",
      consecutiveFailures: 1,
      nextAttemptAt: at(SPAWN_THROTTLE_MS + CHECK_INTERVAL_MS + BACKOFF_BASE_MS).toISOString(),
      lastError: "boom",
    }));
    assert.equal(
      sessionStartPluginAutoUpdate({ host: "claude", pluginRoot, env, now: at(SPAWN_THROTTLE_MS + CHECK_INTERVAL_MS + 30 * 60 * 1000), spawn }).reason,
      "backoff",
    );
    assert.equal(calls.length, 3);

    // Live lock suppresses spawn while still claiming a newly written notice, and second update creates a fresh claim
    await writeFile(paths.lock, JSON.stringify({ schemaVersion: 1, pid: process.pid, hostname: hostname(), nonce: "busy", acquiredAt: NOW.toISOString() }));
    await writeFile(paths.notice, JSON.stringify({
      schemaVersion: 1,
      host: "claude",
      fromVersion: "2.6.5",
      toVersion: "2.6.6",
      updatedAt: at(SPAWN_THROTTLE_MS + CHECK_INTERVAL_MS + BACKOFF_BASE_MS).toISOString(),
      shownAt: null,
    }));
    const whileLocked = sessionStartPluginAutoUpdate({
      host: "claude",
      pluginRoot,
      env,
      now: at(SPAWN_THROTTLE_MS + CHECK_INTERVAL_MS + BACKOFF_BASE_MS),
      spawn,
    });
    assert.equal(whileLocked.started, false);
    assert.equal(whileLocked.reason, "locked");
    assert.equal(whileLocked.notice?.fromVersion, "2.6.5");
    assert.equal(whileLocked.notice?.toVersion, "2.6.6");
    assert.equal(calls.length, 3);
  });
});

test("detached CLI execution works on a fresh POTA_HOME and rejects symlinks under plugin-update", async () => {
  await withWorkspace(async ({ temp, env }) => {
    const { agyHome, pluginRoot } = await setupAntigravityInstall(env, { version: "2.6.4", withGit: true });
    // Copy scripts/ into installed pluginRoot so the detached CLI runs from pluginRoot
    const scriptsDir = join(pluginRoot, "scripts");
    await mkdir(scriptsDir, { recursive: true });
    for (const file of ["pota-plugin-auto-update.mjs", "pota-paths.mjs", "pota-safe-fs.mjs", "pota-lifecycle-lock.mjs"]) {
      await writeFile(join(scriptsDir, file), await readFile(resolve("scripts", file)));
    }
    const fakeAgy = join(temp, "fake-agy.mjs");
    await writeFile(fakeAgy, `
import { writeFileSync } from "node:fs";
import { join } from "node:path";
const args = process.argv.slice(2);
if (args[0] === "plugin" && args[1] === "list") {
  console.log(JSON.stringify([{ name: "pota", enabled: true }]));
} else if (args[0] === "plugin" && args[1] === "install") {
  writeFileSync(join(process.env.ANTIGRAVITY_HOME, "plugins", "pota", "package.json"), JSON.stringify({ name: "@comento/pota-harness", version: "2.6.5" }));
} else process.exit(1);
`);

    await withLoopbackServer((_req, res) => {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ name: "@comento/pota-harness", version: "2.6.5" }));
    }, async (url) => {
      const freshEnv = { ...env, POTA_AGY_CLI: fakeAgy, POTA_PLUGIN_AUTO_UPDATE_URL: url };
      await assert.rejects(lstat(freshEnv.POTA_HOME));

      let child = null;
      const spawn = (...args) => {
        child = spawnProcess(...args);
        return child;
      };
      const started = sessionStartPluginAutoUpdate({ host: "antigravity", pluginRoot, env: freshEnv, now: new Date(), spawn });
      assert.equal(started.started, true);
      const keepAlive = setInterval(() => {}, 50);
      try {
        await new Promise((resolveExit) => {
          child.on("exit", resolveExit);
          child.on("error", resolveExit);
        });
      } finally {
        clearInterval(keepAlive);
      }

      const notice = claimUpdateNotice({ host: "antigravity", env: freshEnv, now: new Date() });
      assert.equal(notice?.fromVersion, "2.6.4");
      assert.equal(notice?.toVersion, "2.6.5");
    });

    // CLI usage exit codes
    const badCli = spawnSync(process.execPath, [resolve("scripts", "pota-plugin-auto-update.mjs"), "bogus"], { env, encoding: "utf8" });
    assert.equal(badCli.status, 2);

    // Symlink under plugin-update fails closed
    if (posix) {
      await rm(join(env.POTA_HOME, "plugin-update"), { recursive: true, force: true });
      const evilTarget = join(temp, "evil-dir");
      await mkdir(evilTarget, { recursive: true });
      await mkdir(env.POTA_HOME, { recursive: true });
      await symlink(evilTarget, join(env.POTA_HOME, "plugin-update"));
      const symlinkRun = await runPluginAutoUpdate({
        host: "antigravity",
        pluginRoot,
        env,
        now: NOW,
        fetchImpl: async () => new Response(JSON.stringify({ name: "@comento/pota-harness", version: "2.6.5" }), { status: 200 }),
      });
      assert.equal(symlinkRun.status, "failed");
      assert.equal((await readdir(evilTarget)).length, 0);
    }
  });
});

test("expired notices (> 14 days) are ignored and exclusive claim files prevent duplicate display", async () => {
  await withWorkspace(async ({ env }) => {
    const paths = pluginAutoUpdatePaths(env, "codex");
    await mkdir(paths.root, { recursive: true });

    // Expired notice (> 14 days)
    const noticeObj = {
      schemaVersion: 1,
      host: "codex",
      fromVersion: "2.6.4",
      toVersion: "2.6.5",
      updatedAt: NOW.toISOString(),
      shownAt: null,
    };
    await writeFile(paths.notice, JSON.stringify(noticeObj));
    assert.equal(claimUpdateNotice({ host: "codex", env, now: at(15 * 24 * 60 * 60 * 1000) }), null);

    // Pre-existing claim file blocks duplicate claim
    const noticeText = JSON.stringify(noticeObj);
    await writeFile(paths.notice, noticeText);
    const hash = createHash("sha256").update(noticeText).digest("hex").slice(0, 16);
    await writeFile(join(paths.root, `${paths.claimPrefix}${hash}`), "taken\n");
    assert.equal(claimUpdateNotice({ host: "codex", env, now: at(1000) }), null);
  });
});

async function withProcessHome(env, fn) {
  const previous = { HOME: process.env.HOME, POTA_HOME: process.env.POTA_HOME };
  process.env.HOME = env.HOME;
  process.env.POTA_HOME = env.POTA_HOME;
  try {
    return await fn();
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}

async function copyRunnablePlugin(targetRoot, version = "2.6.4") {
  await mkdir(targetRoot, { recursive: true });
  await cp(resolve("scripts"), join(targetRoot, "scripts"), { recursive: true });
  await cp(resolve("templates"), join(targetRoot, "templates"), { recursive: true });
  await writeFile(join(targetRoot, "package.json"), `${JSON.stringify({ name: "@comento/pota-harness", version }, null, 2)}\n`);
}

function makeRecorderSpawn() {
  const calls = [];
  const spawn = (command, args, options) => {
    calls.push({ command, args, options });
    return { on() {}, unref() {} };
  };
  return { calls, spawn };
}

test("runStateResult session-start spawns once per installed host and appends update notice after legacy migration", async () => {
  for (const host of SUPPORTED_HOSTS) {
    const install = await createLegacyInstall({ hosts: ["claude", "codex", "antigravity"] });
    const repo = join(install.temp, "repo");
    await mkdir(join(repo, ".git"), { recursive: true });
    const env = install.env;
    try {
      let setup;
      if (host === "claude") setup = await setupClaudeInstall(env, { version: "2.6.4" });
      else if (host === "codex") setup = await setupCodexInstall(env, { version: "2.6.4" });
      else setup = await setupAntigravityInstall(env, { version: "2.6.4", withGit: true });

      const { pluginRoot } = setup;
      const migRecorder = makeRecorderSpawn();
      const updateRecorder = makeRecorderSpawn();

      await withProcessHome(env, async () => {
        const first = await runStateResult("session-start", {
          root: repo,
          locale: "en_US",
          payload: { cwd: repo, session_id: `hook-${host}`, model: "haiku" },
          host,
          modelCeiling: { ceiling: "stronger", invalid: null },
          migration: { env, now: NOW, spawn: migRecorder.spawn, pluginRoot },
          autoUpdate: { enabled: true, spawn: updateRecorder.spawn },
        });
        assert.equal(first.status, 0);
        assert.equal(migRecorder.calls.length, 1);
        assert.equal(updateRecorder.calls.length, 1);
        assert.equal(updateRecorder.calls[0].command, process.execPath);
        assert.deepEqual(updateRecorder.calls[0].args, [
          join(pluginRoot, "scripts", "pota-plugin-auto-update.mjs"),
          "run",
          "--host",
          host,
        ]);
        assert.equal(updateRecorder.calls[0].options.detached, true);
        assert.equal(updateRecorder.calls[0].options.stdio, "ignore");
        assert.equal(updateRecorder.calls[0].options.windowsHide, true);
        assert.equal(await realpath(updateRecorder.calls[0].options.cwd), await realpath(env.POTA_HOME));

        // Seed a pending update notice and clear migration/state.json so both legacy-migration and auto-update notices fire together
        await rm(join(env.POTA_HOME, "migration", "state.json"), { force: true });
        const paths = pluginAutoUpdatePaths(env, host);
        await writeFile(paths.notice, JSON.stringify({
          schemaVersion: 1,
          host,
          fromVersion: "2.6.4",
          toVersion: "2.6.5",
          updatedAt: NOW.toISOString(),
          shownAt: null,
        }));

        const second = await runStateResult("session-start", {
          root: repo,
          locale: "en_US",
          payload: { cwd: repo, session_id: `hook-${host}`, model: "haiku" },
          host,
          modelCeiling: { ceiling: "stronger", invalid: null },
          migration: { env, now: at(60_000), spawn: migRecorder.spawn, pluginRoot },
          autoUpdate: { enabled: true, spawn: updateRecorder.spawn },
        });
        assert.equal(updateRecorder.calls.length, 1, "throttled within 10m");

        const expectedUpdateLine = updateNoticeLine({
          ko: false,
          notice: { host, fromVersion: "2.6.4", toVersion: "2.6.5" },
        });
        if (host === "codex") assert.match(expectedUpdateLine, /\/hooks/);

        const ctxLines = second.hookOutput.hookSpecificOutput.additionalContext.split("\n");
        assert.match(ctxLines.at(-5), /^Pota CLI: node /);
        assert.match(ctxLines.at(-4), /^Pota model ceiling: stronger/);
        assert.match(ctxLines.at(-3), /^Pota main model: haiku/);
        assert.match(ctxLines.at(-2), /^Pota: removing the legacy npm install/);
        assert.equal(ctxLines.at(-1), expectedUpdateLine);

        const sysLines = second.hookOutput.systemMessage.split("\n");
        assert.equal(sysLines.length, 2);
        assert.match(sysLines[0], /^Pota: removing the legacy npm install/);
        assert.equal(sysLines[1], expectedUpdateLine);

        // One-shot: a third session-start does not repeat the auto-update notice
        const third = await runStateResult("session-start", {
          root: repo,
          locale: "en_US",
          payload: { cwd: repo, session_id: `hook-${host}`, model: "haiku" },
          host,
          modelCeiling: { ceiling: "stronger", invalid: null },
          migration: { env, now: at(120_000), spawn: migRecorder.spawn, pluginRoot },
          autoUpdate: { enabled: true, spawn: updateRecorder.spawn },
        });
        assert.equal(third.hookOutput.hookSpecificOutput.additionalContext.split("\n").includes(expectedUpdateLine), false);
        assert.equal(third.hookOutput.systemMessage, undefined);

        // Fresh session in ko_KR with mainModelNotice + legacy-migration + plugin-auto-update preserves exact systemMessage order
        await rm(join(env.POTA_HOME, "migration", "state.json"), { force: true });
        await writeFile(paths.notice, JSON.stringify({
          schemaVersion: 1,
          host,
          fromVersion: "2.6.5",
          toVersion: "2.6.6",
          updatedAt: at(180_000).toISOString(),
          shownAt: null,
        }));
        const koResult = await runStateResult("session-start", {
          root: repo,
          locale: "ko_KR",
          payload: { cwd: repo, session_id: `hook-${host}-ko`, model: "haiku" },
          host,
          modelCeiling: { ceiling: "stronger", invalid: null },
          migration: { env, now: at(180_000), spawn: migRecorder.spawn, pluginRoot },
          autoUpdate: { enabled: true, spawn: updateRecorder.spawn },
        });
        const expectedKoLine = updateNoticeLine({
          ko: true,
          notice: { host, fromVersion: "2.6.5", toVersion: "2.6.6" },
        });
        if (host === "codex") assert.match(expectedKoLine, /\/hooks/);
        const koCtxLines = koResult.hookOutput.hookSpecificOutput.additionalContext.split("\n");
        assert.match(koCtxLines.at(-5), /^Pota CLI: node /);
        assert.match(koCtxLines.at(-4), /^Pota model ceiling: stronger/);
        assert.match(koCtxLines.at(-3), /^Pota main model: haiku/);
        assert.match(koCtxLines.at(-2), /^Pota: 기존 npm 설치본/);
        assert.equal(koCtxLines.at(-1), expectedKoLine);
        const koSysLines = koResult.hookOutput.systemMessage.split("\n");
        assert.equal(koSysLines.length, 3);
        assert.match(koSysLines[0], /^Pota: 이 세션의 main 모델/);
        assert.match(koSysLines[1], /^Pota: 기존 npm 설치본/);
        assert.equal(koSysLines[2], expectedKoLine);
      });
    } finally {
      await install.cleanup();
    }
  }
});

test("pota-state.mjs CLI entry activates auto-update for claude and codex but stays inert for unknown host", async () => {
  await withWorkspace(async ({ temp, env }) => {
    const repo = join(temp, "repo");
    await mkdir(join(repo, ".git"), { recursive: true });

    // Unknown host on CLI never creates plugin-update even with an installed copy
    const { pluginRoot: claudeRoot } = await setupClaudeInstall(env, { version: "2.6.4" });
    await copyRunnablePlugin(claudeRoot, "2.6.4");
    const unknownOut = spawnSync(process.execPath, [join(claudeRoot, "scripts", "pota-state.mjs"), "session-start"], {
      cwd: repo,
      env,
      input: JSON.stringify({ cwd: repo, session_id: "cli-unknown" }),
      encoding: "utf8",
    });
    assert.equal(unknownOut.status, 0, unknownOut.stderr);
    assert.equal(existsSync(join(env.POTA_HOME, "plugin-update")), false);

    // Claude and Codex CLI entries read notice-<host>.json (with recent lastCheckedAt so no network spawn occurs)
    for (const host of ["claude", "codex"]) {
      const root = host === "claude"
        ? claudeRoot
        : (await setupCodexInstall(env, { version: "2.6.4" })).pluginRoot;
      if (host === "codex") await copyRunnablePlugin(root, "2.6.4");

      const paths = pluginAutoUpdatePaths(env, host);
      await mkdir(paths.root, { recursive: true });
      await writeFile(paths.state, JSON.stringify({
        schemaVersion: 1,
        host,
        currentVersion: "2.6.4",
        lastCheckedAt: new Date().toISOString(),
        lastStatus: "updated",
      }));
      await writeFile(paths.notice, JSON.stringify({
        schemaVersion: 1,
        host,
        fromVersion: "2.6.4",
        toVersion: "2.6.5",
        updatedAt: new Date().toISOString(),
        shownAt: null,
      }));

      const first = spawnSync(process.execPath, [join(root, "scripts", "pota-state.mjs"), "session-start", host], {
        cwd: repo,
        env,
        input: JSON.stringify({ cwd: repo, session_id: `cli-${host}` }),
        encoding: "utf8",
      });
      assert.equal(first.status, 0, first.stderr);
      assert.equal(first.stderr, "");
      const parsed = JSON.parse(first.stdout);
      const expected = updateNoticeLine({ ko: false, notice: { host, fromVersion: "2.6.4", toVersion: "2.6.5" } });
      assert.equal(parsed.hookSpecificOutput.additionalContext.split("\n").at(-1), expected);
      assert.equal(parsed.systemMessage, expected);
      if (host === "codex") assert.match(expected, /\/hooks/);

      const second = spawnSync(process.execPath, [join(root, "scripts", "pota-state.mjs"), "session-start", host], {
        cwd: repo,
        env,
        input: JSON.stringify({ cwd: repo, session_id: `cli-${host}` }),
        encoding: "utf8",
      });
      assert.equal(second.status, 0, second.stderr);
      assert.equal(JSON.parse(second.stdout).systemMessage, undefined);
    }
  });
});

test("library default, non-SessionStart events, unknown host, and errors/corruption leave capsule unchanged and exit 0", async () => {
  await withWorkspace(async ({ temp, env }) => {
    const repo = join(temp, "repo");
    await mkdir(join(repo, ".git"), { recursive: true });
    const { pluginRoot } = await setupClaudeInstall(env, { version: "2.6.4" });
    await copyRunnablePlugin(pluginRoot, "2.6.4");

    await withProcessHome(env, async () => {
      const { calls, spawn } = makeRecorderSpawn();
      const baseline = await runStateResult("session-start", {
        root: repo,
        locale: "en_US",
        payload: { cwd: repo, session_id: "safe-s1" },
        host: "unknown",
      });

      // Library default (autoUpdate omitted) does nothing even with pending notice on disk
      const paths = pluginAutoUpdatePaths(env, "claude");
      await mkdir(paths.root, { recursive: true });
      const noticePayload = JSON.stringify({
        schemaVersion: 1,
        host: "claude",
        fromVersion: "2.6.4",
        toVersion: "2.6.5",
        updatedAt: NOW.toISOString(),
        shownAt: null,
      });
      await writeFile(paths.notice, noticePayload);

      const libDefault = await runStateResult("session-start", {
        root: repo,
        locale: "en_US",
        payload: { cwd: repo, session_id: "safe-s1" },
        host: "claude",
        migration: { env, now: NOW, pluginRoot, spawn },
      });
      assert.deepEqual(libDefault, baseline);
      assert.equal(calls.length, 0);
      assert.equal(JSON.parse(await readFile(paths.notice, "utf8")).shownAt, null);

      // host: "unknown" with autoUpdate.enabled: true does nothing
      const unknownHost = await runStateResult("session-start", {
        root: repo,
        locale: "en_US",
        payload: { cwd: repo, session_id: "safe-s1" },
        host: "unknown",
        autoUpdate: { enabled: true, env, now: NOW, pluginRoot, spawn },
      });
      assert.deepEqual(unknownHost, baseline);
      assert.equal(calls.length, 0);
      assert.equal(JSON.parse(await readFile(paths.notice, "utf8")).shownAt, null);

      // Non-SessionStart events never trigger auto-update
      for (const event of ["user-prompt-submit", "post-tool-use", "stop", "subagent-stop"]) {
        await runStateResult(event, {
          root: repo,
          locale: "en_US",
          payload: { cwd: repo, session_id: "safe-s1" },
          host: "claude",
          autoUpdate: { enabled: true, env, now: NOW, pluginRoot, spawn },
        });
      }
      assert.equal(calls.length, 0);
      assert.equal(JSON.parse(await readFile(paths.notice, "utf8")).shownAt, null);

      // Corrupt state/notice and throwing spawn are swallowed with unchanged capsule and status 0
      await writeFile(paths.state, "{corrupt-state");
      await writeFile(paths.notice, "{corrupt-notice");
      const throwingSpawn = () => { throw new Error("spawn failed"); };
      const failedSpawn = await runStateResult("session-start", {
        root: repo,
        locale: "en_US",
        payload: { cwd: repo, session_id: "safe-s1" },
        host: "claude",
        autoUpdate: { enabled: true, env, now: NOW, pluginRoot, spawn: throwingSpawn },
      });
      assert.deepEqual(failedSpawn, baseline);

      // CLI entry with corrupt state/notice and opt-out still exits 0 and keeps baseline capsule
      const cliBaseline = spawnSync(
        process.execPath,
        [join(pluginRoot, "scripts", "pota-state.mjs"), "session-start"],
        {
          cwd: repo,
          env,
          input: JSON.stringify({ cwd: repo, session_id: "safe-s1" }),
          encoding: "utf8",
        },
      );
      assert.equal(cliBaseline.status, 0, cliBaseline.stderr);
      const cliRun = spawnSync(
        process.execPath,
        [join(pluginRoot, "scripts", "pota-state.mjs"), "session-start", "claude"],
        {
          cwd: repo,
          env: { ...env, POTA_PLUGIN_AUTO_UPDATE: "0" },
          input: JSON.stringify({ cwd: repo, session_id: "safe-s1" }),
          encoding: "utf8",
        },
      );
      assert.equal(cliRun.status, 0, cliRun.stderr);
      assert.equal(cliRun.stdout, cliBaseline.stdout);

      // Direct autoUpdate options (without migration) still spawn once when enabled
      await rm(join(env.POTA_HOME, "plugin-update"), { recursive: true, force: true });
      const direct = await runStateResult("session-start", {
        root: repo,
        locale: "en_US",
        payload: { cwd: repo, session_id: "safe-s2" },
        host: "claude",
        autoUpdate: { enabled: true, env, now: NOW, pluginRoot, spawn },
      });
      assert.equal(direct.status, 0);
      assert.equal(calls.length, 1);
    });
  });
});

test("Antigravity adapter enables auto-update on session-start and folds update notice once into injectSteps", async () => {
  await withWorkspace(async ({ temp, env }) => {
    const repo = join(temp, "repo");
    await mkdir(join(repo, ".git"), { recursive: true });
    const { pluginRoot } = await setupAntigravityInstall(env, { version: "2.6.4", withGit: true });
    const paths = pluginAutoUpdatePaths(env, "antigravity");
    await mkdir(paths.root, { recursive: true });
    await writeFile(paths.notice, JSON.stringify({
      schemaVersion: 1,
      host: "antigravity",
      fromVersion: "2.6.4",
      toVersion: "2.6.5",
      updatedAt: NOW.toISOString(),
      shownAt: null,
    }));

    const { calls, spawn } = makeRecorderSpawn();
    const receivedOptions = [];
    const run = (event, options) => {
      receivedOptions.push({ event, options });
      return runStateResult(event, {
        ...options,
        autoUpdate: { ...options.autoUpdate, pluginRoot, spawn },
      });
    };

    await withProcessHome(env, async () => {
      const output = await runAntigravityHook(
        "session-start",
        { conversationId: "agy-hook-update", workspacePaths: [repo] },
        { env, now: NOW, run },
      );
      assert.equal(receivedOptions.length, 1);
      assert.deepEqual(receivedOptions[0].options.autoUpdate, { enabled: true, env, now: NOW });
      assert.equal(calls.length, 1);
      assert.deepEqual(calls[0].args, [join(pluginRoot, "scripts", "pota-plugin-auto-update.mjs"), "run", "--host", "antigravity"]);

      const text = output.injectSteps[0].systemMessage.systemMessage;
      const expected = updateNoticeLine({
        ko: false,
        notice: { host: "antigravity", fromVersion: "2.6.4", toVersion: "2.6.5" },
      });
      const lines = text.split("\n");
      assert.equal(lines.at(-1), expected);
      assert.equal(lines.filter((line) => line === expected).length, 1, "update notice is deduplicated across additionalContext and systemMessage");

      const repeat = await runAntigravityHook(
        "session-start",
        { conversationId: "agy-hook-update", workspacePaths: [repo] },
        { env, now: at(60_000), run },
      );
      assert.equal(repeat.injectSteps[0].systemMessage.systemMessage.split("\n").includes(expected), false);
    });
  });
});
