#!/usr/bin/env node
import { spawn as spawnProcess, spawnSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import {
  lstatSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  realpathSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";

const realpathNative = realpathSync.native ?? realpathSync;
import { homedir, hostname } from "node:os";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createLifecycleLock } from "./pota-lifecycle-lock.mjs";
import { potaHome, resolvePluginRoot } from "./pota-paths.mjs";
import { readJsonFile } from "./pota-safe-fs.mjs";

// Claude Code, Codex, Antigravity 세 호스트의 공식 플러그인 자동 업데이트 코어 모듈.
// 각 호스트에 실제로 Pota 플러그인이 설치되어 있을 때만 동작하며, 플러그인 루트에는 어떤 파일도 쓰지 않는다.
export const SUPPORTED_HOSTS = Object.freeze(["claude", "codex", "antigravity"]);
export const DEFAULT_REMOTE_PACKAGE_URL = "https://raw.githubusercontent.com/comento/pota-harness/main/package.json";
export const CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000;
export const SPAWN_THROTTLE_MS = 10 * 60 * 1000;
export const BACKOFF_BASE_MS = 60 * 60 * 1000;
export const BACKOFF_MAX_MS = 24 * 60 * 60 * 1000;
export const LOCK_MAX_AGE_MS = 10 * 60 * 1000;

const SCHEMA_VERSION = 1;
const CLAIM_KEEP_MS = 10 * 60 * 1000;
const NOTICE_MAX_AGE_MS = 14 * 24 * 60 * 60 * 1000;
const FETCH_TIMEOUT_MS = 10_000;
const MAX_REMOTE_PACKAGE_BYTES = 64 * 1024;
const SMALL_CONFIG_LIMIT = 256 * 1024;
const TOML_LIMIT = 1024 * 1024;
const CLI_LIST_TIMEOUT_MS = 15_000;
const CLI_CALL_TIMEOUT_MS = 60_000;
const NOTICE_MAX_CHARS = 240;
const LOCK_BUSY = "Timed out waiting for Pota lifecycle lock";
const OFF_VALUES = new Set(["0", "false", "off", "no"]);
const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]", "::1"]);
const ALLOWED_PACKAGE_NAMES = new Set(["@comento/pota-harness", "pota"]);
const SEMVER_PATTERN = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?$/;
const TOML_KEY = String.raw`(?:[A-Za-z0-9_-]+|"(?:[^"\\]|\\.)*"|'[^']*')`;
const TOML_DOTTED_KEY = String.raw`\s*${TOML_KEY}(?:\s*\.\s*${TOML_KEY})*\s*`;
const TOML_HEADER = new RegExp(String.raw`^\s*(?:\[\[(${TOML_DOTTED_KEY})\]\]|\[(${TOML_DOTTED_KEY})\])\s*(?:#.*)?$`);
const UNSAFE_TEXT = /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g;
const HOST_LABELS = Object.freeze({ claude: "Claude Code", codex: "Codex", antigravity: "Antigravity" });
const USAGE = "Usage: pota-plugin-auto-update.mjs run --host <claude|codex|antigravity>";

if (isCliEntry()) {
  try {
    const parsed = parseCliArgs(process.argv.slice(2));
    if (parsed.command === "help") {
      console.log(USAGE);
    } else {
      const result = await runPluginAutoUpdate({ host: parsed.host });
      console.log(JSON.stringify(result));
      if (result.status === "failed") process.exitCode = 1;
    }
  } catch (error) {
    console.error(`Pota plugin auto-update error: ${error.message}`);
    process.exitCode = error.usage ? 2 : 1;
  }
}

/**
 * 엄격한 SemVer 문자열을 파싱하고 유효하지 않으면 null을 반환한다.
 * @param {unknown} value
 */
export function parseSemver(value) {
  if (typeof value !== "string") return null;
  const match = value.match(SEMVER_PATTERN);
  if (!match) return null;
  const major = Number(match[1]);
  const minor = Number(match[2]);
  const patch = Number(match[3]);
  if (!Number.isSafeInteger(major) || !Number.isSafeInteger(minor) || !Number.isSafeInteger(patch)) return null;
  return {
    raw: value,
    major,
    minor,
    patch,
    prerelease: match[4] ? match[4].split(".") : [],
    build: match[5] ?? null,
  };
}

/**
 * 두 SemVer 문자열 또는 파싱 객체를 SemVer 2.0.0 우선순위로 비교한다.
 * @param {string | ReturnType<parseSemver>} left
 * @param {string | ReturnType<parseSemver>} right
 */
export function compareSemver(left, right) {
  const a = typeof left === "string" ? parseSemver(left) : left;
  const b = typeof right === "string" ? parseSemver(right) : right;
  if (!a || !b) throw new Error("Invalid semver value");
  if (a.major !== b.major) return a.major > b.major ? 1 : -1;
  if (a.minor !== b.minor) return a.minor > b.minor ? 1 : -1;
  if (a.patch !== b.patch) return a.patch > b.patch ? 1 : -1;

  const aPre = a.prerelease;
  const bPre = b.prerelease;
  if (aPre.length === 0 && bPre.length === 0) return 0;
  if (aPre.length === 0) return 1;
  if (bPre.length === 0) return -1;

  const limit = Math.min(aPre.length, bPre.length);
  for (let i = 0; i < limit; i += 1) {
    const cmp = comparePrereleaseIdentifier(aPre[i], bPre[i]);
    if (cmp !== 0) return cmp;
  }
  if (aPre.length === bPre.length) return 0;
  return aPre.length > bPre.length ? 1 : -1;
}

function comparePrereleaseIdentifier(left, right) {
  const leftNum = /^\d+$/.test(left);
  const rightNum = /^\d+$/.test(right);
  if (leftNum && rightNum) {
    const a = Number(left);
    const b = Number(right);
    return a === b ? 0 : a > b ? 1 : -1;
  }
  if (leftNum !== rightNum) return leftNum ? -1 : 1;
  return left === right ? 0 : left > right ? 1 : -1;
}

/**
 * 플러그인 자동 업데이트 활성 여부를 반환한다(1.x POTA_AUTO_UPGRADE·autoUpgrade는 무시).
 * @param {NodeJS.ProcessEnv} [env]
 */
export function isPluginAutoUpdateEnabled(env = process.env) {
  const raw = env?.POTA_PLUGIN_AUTO_UPDATE;
  if (typeof raw === "string" && OFF_VALUES.has(raw.trim().toLowerCase())) return false;
  const config = readJsonFile(join(potaHome(env), "config.json"), SMALL_CONFIG_LIMIT);
  return !(config.status === "ok" && config.value?.pluginAutoUpdate === false);
}

/**
 * <POTA_HOME>/plugin-update/ 아래 호스트별 상태·lock·알림 경로를 반환한다.
 * @param {NodeJS.ProcessEnv} [env]
 * @param {string | null} [host]
 */
export function pluginAutoUpdatePaths(env = process.env, host = null) {
  const root = join(potaHome(env), "plugin-update");
  const buildHost = (name) => ({
    state: join(root, `state-${name}.json`),
    lock: join(root, `${name}.lock`),
    notice: join(root, `notice-${name}.json`),
    claimPrefix: `notice-${name}.claim.`,
  });
  if (host !== null) {
    if (!SUPPORTED_HOSTS.includes(host)) throw new Error(`Unsupported host: ${host}`);
    return { root, ...buildHost(host) };
  }
  return {
    root,
    hosts: Object.fromEntries(SUPPORTED_HOSTS.map((name) => [name, buildHost(name)])),
  };
}

