import test from "node:test";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { message } from "../scripts/pota.mjs";
import { DOCTOR_USAGE } from "../scripts/pota-doctor.mjs";
import { MIGRATION_USAGE } from "../scripts/pota-legacy-migration.mjs";
import { goalCommandUsage } from "../scripts/pota-goal-cli.mjs";

const rootCli = resolve("scripts", "pota.mjs");
const toolcheckCli = resolve("scripts", "pota-toolcheck.mjs");
const { version } = JSON.parse(await readFile("package.json", "utf8"));
const commandList = "pota doctor|migrate|cleanup|init|memory|plan|work|review|toolcheck|goal|task|model|agy";
const usage = `Usage: ${commandList}\n`;
const toolcheckUsage = "Usage: pota toolcheck [--root PATH] [--json] [--install --yes]\n";

function run(script, args, options = {}) {
  return spawnSync(process.execPath, [script, ...args], {
    cwd: options.cwd ?? resolve("."),
    encoding: "utf8",
    env: options.env ?? { ...process.env, LC_ALL: "en_US.UTF-8" },
    timeout: 5_000,
  });
}

function assertExit(result, expected) {
  assert.equal(result.error, undefined);
  assert.equal(result.signal, null);
  assert.equal(result.status, expected.status);
  assert.equal(result.stdout, expected.stdout);
  assert.equal(result.stderr, expected.stderr);
}

test("root help and version exit successfully without dispatching work", () => {
  assertExit(run(rootCli, ["--help"]), { status: 0, stdout: usage, stderr: "" });
  assertExit(run(rootCli, ["help"]), { status: 0, stdout: usage, stderr: "" });
  assertExit(run(rootCli, ["--version"]), { status: 0, stdout: `pota ${version}\n`, stderr: "" });
  assertExit(run(rootCli, ["version"]), { status: 0, stdout: `pota ${version}\n`, stderr: "" });
});

test("root rejects unknown commands and reports parser failures without stack traces", () => {
  assertExit(run(rootCli, ["unknown"]), { status: 2, stdout: "", stderr: "Pota error: unknown command: unknown\n" });

  for (const [args, message] of [
    [["init", "--root"], "--root requires a path"],
    [["init", "--root", ".", "--root=elsewhere"], "--root may only be provided once"],
  ]) {
    const result = run(rootCli, args);
    assertExit(result, { status: 2, stdout: "", stderr: `Pota error: ${message}\n` });
    assert.doesNotMatch(result.stderr, /\n\s+at |file:\/\/|Node\.js v/);
  }
});