/**
 * 현재 실행 중인 pluginRoot가 해당 호스트의 실제 플러그인 설치본인지 fail-closed로 검증한다.
 * @param {string} host
 * @param {{ pluginRoot?: string, env?: NodeJS.ProcessEnv }} [options]
 */
export function detectInstalledPlugin(host, { pluginRoot = resolvePluginRoot(import.meta.url), env = process.env } = {}) {
  if (!SUPPORTED_HOSTS.includes(host)) return { installed: false, reason: "unsupported-host" };
  if (typeof pluginRoot !== "string" || pluginRoot.length === 0) return { installed: false, reason: "missing-plugin-root" };

  const resolvedPluginRoot = resolve(pluginRoot);
  const rootInfo = lstatOrNull(resolvedPluginRoot);
  if (!rootInfo) return { installed: false, reason: "missing-plugin-root" };
  if (rootInfo.isSymbolicLink()) return { installed: false, reason: "symlink-escape" };
  if (!rootInfo.isDirectory()) return { installed: false, reason: "not-a-directory" };

  const pkg = readJsonFile(join(resolvedPluginRoot, "package.json"));
  if (pkg.status !== "ok" || !isPlainObject(pkg.value)) return { installed: false, reason: "invalid-package-json" };
  if (!ALLOWED_PACKAGE_NAMES.has(pkg.value.name)) return { installed: false, reason: "invalid-package-name" };
  if (typeof pkg.value.version !== "string" || !parseSemver(pkg.value.version)) {
    return { installed: false, reason: "invalid-package-version" };
  }

  let realPluginRoot;
  try {
    realPluginRoot = realpathNative(resolvedPluginRoot);
  } catch {
    return { installed: false, reason: "missing-plugin-root" };
  }

  if (host === "claude") return detectClaudePlugin({ env, resolvedPluginRoot, realPluginRoot, version: pkg.value.version });
  if (host === "codex") return detectCodexPlugin({ env, resolvedPluginRoot, realPluginRoot, version: pkg.value.version });
  return detectAntigravityPlugin({ env, resolvedPluginRoot, realPluginRoot, version: pkg.value.version });
}

function validateConfigRootAndPluginPath(configRoot, resolvedPluginRoot) {
  const rootInfo = lstatOrNull(configRoot);
  if (!rootInfo) return { ok: false, reason: "not-installed" };
  if (rootInfo.isSymbolicLink()) return { ok: false, reason: "symlink-escape" };
  if (!rootInfo.isDirectory()) return { ok: false, reason: "not-installed" };

  let realConfigRoot;
  try {
    realConfigRoot = realpathNative(configRoot);
  } catch {
    return { ok: false, reason: "not-installed" };
  }

  // 기준 홈 내부(또는 OS 상위 symlink로 연결된 realConfigRoot 내부)의 모든 경로 컴포넌트에 심볼릭 링크를 금지한다.
  if (isInside(configRoot, resolvedPluginRoot)) {
    return noSymlinkComponentsSync(configRoot, resolvedPluginRoot);
  }
  if (isInside(realConfigRoot, resolvedPluginRoot)) {
    return noSymlinkComponentsSync(realConfigRoot, resolvedPluginRoot);
  }
  return { ok: false, reason: "not-installed-path" };
}

function detectClaudePlugin({ env, resolvedPluginRoot, realPluginRoot, version }) {
  const claudeDir = resolve(nonEmpty(env.CLAUDE_CONFIG_DIR) ?? nonEmpty(env.CLAUDE_HOME) ?? join(userHome(env), ".claude"));
  const pathCheck = validateConfigRootAndPluginPath(claudeDir, resolvedPluginRoot);
  if (!pathCheck.ok) return { installed: false, reason: pathCheck.reason };

  const cacheParent = join(claudeDir, "plugins", "cache", "pota-harness", "pota");
  const cacheCheck = noSymlinkComponentsSync(claudeDir, cacheParent);
  if (!cacheCheck.ok) {
    return { installed: false, reason: cacheCheck.reason === "missing" ? "not-installed-path" : cacheCheck.reason };
  }

  let realCacheParent;
  try {
    realCacheParent = realpathNative(cacheParent);
  } catch {
    return { installed: false, reason: "not-installed-path" };
  }
  if (!isDirectChildDir(realCacheParent, realPluginRoot)) return { installed: false, reason: "not-installed-path" };
  if (lstatOrNull(join(resolvedPluginRoot, ".git"))) return { installed: false, reason: "local-checkout" };

  const installedPath = join(claudeDir, "plugins", "installed_plugins.json");
  const installedCheck = noSymlinkComponentsSync(claudeDir, installedPath);
  if (!installedCheck.ok) {
    return { installed: false, reason: installedCheck.reason === "missing" ? "not-installed" : installedCheck.reason };
  }
  const installedJson = readJsonFile(installedPath, SMALL_CONFIG_LIMIT);
  if (installedJson.status !== "ok" || !isPlainObject(installedJson.value)) {
    return { installed: false, reason: "invalid-installed-plugins" };
  }
  const entries = installedJson.value?.plugins?.["pota@pota-harness"];
  if (!Array.isArray(entries)) return { installed: false, reason: "not-installed" };

  const matchesInstallPath = (entry) => {
    if (typeof entry?.installPath !== "string") return false;
    if (isInside(claudeDir, entry.installPath) && !noSymlinkComponentsSync(claudeDir, entry.installPath).ok) return false;
    return tryRealpath(entry.installPath) === realPluginRoot;
  };
  const matching = entries.find((entry) => matchesInstallPath(entry) && entry.enabled !== false)
    ?? entries.find(matchesInstallPath);
  if (!matching) return { installed: false, reason: "not-installed" };
  if (matching.enabled === false) return { installed: false, reason: "disabled" };

  const settingsJson = readJsonFile(join(claudeDir, "settings.json"), SMALL_CONFIG_LIMIT);
  if (settingsJson.status === "ok" && settingsJson.value?.enabledPlugins?.["pota@pota-harness"] === false) {
    return { installed: false, reason: "disabled" };
  }

  const knownPath = join(claudeDir, "plugins", "known_marketplaces.json");
  if (lstatOrNull(knownPath)) {
    const knownCheck = noSymlinkComponentsSync(claudeDir, knownPath);
    if (!knownCheck.ok) return { installed: false, reason: knownCheck.reason };
    const knownJson = readJsonFile(knownPath, SMALL_CONFIG_LIMIT);
    if (knownJson.status !== "ok" || !isPlainObject(knownJson.value)) {
      return { installed: false, reason: "invalid-known-marketplaces" };
    }
    const marketplace = knownJson.value["pota-harness"];
    if (marketplace?.source?.source === "directory" || marketplace?.source === "directory") {
      return { installed: false, reason: "local-marketplace" };
    }
  }

  const scope = typeof matching.scope === "string" ? matching.scope : null;
  let projectPath = null;
  if (scope === "project" || scope === "local") {
    if (matching.projectPath !== undefined && matching.projectPath !== null) {
      const projectCheck = validateClaudeProjectPath(matching.projectPath, claudeDir);
      if (!projectCheck.ok) return { installed: false, reason: projectCheck.reason };
      projectPath = projectCheck.projectPath;
    }
  }

  return {
    installed: true,
    host: "claude",
    version,
    pluginRoot: realPluginRoot,
    configRoot: claudeDir,
    scope,
    projectPath,
  };
}

function detectCodexPlugin({ env, resolvedPluginRoot, realPluginRoot, version }) {
  const codexHome = resolve(nonEmpty(env.CODEX_HOME) ?? join(userHome(env), ".codex"));
  const codexConfig = resolve(nonEmpty(env.CODEX_CONFIG_PATH) ?? join(codexHome, "config.toml"));
  const pathCheck = validateConfigRootAndPluginPath(codexHome, resolvedPluginRoot);
  if (!pathCheck.ok) return { installed: false, reason: pathCheck.reason };

  const cacheParent = join(codexHome, "plugins", "cache", "pota-harness", "pota");
  const cacheCheck = noSymlinkComponentsSync(codexHome, cacheParent);
  if (!cacheCheck.ok) {
    return { installed: false, reason: cacheCheck.reason === "missing" ? "not-installed-path" : cacheCheck.reason };
  }

  let realCacheParent;
  try {
    realCacheParent = realpathNative(cacheParent);
  } catch {
    return { installed: false, reason: "not-installed-path" };
  }
  if (!isDirectChildDir(realCacheParent, realPluginRoot)) return { installed: false, reason: "not-installed-path" };
  if (lstatOrNull(join(resolvedPluginRoot, ".git"))) return { installed: false, reason: "local-checkout" };

  if (lstatOrNull(codexConfig)) {
    if (isInside(codexHome, codexConfig)) {
      const cfgCheck = noSymlinkComponentsSync(codexHome, codexConfig);
      if (!cfgCheck.ok) return { installed: false, reason: cfgCheck.reason };
    }
    const cfgInfo = lstatOrNull(codexConfig);
    if (!cfgInfo || cfgInfo.isSymbolicLink() || !cfgInfo.isFile() || cfgInfo.size > TOML_LIMIT) {
      return { installed: false, reason: "invalid-codex-config" };
    }
    let text;
    try {
      text = readFileSync(codexConfig, "utf8");
    } catch {
      return { installed: false, reason: "invalid-codex-config" };
    }
    const sections = splitTomlSections(text);
    for (const section of sections) {
      const keys = parseTomlHeaderSegments(section.header);
      if (!keys) continue;
      if (keys.length === 2 && keys[0] === "plugins" && keys[1] === "pota@pota-harness") {
        if (tomlBoolValue(section.text, "enabled") === false) return { installed: false, reason: "disabled" };
      }
      if (keys.length === 2 && keys[0] === "marketplaces" && keys[1] === "pota-harness") {
        if (tomlStringValue(section.text, "source_type") === "local") return { installed: false, reason: "local-marketplace" };
      }
    }
  }

  return {
    installed: true,
    host: "codex",
    version,
    pluginRoot: realPluginRoot,
    configRoot: codexHome,
    codexConfig,
  };
}

function detectAntigravityPlugin({ env, resolvedPluginRoot, realPluginRoot, version }) {
  const agyConfigHome = resolve(nonEmpty(env.ANTIGRAVITY_HOME) ?? join(userHome(env), ".gemini", "config"));
  const pathCheck = validateConfigRootAndPluginPath(agyConfigHome, resolvedPluginRoot);
  if (!pathCheck.ok) return { installed: false, reason: pathCheck.reason };

  const expectedRoot = join(agyConfigHome, "plugins", "pota");
  const rootCheck = noSymlinkComponentsSync(agyConfigHome, expectedRoot);
  if (!rootCheck.ok) {
    return { installed: false, reason: rootCheck.reason === "missing" ? "not-installed-path" : rootCheck.reason };
  }

  let realExpectedRoot;
  try {
    realExpectedRoot = realpathNative(expectedRoot);
  } catch {
    return { installed: false, reason: "not-installed-path" };
  }
  // Antigravity 설치본에는 .git 디렉터리가 정상 존재하므로 .git 유무로 거부하지 않는다.
  if (realPluginRoot !== realExpectedRoot) return { installed: false, reason: "not-installed-path" };

  const agyConfigPath = join(agyConfigHome, "config.json");
  if (lstatOrNull(agyConfigPath)) {
    const cfgCheck = noSymlinkComponentsSync(agyConfigHome, agyConfigPath);
    if (!cfgCheck.ok) return { installed: false, reason: cfgCheck.reason };
    const cfg = readJsonFile(agyConfigPath, SMALL_CONFIG_LIMIT);
    if (cfg.status !== "ok" || !isPlainObject(cfg.value)) return { installed: false, reason: "invalid-antigravity-config" };
    if (cfg.value?.plugins?.pota?.enabled === false) return { installed: false, reason: "disabled" };
  }

  return {
    installed: true,
    host: "antigravity",
    version,
    pluginRoot: realPluginRoot,
    configRoot: agyConfigHome,
  };
}

/**
 * 원격 package.json을 HTTPS(또는 loopback HTTP)로 가져와 패키지명과 안정 SemVer를 검증한다.
 * @param {{ url?: string, env?: NodeJS.ProcessEnv, fetchImpl?: typeof fetch, timeoutMs?: number }} [options]
 */
export async function fetchRemoteVersion({
  url,
  env = process.env,
  fetchImpl = globalThis.fetch,
  timeoutMs = FETCH_TIMEOUT_MS,
} = {}) {
  const targetUrl = nonEmpty(url) ?? nonEmpty(env?.POTA_PLUGIN_AUTO_UPDATE_URL) ?? DEFAULT_REMOTE_PACKAGE_URL;
  assertAllowedRemoteUrl(targetUrl);
  if (typeof fetchImpl !== "function") throw new Error("fetch is not available in this Node.js");

  const response = await fetchImpl(targetUrl, {
    redirect: "follow",
    signal: AbortSignal.timeout(timeoutMs),
    headers: { accept: "application/json" },
  });
  if (typeof response?.url === "string" && response.url.length > 0) {
    assertAllowedRemoteUrl(response.url);
  }
  if (!response?.ok) throw new Error(`Remote version check failed: HTTP ${response?.status ?? "unknown"}`);

  const declaredLength = response.headers?.get?.("content-length");
  if (typeof declaredLength === "string" && declaredLength.length > 0) {
    const declared = Number(declaredLength);
    if (Number.isFinite(declared) && declared > MAX_REMOTE_PACKAGE_BYTES) {
      throw new Error(`Remote package.json exceeds ${MAX_REMOTE_PACKAGE_BYTES} bytes`);
    }
  }

  const buffer = await readResponseBounded(response, MAX_REMOTE_PACKAGE_BYTES);
  let parsed;
  try {
    parsed = JSON.parse(buffer.toString("utf8"));
  } catch {
    throw new Error("Remote package.json is not valid JSON");
  }
  if (!isPlainObject(parsed)) throw new Error("Remote package.json must be a JSON object");
  if (parsed.name !== "@comento/pota-harness") throw new Error(`Unexpected remote package name: ${String(parsed.name)}`);
  if (typeof parsed.version !== "string") throw new Error("Remote package.json version must be a string");

  const semver = parseSemver(parsed.version);
  if (!semver) throw new Error(`Invalid remote semver version: ${parsed.version}`);
  if (semver.prerelease.length > 0) {
    const error = new Error(`Remote prerelease version is ignored: ${parsed.version}`);
    error.code = "POTA_REMOTE_PRERELEASE";
    throw error;
  }

  return {
    url: typeof response.url === "string" && response.url.length > 0 ? response.url : targetUrl,
    name: parsed.name,
    version: parsed.version,
    semver,
  };
}

function assertAllowedRemoteUrl(rawUrl) {
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error(`Invalid remote update URL: ${String(rawUrl)}`);
  }
  if (parsed.protocol === "https:") return;
  if (parsed.protocol === "http:" && LOOPBACK_HOSTS.has(parsed.hostname.toLowerCase())) return;
  throw new Error(`Disallowed remote update URL: ${parsed.protocol}//${parsed.hostname}`);
}