test("toolcheck help and version exit successfully without running checks", async () => {
  const root = await mkdtemp(join(tmpdir(), "pota-cli-help-"));
  try {
    await writeFile(join(root, "package.json"), "{}\n");
    const env = { ...process.env, PATH: "" };

    assertExit(run(toolcheckCli, ["--help", "--root", root], { env }), { status: 0, stdout: toolcheckUsage, stderr: "" });
    assertExit(run(toolcheckCli, ["--version", "--root", root], { env }), { status: 0, stdout: `pota ${version}\n`, stderr: "" });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("toolcheck rejects unknown, duplicate, and missing-value options", () => {
  for (const [args, message] of [
    [["--unknown"], "unknown option: --unknown"],
    [["unexpected"], "unknown option: unexpected"],
    [["--install", "--install"], "--install may only be provided once"],
    [["--root=one", "--root", "two"], "--root may only be provided once"],
    [["--root"], "--root requires a path"],
    [["--root="], "--root requires a path"],
  ]) {
    assertExit(run(toolcheckCli, args), { status: 2, stdout: "", stderr: `Pota toolcheck error: ${message}\n` });
  }
});

test("toolcheck emits a stable JSON usage error when JSON was requested", () => {
  const expected = `${JSON.stringify({
    schemaVersion: 1,
    error: {
      code: "CLI_USAGE",
      message: "unknown option: --unknown",
    },
  }, null, 2)}\n`;

  assertExit(run(toolcheckCli, ["--json", "--unknown"]), { status: 2, stdout: expected, stderr: "" });
});

test("toolcheck successful JSON report shape remains unchanged", async () => {
  const root = await mkdtemp(join(tmpdir(), "pota-cli-json-"));
  try {
    const result = run(toolcheckCli, ["--json", "--root", root]);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stderr, "");
    assert.deepEqual(JSON.parse(result.stdout), {
      schemaVersion: 1,
      root,
      timeoutMs: 10_000,
      detected: [],
      install: {
        requested: false,
        confirmed: false,
        refused: false,
        refusalReason: null,
      },
      results: [],
    });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("goal and task status expose the same stable no-state contract", async () => {
  const root = await mkdtemp(join(tmpdir(), "pota-cli-no-state-"));
  const stateHome = await mkdtemp(join(tmpdir(), "pota-cli-no-state-home-"));
  try {
    const env = { ...process.env, POTA_HOME: stateHome };
    assertExit(run(rootCli, ["goal", "status", "--root", root], { env }), {
      status: 0,
      stdout: "null\n",
      stderr: "",
    });
    assertExit(run(rootCli, ["task", "status", "--root", root], { env }), {
      status: 0,
      stdout: "null\n",
      stderr: "",
    });
    assertExit(run(rootCli, ["task", "status", "--quiet", "--root", root], { env }), {
      status: 0,
      stdout: "null\n",
      stderr: "",
    });
  } finally {
    await rm(root, { recursive: true, force: true });
    await rm(stateHome, { recursive: true, force: true });
  }
});

test("task status returns the active task or a requested task", async () => {
  const root = await mkdtemp(join(tmpdir(), "pota-cli-task-status-"));
  const stateHome = await mkdtemp(join(tmpdir(), "pota-cli-task-status-home-"));
  try {
    const env = { ...process.env, POTA_HOME: stateHome };
    const started = run(rootCli, [
      "goal", "start",
      "--root", root,
      "--goal", "status contract",
      "--plan", "plan-status",
      "--tasks", JSON.stringify([{ id: "first", title: "First" }, { id: "second", title: "Second" }]),
      "--criteria", "status visible",
      "--requiredEvidence", "test",
    ], { env });
    assert.equal(started.status, 0, started.stderr);

    const current = run(rootCli, ["task", "status", "--root", root], { env });
    assert.equal(current.status, 0, current.stderr);
    assert.equal(JSON.parse(current.stdout).id, "first");
    const quietCurrent = run(rootCli, ["task", "status", "--quiet", "--root", root], { env });
    assert.equal(quietCurrent.status, 0, quietCurrent.stderr);
    assert.equal(JSON.parse(quietCurrent.stdout).id, "first");

    const requested = run(rootCli, ["task", "status", "second", "--root", root], { env });
    assert.equal(requested.status, 0, requested.stderr);
    assert.equal(JSON.parse(requested.stdout).id, "second");
    const quietRequested = run(rootCli, ["task", "status", "second", "--quiet", "--root", root], { env });
    assert.equal(quietRequested.status, 0, quietRequested.stderr);
    assert.equal(JSON.parse(quietRequested.stdout).id, "second");
  } finally {
    await rm(root, { recursive: true, force: true });
    await rm(stateHome, { recursive: true, force: true });
  }
});

const initUsage = "Usage: pota init [--root PATH]\n";
const goalUsage = [
  "Usage: pota goal <start|status|ready|stats|task|gate|retry|replan|steer|claim|assign|receipt|verify|finish|pause|resume|block|cancel|complete> [options] [--root PATH]",
  "Note: --criteria (completionCriteria) is advisory and is not enforced; completion is gated only by required evidence.",
  "Request Brief: completing a triageDecision task (goal task --status completed, goal finish) needs a filled \"## Request Brief\" in a plan file; bypass with --allow-no-request-brief <reason>.",
  "Triage gate: completing a triageDecision task needs the plan's \"Selected path\" and task ids to match the goal roadmap, with a route on every remaining task; bypass with --allow-triage-gap <reason>.",
  "Steering: goal steer --kind correction --reason <text> keeps the roadmap; an addition or redirect uses goal replan. With a plan file, goal replan needs --steer <correction|addition|redirect|none> --reason <text>.",
  "Approval gate: goal gate --task <id> --on|--off [--reason <text>]; activate a gated task with goal task --status active --approve-gate.",
  "Cancel: goal cancel [--reason <text>] closes the goal and records the reason in the goal history.",
  "Retry: goal retry --task <id> returns a blocked task to pending, clears its dispatch record and receipts, and reactivates a goal that task blocking had blocked.",
  "Options of one command: pota goal <command> --help.",
  "",
].join("\n");
const commandUsage = (command) => `${goalCommandUsage(command)}\n`;

async function withIsolatedCli(operation) {
  const sandbox = await mkdtemp(join(tmpdir(), "pota-cli-contract-"));
  try {
    const root = join(sandbox, "repo");
    const home = join(sandbox, "home");
    const stateHome = join(sandbox, "pota-home");
    await Promise.all([mkdir(root), mkdir(home), mkdir(stateHome)]);
    // Every path the legacy migration reads points into the sandbox, so `pota migrate` can never reach a real install.
    const env = {
      ...process.env,
      LC_ALL: "en_US.UTF-8",
      HOME: home,
      USERPROFILE: home,
      POTA_HOME: stateHome,
      CLAUDE_HOME: join(home, ".claude"),
      CLAUDE_CONFIG_DIR: join(home, ".claude"),
      CODEX_HOME: join(home, ".codex"),
      CODEX_CONFIG_PATH: join(home, ".codex", "config.toml"),
      ANTIGRAVITY_HOME: join(home, ".gemini", "config"),
      ANTIGRAVITY_CLI_HOME: join(home, ".gemini", "antigravity-cli"),
      POTA_CLAUDE_CLI: join(sandbox, "no-claude-cli"),
      POTA_COMMENT_CHECKER: "0",
    };
    await operation({ root, home, stateHome, env });
  } finally {
    await rm(sandbox, { recursive: true, force: true });
  }
}

async function listTree(directory) {
  return (await readdir(directory, { recursive: true })).sort();
}

test("init --help and --version exit 0 and create no files", async () => {
  await withIsolatedCli(async ({ root, home, stateHome, env }) => {
    assertExit(run(rootCli, ["init", "--help", "--root", root], { env }), { status: 0, stdout: initUsage, stderr: "" });
    assertExit(run(rootCli, ["init", "--root", root, "--version"], { env }), { status: 0, stdout: `pota ${version}\n`, stderr: "" });
    assert.deepEqual(await listTree(root), []);
    assert.deepEqual(await listTree(home), []);
    assert.deepEqual(await listTree(stateHome), []);
  });
});

test("init rejects unknown options with exit 2 and creates no files", async () => {
  await withIsolatedCli(async ({ root, home, stateHome, env }) => {
    for (const [args, message] of [
      [["init", "--root", root, "--bogus"], "unknown option: --bogus"],
      [["init", "--root", root, "extra"], "unknown option: extra"],
      [["init", "--root", root, "--help", "--yes"], "unknown option: --yes"],
      [["init", "--root", root, "--help", "--version"], "--help and --version cannot be used together"],
    ]) {
      const result = run(rootCli, args, { env });
      assertExit(result, { status: 2, stdout: "", stderr: `Pota error: ${message}\n` });
    }
    assert.deepEqual(await listTree(root), []);
    assert.deepEqual(await listTree(home), []);
    assert.deepEqual(await listTree(stateHome), []);
  });
});

test("removed npm installer commands print one pointer to the host plugin commands and exit 2", async () => {
  await withIsolatedCli(async ({ root, home, stateHome, env }) => {
    for (const command of ["install", "upgrade", "uninstall", "auto-upgrade"]) {
      for (const args of [[command], [command, "--hosts", "all"], [command, "--help"]]) {
        assertExit(run(rootCli, args, { env }), {
          status: 2,
          stdout: "",
          stderr: `pota ${command} was removed in 2.0.0. Install or update Pota with your host's plugin command: https://github.com/comento/pota-harness#install\n`,
        });
      }
    }
    assert.deepEqual(await listTree(root), []);
    assert.deepEqual(await listTree(home), []);
    assert.deepEqual(await listTree(stateHome), []);
  });
});

test("doctor and migrate dispatch to their own scripts", async () => {
  await withIsolatedCli(async ({ root, home, stateHome, env }) => {
    assertExit(run(rootCli, ["doctor", "--help"], { env }), { status: 0, stdout: `${DOCTOR_USAGE}\n`, stderr: "" });
    assertExit(run(rootCli, ["migrate", "--help"], { env }), { status: 0, stdout: `${MIGRATION_USAGE}\n`, stderr: "" });
    assertExit(run(rootCli, ["migrate"], { env }), { status: 0, stdout: `${MIGRATION_USAGE}\n`, stderr: "" });
    const missingHost = run(rootCli, ["migrate", "run"], { env });
    assert.equal(missingHost.status, 2);
    assert.equal(missingHost.stdout, "");
    assert.match(missingHost.stderr, /^Pota migrate error: run requires --host <host> or --all\n/);
    assert.deepEqual(await listTree(root), []);
    assert.deepEqual(await listTree(home), []);
    assert.deepEqual(await listTree(stateHome), []);
  });
});

test("every locale's usage names the 2.0.0 command list", () => {
  for (const locale of ["en_US", "ko_KR", "ja_JP", "zh_CN", "es_ES", "fr_FR", "de_DE", "pt_BR"]) {
    const line = message("usage", locale);
    assert.ok(line.endsWith(` ${commandList}`), `${locale}: ${line}`);
    assert.doesNotMatch(line, /install|upgrade|uninstall|auto-upgrade/, locale);
  }
});

test("goal and task --help print usage with the advisory criteria notice and exit 0 without reading state", async () => {
  await withIsolatedCli(async ({ root, stateHome, env }) => {
    // A fresh Pota home stays empty: help creates no state.
    for (const [args, stdout] of [
      [["goal", "--help"], goalUsage],
      [["goal", "start", "--help", "--root", root], commandUsage("start")],
      [["goal", "start", "--goal", "--help"], commandUsage("start")],
      [["task", "--help"], commandUsage("task")],
      [["task", "complete", "first", "--help", "--root", root], commandUsage("task")],
    ]) {
      assertExit(run(rootCli, args, { env }), { status: 0, stdout, stderr: "" });
    }
    assert.deepEqual(await listTree(stateHome), []);
    assert.deepEqual(await listTree(root), []);

    // A corrupted state file would fail any read; help never touches it.
    const started = run(rootCli, ["goal", "start", "--quiet", "--root", root, "--goal", "help contract", "--plan", "plan-help", "--tasks", "Only task"], { env });
    assert.equal(started.status, 0, started.stderr);
    const statePath = (await listTree(stateHome)).find((path) => path.endsWith("state.json"));
    assert.ok(statePath, "goal start must persist a state file");
    await writeFile(join(stateHome, statePath), "{corrupt\n");
    assert.equal(run(rootCli, ["goal", "status", "--root", root], { env }).status, 1);
    const treeBefore = await listTree(stateHome);
    for (const [args, stdout] of [
      [["goal", "status", "--help", "--root", root], commandUsage("status")],
      [["goal", "complete", "--root", root, "--help"], commandUsage("complete")],
      [["task", "status", "--help", "--root", root], commandUsage("task")],
    ]) {
      assertExit(run(rootCli, args, { env }), { status: 0, stdout, stderr: "" });
    }
    assert.equal(await readFile(join(stateHome, statePath), "utf8"), "{corrupt\n");
    assert.deepEqual(await listTree(stateHome), treeBefore);
  });
});

test("goal --version prints the package version", async () => {
  await withIsolatedCli(async ({ root, stateHome, env }) => {
    assertExit(run(rootCli, ["goal", "--version"], { env }), { status: 0, stdout: `pota ${version}\n`, stderr: "" });
    assertExit(run(rootCli, ["task", "status", "--version", "--root", root], { env }), { status: 0, stdout: `pota ${version}\n`, stderr: "" });
    assertExit(run(rootCli, ["goal", "--help", "--version"], { env }), {
      status: 1,
      stdout: "",
      stderr: "Pota goal error: --help and --version cannot be used together\n",
    });
    assert.deepEqual(await listTree(stateHome), []);
  });
});

test("bare goal prints usage and exits 0", async () => {
  await withIsolatedCli(async ({ root, stateHome, env }) => {
    assertExit(run(rootCli, ["goal"], { env, cwd: root }), { status: 0, stdout: goalUsage, stderr: "" });
    assertExit(run(rootCli, ["goal", "help"], { env, cwd: root }), { status: 0, stdout: goalUsage, stderr: "" });
    assertExit(run(rootCli, ["goal", "help", "--root", root], { env }), { status: 0, stdout: goalUsage, stderr: "" });
    assert.deepEqual(await listTree(stateHome), []);
  });
});

test("--help after -- is passed through to goal verify", async () => {
  await withIsolatedCli(async ({ root, env }) => {
    const probe = join(root, "probe.mjs");
    await writeFile(probe, "process.exit(process.argv.slice(2).join(' ') === '--help' ? 0 : 7);\n");
    const started = run(rootCli, ["goal", "start", "--quiet", "--root", root, "--goal", "passthrough", "--plan", "plan-passthrough", "--tasks", "Only task"], { env });
    assert.equal(started.status, 0, started.stderr);
    const taskId = JSON.parse(run(rootCli, ["task", "status", "--root", root], { env }).stdout).id;

    const result = run(rootCli, ["goal", "verify", "--root", root, "--task", taskId, "--kind", "test", "--", process.execPath, probe, "--help"], { env });

    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stderr, "");
    assert.equal(JSON.parse(result.stdout).exitCode, 0);
  });
});

test("unknown goal subcommands exit 1 with a one-line error", async () => {
  await withIsolatedCli(async ({ root, stateHome, env }) => {
    assertExit(run(rootCli, ["goal", "bogus", "--root", root], { env }), {
      status: 1,
      stdout: "",
      stderr: "Pota goal error: unknown goal command: bogus (run pota goal --help)\n",
    });
    assertExit(run(rootCli, ["goal", "bogus", "--unknown-flag", "--root", root], { env }), {
      status: 1,
      stdout: "",
      stderr: "Pota goal error: unknown goal command: bogus (run pota goal --help)\n",
    });
    assert.deepEqual(await listTree(stateHome), []);
  });
});

test("goal --tasks rejects comma id lists and broken JSON but keeps pipe, prose and JSON forms", async () => {
  const root = await mkdtemp(join(tmpdir(), "pota-cli-tasks-"));
  const stateHome = await mkdtemp(join(tmpdir(), "pota-cli-tasks-home-"));
  try {
    const env = { ...process.env, POTA_HOME: stateHome };
    const start = (tasks, goal = "tasks parse") => run(rootCli, ["goal", "start", "--quiet", "--root", root, "--goal", goal, "--plan", "plan-tasks", "--tasks", tasks], { env });
    const status = () => run(rootCli, ["goal", "status", "--root", root], { env });
    const commaMessage = /--tasks does not split on commas.*--tasks '\[\{"id":"a","title":"A"\}\]'.*\|/;

    const comma = start("triage-plan,server-tree,client-tree,verify");
    assert.notEqual(comma.status, 0);
    assert.match(comma.stderr, commaMessage);
    assert.equal(status().stdout.trim(), "null");
    assert.deepEqual(await listTree(stateHome), []);

    const broken = start('[{"id":"a"');
    assert.notEqual(broken.status, 0);
    assert.match(broken.stderr, /--tasks JSON is not valid/);
    assert.equal(status().stdout.trim(), "null");
    assert.notEqual(start("{oops").status, 0);

    const prose = start("Fix a, b");
    assert.equal(prose.status, 0, prose.stderr);
    assert.deepEqual(JSON.parse(status().stdout).tasks.map(({ id, title }) => ({ id, title })), [{ id: "task-1", title: "Fix a, b" }]);
    assert.equal(run(rootCli, ["goal", "cancel", "--quiet", "--root", root], { env }).status, 0);

    const piped = start("Plan it|Build it");
    assert.equal(piped.status, 0, piped.stderr);
    assert.deepEqual(JSON.parse(status().stdout).tasks.map(({ title }) => title), ["Plan it", "Build it"]);
    assert.equal(run(rootCli, ["goal", "cancel", "--quiet", "--root", root], { env }).status, 0);

    const json = start(JSON.stringify([{ id: "a", title: "A" }, { id: "b", title: "B" }]));
    assert.equal(json.status, 0, json.stderr);
    const before = status().stdout;

    const replanComma = run(rootCli, ["goal", "replan", "--quiet", "--root", root, "--tasks", "x,y,z"], { env });
    assert.notEqual(replanComma.status, 0);
    assert.match(replanComma.stderr, commaMessage);
    assert.equal(status().stdout, before);
    const replanBroken = run(rootCli, ["goal", "replan", "--quiet", "--root", root, "--tasks", "[{"], { env });
    assert.notEqual(replanBroken.status, 0);
    assert.match(replanBroken.stderr, /--tasks JSON is not valid/);
    assert.equal(status().stdout, before);
  } finally {
    await rm(root, { recursive: true, force: true });
    await rm(stateHome, { recursive: true, force: true });
  }
});

test("goal gate enforces exact XOR between --on and --off and toggles approvalGate", async () => {
  await withIsolatedCli(async ({ root, env }) => {
    const started = run(rootCli, [
      "goal", "start", "--quiet", "--root", root,
      "--goal", "Gate CLI", "--plan", "plan-gate",
      "--tasks", JSON.stringify([{ id: "first", title: "First" }, { id: "second", title: "Second" }]),
    ], { env });
    assert.equal(started.status, 0, started.stderr);
    const before = run(rootCli, ["goal", "status", "--root", root], { env }).stdout;

    for (const args of [
      ["goal", "gate", "--root", root, "--task", "second"],
      ["goal", "gate", "--root", root, "--task", "second", "--on", "--off"],
      ["goal", "gate", "--root", root, "--task", "second", "--on=false"],
      ["goal", "gate", "--root", root, "--task", "second", "--on=true", "--off=false"],
    ]) {
      const invalid = run(rootCli, args, { env });
      assert.equal(invalid.status, 1, args.join(" "));
      assert.equal(invalid.stdout, "");
      assert.match(invalid.stderr, /requires exactly one of --on or --off/);
      assert.equal(run(rootCli, ["goal", "status", "--root", root], { env }).stdout, before);
    }

    const badValue = run(rootCli, ["goal", "gate", "--root", root, "--task", "second", "--on=yes"], { env });
    assert.equal(badValue.status, 1);
    assert.match(badValue.stderr, /--on must be true or false/);
    assert.equal(run(rootCli, ["goal", "status", "--root", root], { env }).stdout, before);

    const enabled = run(rootCli, ["goal", "gate", "--quiet", "--root", root, "--task", "second", "--on", "--reason", "Manual signoff"], { env });
    assert.equal(enabled.status, 0, enabled.stderr);
    assert.equal(enabled.stdout, "");

    const stats = JSON.parse(run(rootCli, ["goal", "stats", "--root", root], { env }).stdout);
    assert.equal("approvalGate" in stats.tasks[0], false);
    assert.equal(stats.tasks[1].approvalGate, true);

    const disabled = run(rootCli, ["goal", "gate", "--root", root, "--task", "second", "--off"], { env });
    assert.equal(disabled.status, 0, disabled.stderr);
    assert.equal(JSON.parse(disabled.stdout).tasks[1].approvalGate, false);
  });
});

test("goal ready lists gated ready tasks under gated instead of ready", async () => {
  await withIsolatedCli(async ({ root, env }) => {
    const started = run(rootCli, [
      "goal", "start", "--quiet", "--root", root,
      "--goal", "Ready gate CLI", "--plan", "plan-ready-gate",
      "--tasks", JSON.stringify([
        { id: "first", title: "First", dependsOn: [], writeScope: ["src/first"] },
        { id: "deploy", title: "Deploy", dependsOn: [], approvalGate: true, writeScope: ["src/deploy"] },
        { id: "other", title: "Other", dependsOn: [], writeScope: ["src/other"] },
      ]),
    ], { env });
    assert.equal(started.status, 0, started.stderr);
    const ready = run(rootCli, ["goal", "ready", "--root", root], { env });
    assert.equal(ready.status, 0, ready.stderr);
    assert.equal(ready.stdout, `${JSON.stringify({ active: ["first"], ready: ["other"], gated: ["deploy"], blocked: [] })}\n`);

    // 게이트가 없으면 출력은 2.2.x와 같은 모양을 유지한다.
    const released = run(rootCli, ["goal", "gate", "--quiet", "--root", root, "--task", "deploy", "--off"], { env });
    assert.equal(released.status, 0, released.stderr);
    assert.deepEqual(JSON.parse(run(rootCli, ["goal", "ready", "--root", root], { env }).stdout), { active: ["first"], ready: ["deploy", "other"], blocked: [] });
  });
});

test("goal task --status active enforces approvalGate fail-closed unless --approve-gate is passed", async () => {
  await withIsolatedCli(async ({ root, env }) => {
    const started = run(rootCli, [
      "goal", "start", "--quiet", "--root", root,
      "--goal", "Approve gate CLI", "--plan", "plan-approve-gate",
      "--evidence-policy", "declared",
      "--tasks", JSON.stringify([{ id: "first", title: "First" }, { id: "second", title: "Second", approvalGate: true }]),
    ], { env });
    assert.equal(started.status, 0, started.stderr);

    for (const kind of ["moduleAcceptance", "surfaceIntegration"]) {
      const receipt = run(rootCli, [
        "goal", "receipt", "--quiet", "--root", root,
        "--task", "first", "--kind", kind, "--command", `check ${kind}`, "--exit-code", "0",
      ], { env });
      assert.equal(receipt.status, 0, receipt.stderr);
    }
    const doneFirst = run(rootCli, ["goal", "task", "complete", "first", "--root", root], { env });
    assert.equal(doneFirst.status, 0, doneFirst.stderr);
    const afterFirst = JSON.parse(doneFirst.stdout);
    assert.equal(afterFirst.goal.status, "active");
    assert.equal(afterFirst.tasks[1].status, "pending");
    assert.equal(afterFirst.tasks[1].approvalGate, true);

    const badFlag = run(rootCli, ["goal", "task", "--root", root, "--task", "second", "--status", "blocked", "--reason", "wait", "--approve-gate"], { env });
    assert.equal(badFlag.status, 1);
    assert.match(badFlag.stderr, /--approve-gate can only be used when transitioning a task to active/);

    for (const args of [
      ["goal", "task", "--root", root, "--task", "second", "--status", "active"],
      ["goal", "task", "--root", root, "--task", "second", "--status", "active", "--approve-gate=false"],
    ]) {
      const rejected = run(rootCli, args, { env });
      assert.equal(rejected.status, 1, args.join(" "));
      assert.match(rejected.stderr, /Task second has a manual approval gate\. Run 'pota goal gate --task second --off' or pass --approve-gate\./);
      const current = JSON.parse(run(rootCli, ["goal", "status", "--root", root], { env }).stdout);
      assert.equal(current.tasks[1].status, "pending");
      assert.equal(current.tasks[1].approvalGate, true);
    }

    const approved = run(rootCli, ["goal", "task", "--root", root, "--task", "second", "--status", "active", "--approve-gate"], { env });
    assert.equal(approved.status, 0, approved.stderr);
    const updated = JSON.parse(approved.stdout);
    assert.equal(updated.tasks[1].status, "active");
    assert.equal(updated.tasks[1].approvalGate, false);
  });
});