async function readResponseBounded(response, maxBytes) {
  if (response.body && typeof response.body.getReader === "function") {
    const reader = response.body.getReader();
    const chunks = [];
    let total = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        const chunk = Buffer.from(value);
        total += chunk.length;
        if (total > maxBytes) {
          await reader.cancel().catch(() => {});
          throw new Error(`Remote package.json exceeds ${maxBytes} bytes`);
        }
        chunks.push(chunk);
      }
    } finally {
      reader.releaseLock?.();
    }
    return Buffer.concat(chunks, total);
  }
  if (typeof response.arrayBuffer === "function") {
    const buffer = Buffer.from(await response.arrayBuffer());
    if (buffer.length > maxBytes) throw new Error(`Remote package.json exceeds ${maxBytes} bytes`);
    return buffer;
  }
  if (typeof response.text === "function") {
    const buffer = Buffer.from(await response.text(), "utf8");
    if (buffer.length > maxBytes) throw new Error(`Remote package.json exceeds ${maxBytes} bytes`);
    return buffer;
  }
  throw new Error("Unsupported fetch response object");
}

/**
 * 업데이트 완료 알림 한 줄(en/ko, UTF-16 240자 이하)을 생성한다.
 * @param {{ ko?: boolean, notice?: { host?: string, fromVersion?: string, toVersion?: string } | null }} [options]
 */
export function updateNoticeLine({ ko = false, notice } = {}) {
  if (!notice || !SUPPORTED_HOSTS.includes(notice.host)) return "";
  const fromVersion = sanitizeText(notice.fromVersion, 40);
  const toVersion = sanitizeText(notice.toVersion, 40);
  if (!fromVersion || !toVersion) return "";

  const label = HOST_LABELS[notice.host];
  let line;
  if (notice.host === "codex") {
    line = ko
      ? `Pota: Codex 플러그인을 업데이트했습니다(${fromVersion} -> ${toVersion}). 세션을 다시 시작하고 필요하면 /hooks에서 hook을 다시 승인하세요.`
      : `Pota: updated the Codex plugin (${fromVersion} -> ${toVersion}). Restart the session and re-approve hooks in /hooks if needed.`;
  } else {
    line = ko
      ? `Pota: ${label} 플러그인을 업데이트했습니다(${fromVersion} -> ${toVersion}). 새 버전을 적용하려면 세션을 다시 시작하세요.`
      : `Pota: updated the ${label} plugin (${fromVersion} -> ${toVersion}). Restart the session to apply the new version.`;
  }
  return line.length <= NOTICE_MAX_CHARS ? line : line.slice(0, NOTICE_MAX_CHARS);
}

/**
 * 배타적 `wx` claim 파일로 미표시 업데이트 알림을 정확히 1회만 수령한다.
 * @param {{ host: string, env?: NodeJS.ProcessEnv, now?: Date }} options
 */
export function claimUpdateNotice({ host, env = process.env, now = new Date() } = {}) {
  if (!SUPPORTED_HOSTS.includes(host)) return null;
  const paths = pluginAutoUpdatePaths(env, host);
  if (!lstatOrNull(paths.notice)) return null;
  if (!noSymlinkComponentsSync(potaHome(env), paths.notice).ok) return null;

  const previous = readJsonWithText(paths.notice);
  if (previous.status !== "ok" || !isPlainObject(previous.value)) return null;
  const record = previous.value;
  if (record.schemaVersion !== SCHEMA_VERSION || record.host !== host) return null;
  if (!parseSemver(record.fromVersion) || !parseSemver(record.toVersion)) return null;
  if (record.shownAt !== null && record.shownAt !== undefined) return null;

  const updatedMs = Date.parse(record.updatedAt ?? "");
  if (!Number.isFinite(updatedMs) || now.getTime() - updatedMs > NOTICE_MAX_AGE_MS) return null;

  ensurePluginUpdateRoot(env);
  const hash = createHash("sha256").update(previous.text).digest("hex").slice(0, 16);
  const claimPath = join(paths.root, `${paths.claimPrefix}${hash}`);
  try {
    writeFileSync(claimPath, `${now.toISOString()}\n`, { flag: "wx" });
  } catch (error) {
    if (error?.code === "EEXIST") return null;
    throw error;
  }

  const shownAt = now.toISOString();
  writeJsonUnderRoot(env, paths.notice, { ...record, shownAt });
  pruneOldClaims(paths, claimPath, now.getTime());

  return {
    host,
    fromVersion: record.fromVersion,
    toVersion: record.toVersion,
    updatedAt: record.updatedAt,
    shownAt,
  };
}

function pruneOldClaims(paths, keepClaimPath, nowMs) {
  for (const name of readdirSync(paths.root)) {
    if (!name.startsWith(paths.claimPrefix)) continue;
    const candidate = join(paths.root, name);
    if (candidate === keepClaimPath) continue;
    try {
      const info = lstatSync(candidate);
      if (!info.isSymbolicLink() && nowMs - info.mtimeMs > CLAIM_KEEP_MS) rmSync(candidate, { force: true });
    } catch { /* 이미 정리됨 */ }
  }
}

/**
 * SessionStart에서 동기적으로 설치·opt-out·주기·backoff·lock을 확인하고, 필요 시 detached runner를 띄운다.
 * 미설치 또는 비활성 시에는 <POTA_HOME>/plugin-update/를 생성하지 않으며 예외를 밖으로 던지지 않는다.
 * @param {{ host: string, pluginRoot?: string, env?: NodeJS.ProcessEnv, now?: Date, spawn?: typeof spawnProcess }} [options]
 */
export function sessionStartPluginAutoUpdate({
  host,
  pluginRoot = resolvePluginRoot(import.meta.url),
  env = process.env,
  now = new Date(),
  spawn = spawnProcess,
} = {}) {
  try {
    if (!isPluginAutoUpdateEnabled(env)) return { started: false, notice: null, reason: "disabled" };
    const detected = detectInstalledPlugin(host, { pluginRoot, env });
    if (!detected.installed) return { started: false, notice: null, reason: detected.reason };

    const notice = claimUpdateNotice({ host, env, now });
    const paths = pluginAutoUpdatePaths(env, host);

    // plugin-update/가 이미 존재한다면 심볼릭 링크가 없는지 먼저 확인한다.
    if (lstatOrNull(paths.root) && !noSymlinkComponentsSync(potaHome(env), paths.root).ok) {
      return { started: false, notice, reason: "symlink-escape" };
    }
    if (lstatOrNull(paths.lock) && !noSymlinkComponentsSync(potaHome(env), paths.lock).ok) {
      return { started: false, notice, reason: "symlink-escape" };
    }
    if (lockHolder(paths) !== null) return { started: false, notice, reason: "locked" };

    const state = readStateSync(env, paths);
    const nowMs = now.getTime();
    const nextAttemptMs = Date.parse(state?.nextAttemptAt ?? "");
    if (Number.isFinite(nextAttemptMs) && nowMs < nextAttemptMs) {
      return { started: false, notice, reason: "backoff" };
    }
    const lastSpawnedMs = Date.parse(state?.lastSpawnedAt ?? "");
    if (Number.isFinite(lastSpawnedMs) && nowMs - lastSpawnedMs < SPAWN_THROTTLE_MS) {
      return { started: false, notice, reason: "throttled" };
    }
    const lastCheckedMs = Date.parse(state?.lastCheckedAt ?? "");
    if (Number.isFinite(lastCheckedMs) && nowMs - lastCheckedMs < CHECK_INTERVAL_MS) {
      return { started: false, notice, reason: "cooldown" };
    }

    const cwd = potaHome(env);
    mkdirSync(cwd, { recursive: true });
    const resolvedRoot = resolve(pluginRoot);
    const child = spawn(
      process.execPath,
      [join(resolvedRoot, "scripts", "pota-plugin-auto-update.mjs"), "run", "--host", host],
      { cwd, detached: true, stdio: "ignore", windowsHide: true, env },
    );
    child?.on?.("error", () => {});
    child?.unref?.();

    const nextState = {
      ...(state ?? {}),
      schemaVersion: SCHEMA_VERSION,
      host,
      currentVersion: detected.version,
      lastSpawnedAt: now.toISOString(),
      lastStatus: "checking",
    };
    writeJsonUnderRoot(env, paths.state, nextState);
    return { started: true, notice, reason: "spawned" };
  } catch {
    return { started: false, notice: null, reason: "error" };
  }
}

/**
 * lock을 획득한 상태에서 원격 버전을 확인하고 설치된 호스트 플러그인을 업데이트한다.
 * @param {{ host: string, pluginRoot?: string, env?: NodeJS.ProcessEnv, now?: Date, fetchImpl?: typeof fetch }} [options]
 */
export async function runPluginAutoUpdate({
  host,
  pluginRoot = resolvePluginRoot(import.meta.url),
  env = process.env,
  now = new Date(),
  fetchImpl = globalThis.fetch,
} = {}) {
  if (!SUPPORTED_HOSTS.includes(host)) return { status: "unsupported-host", host };
  if (!isPluginAutoUpdateEnabled(env)) return { status: "disabled", host };

  const initial = detectInstalledPlugin(host, { pluginRoot, env });
  if (!initial.installed) return { status: "not-installed", host, reason: initial.reason };

  const paths = pluginAutoUpdatePaths(env, host);
  try {
    ensurePluginUpdateRoot(env);
    const lockInfo = lstatOrNull(paths.lock);
    if (lockInfo?.isSymbolicLink()) throw new Error(`Lock path must not be a symlink: ${paths.lock}`);
    removeAgedLock(paths);

    return await createLifecycleLock({ lifecycleLockPath: paths.lock }).withLifecycleLock(
      () => runUnderLock({ host, pluginRoot, env, now, fetchImpl, paths }),
      { timeoutMs: 1, retryMs: 1 },
    );
  } catch (error) {
    if (String(error?.message).startsWith(LOCK_BUSY)) return { status: "locked", host };
    return recordFailure(env, paths, host, initial.version, now, error);
  }
}

async function runUnderLock({ host, pluginRoot, env, now, fetchImpl, paths }) {
  const installed = detectInstalledPlugin(host, { pluginRoot, env });
  const nowIso = now.toISOString();
  if (!installed.installed) {
    writeSuccessState(env, paths, host, {
      currentVersion: null,
      lastCheckedAt: nowIso,
      lastStatus: "not-installed",
    });
    return { status: "not-installed", host, reason: installed.reason };
  }

  let remote;
  try {
    remote = await fetchRemoteVersion({ env, fetchImpl });
  } catch (error) {
    if (error?.code === "POTA_REMOTE_PRERELEASE") {
      writeSuccessState(env, paths, host, {
        currentVersion: installed.version,
        lastCheckedAt: nowIso,
        lastStatus: "up-to-date",
      });
      return { status: "up-to-date", host, reason: "remote-prerelease", currentVersion: installed.version };
    }
    throw error;
  }

  if (compareSemver(remote.version, installed.version) <= 0) {
    writeSuccessState(env, paths, host, {
      currentVersion: installed.version,
      remoteVersion: remote.version,
      lastCheckedAt: nowIso,
      lastStatus: "up-to-date",
    });
    return { status: "up-to-date", host, currentVersion: installed.version, remoteVersion: remote.version };
  }

  let outcome;
  if (host === "claude") outcome = updateClaude({ installed, remote, env });
  else if (host === "codex") outcome = updateCodex({ installed, remote, env });
  else outcome = updateAntigravity({ installed, remote, env });

  if (outcome.status === "not-installed") {
    writeSuccessState(env, paths, host, {
      currentVersion: installed.version,
      remoteVersion: remote.version,
      lastCheckedAt: nowIso,
      lastStatus: "not-installed",
    });
    return { status: "not-installed", host, reason: outcome.reason };
  }

  if (outcome.status === "up-to-date") {
    writeSuccessState(env, paths, host, {
      currentVersion: outcome.currentVersion,
      remoteVersion: remote.version,
      lastCheckedAt: nowIso,
      lastStatus: "up-to-date",
    });
    return { status: "up-to-date", host, currentVersion: outcome.currentVersion, remoteVersion: remote.version };
  }

  if (outcome.status === "updated") {
    writeJsonUnderRoot(env, paths.notice, {
      schemaVersion: SCHEMA_VERSION,
      host,
      fromVersion: installed.version,
      toVersion: outcome.toVersion,
      updatedAt: nowIso,
      shownAt: null,
    });
    writeSuccessState(env, paths, host, {
      currentVersion: outcome.toVersion,
      remoteVersion: remote.version,
      lastCheckedAt: nowIso,
      lastUpdatedAt: nowIso,
      lastStatus: "updated",
    });
    return {
      status: "updated",
      host,
      fromVersion: installed.version,
      toVersion: outcome.toVersion,
      remoteVersion: remote.version,
    };
  }

  writeSuccessState(env, paths, host, {
    currentVersion: installed.version,
    remoteVersion: remote.version,
    lastCheckedAt: nowIso,
    lastStatus: "unchanged",
  });
  return { status: "unchanged", host, currentVersion: installed.version, remoteVersion: remote.version };
}

function updateClaude({ installed, env }) {
  const cli = resolveHostCli(env, "POTA_CLAUDE_CLI", "claude");
  const childEnv = nonEmpty(env.CLAUDE_HOME) && !nonEmpty(env.CLAUDE_CONFIG_DIR)
    ? { ...env, CLAUDE_CONFIG_DIR: installed.configRoot }
    : env;

  const initialScope = installed.scope;
  let projectPath = null;
  if (initialScope === "project" || initialScope === "local") {
    if (installed.projectPath === undefined || installed.projectPath === null) {
      return { status: "not-installed", reason: "missing-project-path" };
    }
    const projectCheck = validateClaudeProjectPath(installed.projectPath, installed.configRoot);
    if (!projectCheck.ok) return { status: "not-installed", reason: projectCheck.reason };
    projectPath = projectCheck.projectPath;
  }

  // project/local scope는 실제 projectPath를 cwd로 전달해야 활성 상태와 대상 프로젝트를 정확히 판별한다.
  const pluginCliCwd = projectPath ?? potaHome(env);
  const plugins = runHostJson(cli, ["plugin", "list", "--json"], {
    env,
    childEnv,
    cwd: pluginCliCwd,
    timeoutMs: CLI_LIST_TIMEOUT_MS,
  });
  const pluginList = Array.isArray(plugins) ? plugins : [];
  const match = selectClaudeCliEntry(pluginList, {
    pluginRoot: installed.pluginRoot,
    scope: initialScope,
    projectPath,
  });
  if (!match || match.enabled === false) return { status: "not-installed", reason: "absent-in-cli" };

  const scope = typeof match.scope === "string" ? match.scope : initialScope;
  if ((scope === "project" || scope === "local") && !projectPath) {
    return { status: "not-installed", reason: "missing-project-path" };
  }

  const marketplaces = runHostJson(cli, ["plugin", "marketplace", "list", "--json"], {
    env,
    childEnv,
    timeoutMs: CLI_LIST_TIMEOUT_MS,
  });
  const marketplaceList = Array.isArray(marketplaces) ? marketplaces : [];
  const marketplace = marketplaceList.find((entry) => entry?.name === "pota-harness");
  if (!marketplace || marketplace.source === "directory" || marketplace.source?.source === "directory") {
    return { status: "not-installed", reason: "local-or-absent-marketplace" };
  }

  runHostCli(cli, ["plugin", "marketplace", "update", "pota-harness"], { env, childEnv, timeoutMs: CLI_CALL_TIMEOUT_MS });
  const updateArgs = ["plugin", "update", "pota@pota-harness", ...(scope === "project" || scope === "local" ? ["-s", scope] : [])];
  runHostCli(cli, updateArgs, { env, childEnv, cwd: pluginCliCwd, timeoutMs: CLI_CALL_TIMEOUT_MS });

  const newVersion = detectClaudeUpdatedVersion({
    cli,
    env,
    childEnv,
    claudeDir: installed.configRoot,
    scope,
    projectPath,
    cliCwd: pluginCliCwd,
  });
  if (newVersion && compareSemver(newVersion, installed.version) > 0) {
    return { status: "updated", toVersion: newVersion };
  }
  return { status: "unchanged" };
}

function detectClaudeUpdatedVersion({ cli, env, childEnv, claudeDir, scope, projectPath = null, cliCwd = potaHome(env) }) {
  const candidates = [];
  const targetProject = normalizeProjectPath(projectPath);

  try {
    const afterList = runHostJson(cli, ["plugin", "list", "--json"], {
      env,
      childEnv,
      cwd: cliCwd,
      timeoutMs: CLI_LIST_TIMEOUT_MS,
    });
    if (Array.isArray(afterList)) {
      const entry = selectClaudeCliEntry(afterList, { scope, projectPath: targetProject });
      collectClaudeEntryVersionCandidates(entry, claudeDir, candidates);
    }
  } catch { /* installed_plugins.json 확인으로 폴백 */ }

  const installedJson = readJsonFile(join(claudeDir, "plugins", "installed_plugins.json"), SMALL_CONFIG_LIMIT);
  const entries = installedJson.status === "ok" ? installedJson.value?.plugins?.["pota@pota-harness"] : null;
  if (Array.isArray(entries)) {
    const entry = selectInstalledClaudeEntry(entries, { scope, projectPath: targetProject });
    collectClaudeEntryVersionCandidates(entry, claudeDir, candidates);
  }
  return maxSemver(candidates);
}

function collectClaudeEntryVersionCandidates(entry, claudeDir, candidates) {
  if (!entry || entry.enabled === false) return;
  if (parseSemver(entry.version)) candidates.push(entry.version);
  if (isSafeClaudeInstallPath(claudeDir, entry.installPath)) {
    const pkg = readJsonFile(join(entry.installPath, "package.json"));
    if (pkg.status === "ok" && parseSemver(pkg.value?.version)) candidates.push(pkg.value.version);
  }
}

function validateClaudeProjectPath(rawProjectPath, claudeDir = null) {
  if (typeof rawProjectPath !== "string") return { ok: false, reason: "invalid-project-path" };
  const trimmed = rawProjectPath.trim();
  if (trimmed.length === 0 || !isAbsolute(trimmed)) return { ok: false, reason: "invalid-project-path" };

  const resolved = resolve(trimmed);
  if (claudeDir && isInside(claudeDir, resolved) && !noSymlinkComponentsSync(claudeDir, resolved).ok) {
    return { ok: false, reason: "symlink-escape" };
  }
  const info = lstatOrNull(resolved);
  if (!info) return { ok: false, reason: "invalid-project-path" };
  if (info.isSymbolicLink()) return { ok: false, reason: "symlink-escape" };
  if (!info.isDirectory()) return { ok: false, reason: "invalid-project-path" };

  const real = tryRealpath(resolved);
  if (!real) return { ok: false, reason: "invalid-project-path" };
  const realInfo = lstatOrNull(real);
  if (!realInfo || !realInfo.isDirectory()) return { ok: false, reason: "invalid-project-path" };
  return { ok: true, projectPath: real };
}

function normalizeProjectPath(value) {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (trimmed.length === 0) return null;
  return tryRealpath(trimmed) ?? resolve(trimmed);
}

function isSafeClaudeInstallPath(claudeDir, installPath) {
  if (typeof installPath !== "string" || installPath.length === 0) return false;
  if (isInside(claudeDir, installPath) && !noSymlinkComponentsSync(claudeDir, installPath).ok) return false;
  return true;
}

function pickBestClaudeCliEntry(list, { scope = null, pluginRoot = null } = {}) {
  if (list.length === 0) return null;
  const matchesScope = (entry) => (scope ? entry?.scope === scope : true);
  const matchesInstallPath = (entry) =>
    Boolean(pluginRoot) && typeof entry?.installPath === "string" && tryRealpath(entry.installPath) === pluginRoot;
  const isEnabled = (entry) => entry?.enabled !== false;
  const predicates = [
    (entry) => isEnabled(entry) && matchesScope(entry) && matchesInstallPath(entry),
    (entry) => isEnabled(entry) && matchesScope(entry),
    (entry) => isEnabled(entry) && matchesInstallPath(entry),
    (entry) => isEnabled(entry),
    (entry) => matchesScope(entry) && matchesInstallPath(entry),
    (entry) => matchesScope(entry),
  ];
  for (const predicate of predicates) {
    const hit = list.find(predicate);
    if (hit) return hit;
  }
  return list[0];
}

function selectClaudeCliEntry(pluginList, { pluginRoot = null, scope = null, projectPath = null } = {}) {
  const entries = pluginList.filter((entry) => entry?.id === "pota@pota-harness");
  if (entries.length === 0) return null;

  const targetProject = normalizeProjectPath(projectPath);
  const compatibleScope = (entry) => !(scope && typeof entry?.scope === "string" && entry.scope !== scope);

  if (targetProject) {
    const exact = entries.filter(
      (entry) => normalizeProjectPath(entry?.projectPath) === targetProject && compatibleScope(entry),
    );
    if (exact.length > 0) return pickBestClaudeCliEntry(exact, { scope, pluginRoot });

    const withoutProject = entries.filter(
      (entry) => (entry?.projectPath === undefined || entry?.projectPath === null) && compatibleScope(entry),
    );
    return pickBestClaudeCliEntry(withoutProject, { scope, pluginRoot });
  }

  const userEntries = entries.filter((entry) => {
    if (entry?.projectPath !== undefined && entry?.projectPath !== null) return false;
    if (!compatibleScope(entry)) return false;
    if (!scope && (entry?.scope === "project" || entry?.scope === "local")) return false;
    return true;
  });
  return pickBestClaudeCliEntry(userEntries, { scope, pluginRoot });
}

function selectInstalledClaudeEntry(entries, { scope = null, projectPath = null } = {}) {
  const targetProject = normalizeProjectPath(projectPath);
  if (targetProject) {
    const exact = entries.filter((item) => normalizeProjectPath(item?.projectPath) === targetProject);
    return exact.find((item) => item?.enabled !== false && (!scope || item?.scope === scope))
      ?? exact.find((item) => item?.enabled !== false)
      ?? null;
  }
  if (scope === "project" || scope === "local") return null;
  if (scope) {
    return entries.find((item) => item?.scope === scope && item?.enabled !== false) ?? null;
  }
  return entries.find((item) => (item?.projectPath === undefined || item?.projectPath === null) && item?.enabled !== false)
    ?? null;
}

function updateCodex({ installed, remote, env }) {
  const cacheParent = join(installed.configRoot, "plugins", "cache", "pota-harness", "pota");
  const currentMax = maxCodexCacheVersion(cacheParent, installed.version);
  if (compareSemver(currentMax, remote.version) >= 0) {
    return { status: "up-to-date", currentVersion: currentMax };
  }

  const cli = resolveHostCli(env, "POTA_CODEX_CLI", "codex");
  runHostCli(cli, ["plugin", "marketplace", "upgrade", "pota-harness"], { env, childEnv: env, timeoutMs: CLI_CALL_TIMEOUT_MS });

  // 열린 구세션보다 높은 캐시 버전이 이미 있었다면 upgrade가 그보다 올라갔을 때만 알림을 낸다.
  const afterMax = maxCodexCacheVersion(cacheParent, currentMax);
  if (compareSemver(afterMax, currentMax) > 0) {
    return { status: "updated", toVersion: afterMax };
  }
  return { status: "unchanged" };
}

function maxCodexCacheVersion(cacheParent, floorVersion) {
  let max = floorVersion;
  let entries = [];
  try {
    entries = readdirSync(cacheParent, { withFileTypes: true });
  } catch {
    return max;
  }
  for (const entry of entries) {
    if (entry.isSymbolicLink() || !entry.isDirectory()) continue;
    if (!parseSemver(entry.name)) continue;
    const entryInfo = lstatOrNull(join(cacheParent, entry.name));
    if (!entryInfo || entryInfo.isSymbolicLink() || !entryInfo.isDirectory()) continue;
    if (compareSemver(entry.name, max) > 0) max = entry.name;
  }
  return max;
}

function updateAntigravity({ installed, env }) {
  const cli = resolveHostCli(env, "POTA_AGY_CLI", "agy");
  const rawList = runHostJson(cli, ["plugin", "list", "--json"], { env, childEnv: env, timeoutMs: CLI_LIST_TIMEOUT_MS });
  const list = Array.isArray(rawList) ? rawList : Array.isArray(rawList?.plugins) ? rawList.plugins : [];
  const entry = list.find((item) => item?.name === "pota");
  if (!entry || entry.enabled === false) return { status: "not-installed", reason: "absent-in-cli" };

  runHostCli(cli, ["plugin", "install", "https://github.com/comento/pota-harness"], {
    env,
    childEnv: env,
    timeoutMs: CLI_CALL_TIMEOUT_MS,
  });

  const pkgPath = join(installed.configRoot, "plugins", "pota", "package.json");
  if (!noSymlinkComponentsSync(installed.configRoot, pkgPath).ok) return { status: "unchanged" };
  const pkg = readJsonFile(pkgPath);
  const nextVersion = pkg.status === "ok" && typeof pkg.value?.version === "string" && parseSemver(pkg.value.version)
    ? pkg.value.version
    : null;
  if (nextVersion && compareSemver(nextVersion, installed.version) > 0) {
    return { status: "updated", toVersion: nextVersion };
  }
  return { status: "unchanged" };
}

function resolveHostCli(env, varName, defaultCommand) {
  const cli = nonEmpty(env?.[varName]) ?? defaultCommand;
  if (cli === "none") throw new Error(`${defaultCommand} CLI disabled (${varName}=none)`);
  return cli;
}

function runHostCli(cli, args, { env, childEnv, cwd, timeoutMs }) {
  const runCwd = cwd ?? potaHome(env);
  if (cwd === undefined) mkdirSync(runCwd, { recursive: true });
  const options = {
    cwd: runCwd,
    env: childEnv,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: true,
    timeout: timeoutMs,
  };
  const result = /\.m?js$/i.test(cli)
    ? spawnSync(process.execPath, [cli, ...args], { ...options, shell: false })
    : spawnSync(cli, args, { ...options, shell: process.platform === "win32" });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    const detail = (result.stderr || result.stdout || `exit ${result.status}`).trim().split("\n").at(-1);
    throw new Error(`${basename(cli)} ${args.join(" ")} failed: ${detail}`);
  }
  return result.stdout ?? "";
}

function runHostJson(cli, args, options) {
  const stdout = runHostCli(cli, args, options).trim();
  if (!stdout) throw new Error(`Empty JSON output from ${basename(cli)} ${args.join(" ")}`);
  try {
    return JSON.parse(stdout);
  } catch {
    const lastLine = stdout.split("\n").filter(Boolean).at(-1);
    return JSON.parse(lastLine);
  }
}

function writeSuccessState(env, paths, host, fields) {
  const previous = readStateSync(env, paths) ?? {};
  writeJsonUnderRoot(env, paths.state, {
    ...previous,
    schemaVersion: SCHEMA_VERSION,
    host,
    ...fields,
    consecutiveFailures: 0,
    nextAttemptAt: null,
    lastError: null,
  });
}

function recordFailure(env, paths, host, currentVersion, now, error) {
  const message = sanitizeText(String(error?.message ?? error), 300);
  try {
    ensurePluginUpdateRoot(env);
    const previous = readStateSync(env, paths) ?? {};
    const failures = (Number(previous.consecutiveFailures) || 0) + 1;
    const delay = Math.min(BACKOFF_BASE_MS * 2 ** (failures - 1), BACKOFF_MAX_MS);
    writeJsonUnderRoot(env, paths.state, {
      ...previous,
      schemaVersion: SCHEMA_VERSION,
      host,
      currentVersion: currentVersion ?? previous.currentVersion ?? null,
      lastCheckedAt: now.toISOString(),
      lastStatus: "failed",
      consecutiveFailures: failures,
      nextAttemptAt: new Date(now.getTime() + delay).toISOString(),
      lastError: message,
    });
  } catch { /* 결과는 실패 상태를 그대로 반환한다 */ }
  return { status: "failed", host, error: message };
}

function ensurePluginUpdateRoot(env) {
  const home = potaHome(env);
  const root = join(home, "plugin-update");
  mkdirSync(home, { recursive: true });
  const homeInfo = lstatSync(home);
  if (homeInfo.isSymbolicLink() || !homeInfo.isDirectory()) {
    throw new Error(`POTA_HOME must be a real directory: ${home}`);
  }
  mkdirSync(root, { recursive: true });
  const rootInfo = lstatSync(root);
  if (rootInfo.isSymbolicLink() || !rootInfo.isDirectory()) {
    throw new Error(`plugin-update directory must not be a symlink: ${root}`);
  }
  return root;
}

function writeJsonUnderRoot(env, targetPath, value) {
  ensurePluginUpdateRoot(env);
  const check = noSymlinkComponentsSync(potaHome(env), targetPath, { allowMissing: true });
  if (!check.ok) throw new Error(`Refusing symlinked path under plugin-update: ${targetPath}`);
  const temporary = `${targetPath}.${process.pid}.${randomUUID()}.tmp`;
  try {
    writeFileSync(temporary, `${JSON.stringify(value, null, 2)}\n`, { flag: "wx" });
    renameSync(temporary, targetPath);
  } finally {
    rmSync(temporary, { force: true });
  }
}

function readStateSync(env, paths) {
  if (!lstatOrNull(paths.state)) return null;
  if (!noSymlinkComponentsSync(potaHome(env), paths.state).ok) return null;
  const read = readJsonFile(paths.state, SMALL_CONFIG_LIMIT);
  return read.status === "ok" && read.value?.schemaVersion === SCHEMA_VERSION ? read.value : null;
}

function readJsonWithText(path) {
  const info = lstatOrNull(path);
  if (!info || !info.isFile() || info.size > SMALL_CONFIG_LIMIT) return { status: "invalid" };
  try {
    const text = readFileSync(path, "utf8");
    return { status: "ok", text, value: JSON.parse(text) };
  } catch {
    return { status: "invalid" };
  }
}

function removeAgedLock(paths) {
  const info = lstatOrNull(paths.lock);
  if (!info || info.isSymbolicLink()) return;
  if (Date.now() - info.mtimeMs > LOCK_MAX_AGE_MS) rmSync(paths.lock, { force: true });
}

function lockHolder(paths) {
  const info = lstatOrNull(paths.lock);
  if (!info) return null;
  if (info.isSymbolicLink()) return "symlink";
  if (Date.now() - info.mtimeMs > LOCK_MAX_AGE_MS) return null;
  const read = readJsonFile(paths.lock);
  const pid = read.status === "ok" ? read.value?.pid : null;
  if (!Number.isInteger(pid) || pid <= 0) return null;
  if (read.value?.hostname && read.value.hostname !== hostname()) return pid;
  try {
    process.kill(pid, 0);
    return pid;
  } catch (error) {
    return error?.code === "EPERM" ? pid : null;
  }
}

// ---- TOML 및 경로·문자열 유틸리티 ----

function splitTomlSections(config) {
  const result = [];
  let current = { header: null, text: "", line: -1 };
  let multiline = null;
  config.split(/(?<=\n)/).forEach((line, index) => {
    const content = line.replace(/\r?\n$/, "");
    const match = multiline ? null : content.match(TOML_HEADER);
    if (match) {
      if (current.text.length > 0) result.push(current);
      current = { header: (match[1] ?? match[2]).trim(), text: line, line: index };
      return;
    }
    current.text += line;
    multiline = openMultiline(content, multiline);
  });
  if (current.text.length > 0) result.push(current);
  return result;
}

function parseTomlHeaderSegments(header) {
  if (typeof header !== "string" || header.length === 0) return null;
  const segments = [];
  const matcher = new RegExp(String.raw`\s*(${TOML_KEY})\s*(?:\.|$)`, "gy");
  let index = 0;
  while (index < header.length) {
    matcher.lastIndex = index;
    const match = matcher.exec(header);
    if (!match) return null;
    const token = match[1];
    if (token.startsWith('"')) {
      try { segments.push(JSON.parse(token)); } catch { return null; }
    } else if (token.startsWith("'")) {
      segments.push(token.slice(1, -1));
    } else {
      segments.push(token);
    }
    index = matcher.lastIndex;
  }
  return segments;
}

function tomlStringValue(sectionText, key) {
  let multiline = null;
  const lines = sectionText.split("\n").slice(1);
  for (const rawLine of lines) {
    const line = rawLine.replace(/\r$/, "");
    if (!multiline) {
      const match = line.match(new RegExp(`^\\s*${key}\\s*=\\s*("(?:[^"\\\\]|\\\\.)*"|'[^']*')\\s*(?:#.*)?$`));
      if (match) {
        if (match[1].startsWith("'")) return match[1].slice(1, -1);
        try { return JSON.parse(match[1]); } catch { return null; }
      }
    }
    multiline = openMultiline(line, multiline);
  }
  return null;
}

function tomlBoolValue(sectionText, key) {
  let multiline = null;
  const lines = sectionText.split("\n").slice(1);
  for (const rawLine of lines) {
    const line = rawLine.replace(/\r$/, "");
    if (!multiline) {
      const match = line.match(new RegExp(`^\\s*${key}\\s*=\\s*(true|false)\\s*(?:#.*)?$`));
      if (match) return match[1] === "true";
    }
    multiline = openMultiline(line, multiline);
  }
  return null;
}

function openMultiline(line, open) {
  let state = open;
  let index = 0;
  while (index < line.length) {
    if (state) {
      if (state === '"""' && line[index] === "\\") index += 2;
      else if (line.startsWith(state, index)) {
        index += 3;
        while (line[index] === state[0]) index += 1;
        state = null;
      } else index += 1;
      continue;
    }
    const char = line[index];
    if (char === "#") break;
    if (line.startsWith('"""', index) || line.startsWith("'''", index)) {
      state = line.slice(index, index + 3);
      index += 3;
    } else if (char === '"') {
      index += 1;
      while (index < line.length && line[index] !== '"') index += line[index] === "\\" ? 2 : 1;
      index += 1;
    } else if (char === "'") {
      const end = line.indexOf("'", index + 1);
      index = end === -1 ? line.length : end + 1;
    } else index += 1;
  }
  return state;
}

function noSymlinkComponentsSync(root, target, { allowMissing = false } = {}) {
  const base = resolve(root);
  const resolvedTarget = resolve(target);
  const rel = relative(base, resolvedTarget);
  if (rel === ".." || rel.startsWith(`..${sep}`) || isAbsolute(rel)) return { ok: false, reason: "outside-root" };

  const rootInfo = lstatOrNull(base);
  if (!rootInfo) return allowMissing ? { ok: true } : { ok: false, reason: "missing" };
  if (rootInfo.isSymbolicLink()) return { ok: false, reason: "symlink-escape" };

  let current = base;
  for (const part of rel === "" ? [] : rel.split(sep).filter(Boolean)) {
    current = join(current, part);
    const info = lstatOrNull(current);
    if (!info) return allowMissing ? { ok: true } : { ok: false, reason: "missing" };
    if (info.isSymbolicLink()) return { ok: false, reason: "symlink-escape" };
  }
  return { ok: true };
}

function isDirectChildDir(realParent, realChild) {
  const rel = relative(realParent, realChild);
  return rel !== "" && rel !== "." && rel !== ".." && !rel.startsWith(`..${sep}`) && !rel.includes("/") && !rel.includes("\\") && !rel.includes(sep);
}

function isInside(root, candidate) {
  const base = resolve(root);
  const target = resolve(candidate);
  return target === base || target.startsWith(`${base}${sep}`);
}

function lstatOrNull(path) {
  try { return lstatSync(path); } catch { return null; }
}

function tryRealpath(path) {
  try { return realpathNative(path); } catch { return null; }
}

function maxSemver(candidates) {
  let best = null;
  for (const item of candidates) {
    if (typeof item !== "string" || !parseSemver(item)) continue;
    if (!best || compareSemver(item, best) > 0) best = item;
  }
  return best;
}

function sanitizeText(value, limit) {
  if (typeof value !== "string") return "";
  return value.replace(UNSAFE_TEXT, " ").trim().slice(0, limit);
}

function nonEmpty(value) {
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : null;
}

function userHome(env) {
  return nonEmpty(env?.HOME) ?? nonEmpty(env?.USERPROFILE) ?? homedir();
}

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function parseCliArgs(args) {
  const usageError = (message) => {
    const error = new Error(`${message}\n${USAGE}`);
    error.usage = true;
    return error;
  };
  const [command, ...rest] = args;
  if (command === "--help" || command === "help") return { command: "help" };
  if (command !== "run") throw usageError(`Unknown command: ${command ?? "missing"}`);

  let host = null;
  for (let i = 0; i < rest.length; i += 1) {
    const arg = rest[i];
    if ((arg === "--host" || arg.startsWith("--host=")) && host === null) {
      host = arg === "--host" ? rest[(i += 1)] : arg.slice("--host=".length);
      if (!SUPPORTED_HOSTS.includes(host)) throw usageError(`Invalid --host value: ${host ?? "missing"}`);
    } else {
      throw usageError(`Unexpected argument: ${arg}`);
    }
  }
  if (!host) throw usageError("run requires --host <claude|codex|antigravity>");
  return { command: "run", host };
}

function isCliEntry() {
  if (!process.argv[1]) return false;
  try {
    return realpathNative(fileURLToPath(import.meta.url)) === realpathNative(process.argv[1]);
  } catch {
    return import.meta.url === pathToFileURL(process.argv[1]).href;
  }
}
