import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { assignTask, handleGoalCli, readGoalState, recordReceipt, startGoal } from "../scripts/pota-goal.mjs";
import {
  GATE_DAYS, MODEL_FALLBACK_FILE, clearModelFallback, fallbackCeilingFor, isModelUnavailableError, readModelFallback, recordModelFallback,
} from "../scripts/pota-model-fallback.mjs";
import { resolveModelCeiling } from "../scripts/pota-model-ceiling.mjs";
import { modelCeilingLine } from "../scripts/pota-state-context.mjs";
import { runStateResult } from "../scripts/pota-state.mjs";

const NOW = new Date("2026-12-02T08:00:00.000Z");
const HOUR = 3_600_000;
const at = (hours) => new Date(NOW.getTime() + hours * HOUR);

test("usage-limit and access errors count; overload, timeouts, and ordinary failures do not", () => {
  for (const text of [
    "API Error: usage limit reached for this model",
    "You've hit your weekly limit for Fable · resets Thu 4:00 PM",
    "rate_limit_error: account_limit",
    "429 rate limit exceeded",
    "The model fable is not available on your plan",
    "Your organization does not have access to claude-fable-5-2",
    "spend limit reached · resets Aug 8",
    "credit balance too low",
    "Fable 사용 한도에 도달했습니다",
  ]) assert.ok(isModelUnavailableError(text), text);
  for (const text of [
    "529 overloaded_error: Overloaded",
    "Request timed out",
    "Agent failed: tests did not pass",
    "",
    null,
    undefined,
  ]) assert.equal(isModelUnavailableError(text), false, String(text));
});

test("the fallback ceiling is one tier below the rejected model and stops at balanced", () => {
  assert.equal(fallbackCeilingFor("fable"), "stronger");
  assert.equal(fallbackCeilingFor("claude-fable-5-2"), "stronger");
  assert.equal(fallbackCeilingFor("opus"), "balanced");
  assert.equal(fallbackCeilingFor("gpt-6-astra", "codex"), "stronger");
  assert.equal(fallbackCeilingFor("sonnet"), null);
  assert.equal(fallbackCeilingFor("haiku"), null);
  assert.equal(fallbackCeilingFor("some-model"), null);
});

test("a record counts for dispatch until it expires and for the gates for a week; a lower record is kept", async () => {
  await withHome(async (home) => {
    assert.equal(readModelFallback({ home, now: NOW }), null);
    assert.deepEqual(recordModelFallback({ model: "fable", reason: "usage limit", home, now: NOW }), {
      status: "recorded", ceiling: "stronger", until: at(5).toISOString(),
    });
    assert.equal(readModelFallback({ home, now: at(4.9) }).ceiling, "stronger");
    assert.equal(readModelFallback({ home, now: at(5) }), null, "dispatch purpose expires");
    assert.equal(readModelFallback({ home, now: at(5), purpose: "gate" }).ceiling, "stronger");
    assert.equal(readModelFallback({ home, now: at(GATE_DAYS * 24), purpose: "gate" }), null);

    // opus rejected too: the lower ceiling replaces it; a later fable rejection keeps the lower one.
    assert.equal(recordModelFallback({ model: "opus", home, now: at(1) }).status, "recorded");
    assert.deepEqual(recordModelFallback({ model: "fable", home, now: at(2) }), { status: "kept", ceiling: "balanced", until: at(6).toISOString() });
    assert.equal(recordModelFallback({ model: "sonnet", home, now: at(2) }).status, "unsupported");

    // --hours is bounded to a week.
    recordModelFallback({ model: "opus", hours: 10_000, home, now: at(30) });
    assert.equal(readModelFallback({ home, now: at(30) }).until, at(30 + 168).toISOString());

    clearModelFallback({ home });
    assert.equal(readModelFallback({ home, now: at(30) }), null);
    clearModelFallback({ home });
  });
});

test("resolveModelCeiling takes the lower of the user's setting and the record, and leaves the user's file alone", async () => {
  await withHome(async (home) => {
    assert.deepEqual(resolveModelCeiling({ env: {}, home, now: NOW }), { ceiling: null, source: null, invalid: null });
    recordModelFallback({ model: "fable", reason: "weekly limit", home, now: NOW });
    const fromRecord = resolveModelCeiling({ env: {}, home, now: NOW });
    assert.equal(fromRecord.ceiling, "stronger");
    assert.equal(fromRecord.source, "fallback");
    assert.equal(fromRecord.fallback.unavailableModel, "fable");
    assert.deepEqual(resolveModelCeiling({ env: { POTA_MODEL_CEILING: "balanced" }, home, now: NOW }), { ceiling: "balanced", source: "env", invalid: null });
    assert.equal(resolveModelCeiling({ env: { POTA_MODEL_CEILING: "strongest" }, home, now: NOW }).ceiling, "stronger", "no user ceiling: the record applies");
    assert.equal(resolveModelCeiling({ env: {}, home, now: at(6) }).ceiling, null, "dispatch expired");
    assert.equal(resolveModelCeiling({ env: {}, home, now: at(6), purpose: "gate" }).ceiling, "stronger");
    await assert.rejects(stat(join(home, "config.json")), { code: "ENOENT" });
  });
});

test("PostToolUseFailure of a rejected fable dispatch records the fallback and names the model to dispatch", async () => {
  await withHome(async (home) => {
    const env = { POTA_HOME: home };
    const failure = (payload) => runStateResult("post-tool-use-failure", { root: home, locale: "en-US", payload, mainModel: { env, now: NOW } });
    const rejected = await failure({ tool_name: "Agent", tool_input: { model: "fable", prompt: "design" }, error: "API Error: usage limit reached for Fable" });
    const context = rejected.hookOutput.hookSpecificOutput;
    assert.equal(context.hookEventName, "PostToolUseFailure");
    assert.match(context.additionalContext, /^Pota: the "fable" dispatch was rejected for a usage limit or access\. Pota lowered the delegation ceiling to stronger \(opus\) until 2026-12-02 13:00 UTC\. Do not retry that model: dispatch this work again as a new dispatch with model "opus"/);
    assert.equal(JSON.parse(await readFile(join(home, MODEL_FALLBACK_FILE), "utf8")).unavailableModel, "fable");

    const ko = await runStateResult("post-tool-use-failure", {
      root: home, locale: "ko-KR", mainModel: { env, now: NOW },
      payload: { tool_name: "Agent", tool_input: { model: "opus" }, error: "weekly limit reached" },
    });
    assert.match(ko.hookOutput.hookSpecificOutput.additionalContext, /위임 상한을 balanced\(sonnet\)로 낮췄습니다/);
  });
  await withHome(async (home) => {
    const env = { POTA_HOME: home };
    for (const payload of [
      { tool_name: "Agent", tool_input: { model: "fable" }, error: "529 overloaded_error" },
      { tool_name: "Agent", tool_input: {}, error: "usage limit reached" },
      { tool_name: "Agent", tool_input: { model: "fable" }, error: "usage limit reached", is_interrupt: true },
      { tool_name: "Agent", tool_input: { model: "sonnet" }, error: "usage limit reached" },
      null,
    ]) {
      const result = await runStateResult("post-tool-use-failure", { root: home, locale: "en-US", payload, mainModel: { env, now: NOW } });
      assert.deepEqual(result.hookOutput, {}, JSON.stringify(payload));
    }
    await assert.rejects(stat(join(home, MODEL_FALLBACK_FILE)), { code: "ENOENT" });
  });
});

test("the hook entry point handles PostToolUseFailure and prints the context", async () => {
  await withHome(async (home) => {
    const run = spawnSync(process.execPath, [resolve("scripts/pota-state.mjs"), "post-tool-use-failure", "claude"], {
      input: JSON.stringify({ session_id: "s1", cwd: home, tool_name: "Agent", tool_input: { model: "fable" }, error: "usage limit reached" }),
      env: { ...process.env, POTA_HOME: home, LANG: "en_US.UTF-8", LC_ALL: "" },
      encoding: "utf8",
    });
    assert.equal(run.status, 0, run.stderr);
    assert.match(JSON.parse(run.stdout).hookSpecificOutput.additionalContext, /model "opus"/);
  });
});

test("the SessionStart ceiling line says the ceiling is temporary and when it lifts", async () => {
  await withHome(async (home) => {
    recordModelFallback({ model: "fable", home, now: NOW });
    const setting = resolveModelCeiling({ env: {}, home, now: NOW });
    for (const ko of [false, true]) {
      const line = modelCeilingLine({ ko, ceiling: setting.ceiling, fallback: setting.fallback });
      assert.match(line, /^Pota model ceiling: stronger \(Claude Code opus/);
      assert.match(line, ko ? /임시 상한: "fable" 위임이 .*2026-12-02 13:00 UTC까지/ : /Temporary: a "fable" dispatch was rejected .*until 2026-12-02 13:00 UTC\./);
      assert.ok(line.length <= 520, `${line.length}`);
      assert.doesNotMatch(line, /\n/);
    }
    const started = await runStateResult("session-start", { root: home, locale: "en-US", payload: { session_id: "s1" }, modelCeiling: setting });
    assert.match(started.hookOutput.hookSpecificOutput.additionalContext, /Pota model ceiling: stronger .*Temporary: a "fable" dispatch/);
  });
});

test("the gates accept the lowered model while the record is in its gate window, without a waiver", async () => {
  const io = (env) => ({ stdout: () => {}, stderr: () => {}, env });
  const prepare = async (root) => {
    await startGoal({
      root, goal: "Heavy design after a rejected gpt-6-astra dispatch", planId: "docs/plan/fallback.md", evidencePolicy: "declared",
      tasks: [{ id: "design", title: "Heavy design", route: "heavy", kind: "design" }, { id: "light", title: "Light task" }],
    });
    await assignTask({ root, taskId: "design", kind: "design", model: "gpt-6-sol", modelHost: "codex" });
    for (const kind of ["moduleAcceptance", "surfaceIntegration"]) await recordReceipt({ root, taskId: "design", kind, command: `verify ${kind}`, exitCode: 0 });
  };
  const complete = (root) => handleGoalCli(["goal", "task", "design", "--status", "completed", "--root", root], io({}));
  await withRoot(async (root, home) => {
    await prepare(root);
    await assert.rejects(complete(root), /expected gpt-6-astra for host codex/, "no record keeps the strict gate");
    // Recorded 10 hours ago: past the dispatch window, inside the gate window.
    recordModelFallback({ model: "gpt-6-astra", home, now: new Date(Date.now() - 10 * HOUR) });
    await complete(root);
    assert.equal((await readGoalState({ root })).tasks.find((item) => item.id === "design").status, "completed");
  });
  await withRoot(async (root, home) => {
    await prepare(root);
    recordModelFallback({ model: "gpt-6-astra", home, now: new Date(Date.now() - (GATE_DAYS * 24 + 1) * HOUR) });
    await assert.rejects(complete(root), /expected gpt-6-astra for host codex/, "an old record no longer counts");
  });
});

test("pota model records, shows, and clears the fallback", async () => {
  await withHome(async (home) => {
    const pota = (...args) => spawnSync(process.execPath, [resolve("scripts/pota.mjs"), "model", ...args], { env: { ...process.env, POTA_HOME: home }, encoding: "utf8" });
    assert.equal(pota("status").stdout.trim(), "model fallback: none");
    const recorded = pota("unavailable", "fable", "--hours", "3", "--reason", "weekly limit");
    assert.equal(recorded.status, 0, recorded.stderr);
    assert.match(recorded.stdout, /^model fallback: ceiling stronger until \d{4}-\d{2}-\d{2}T/);
    assert.match(pota("status").stdout, /ceiling stronger until .* \(fable unavailable\)/);
    assert.equal(pota("unavailable", "sonnet").status, 1);
    assert.equal(pota("unavailable", "fable", "--hours", "0").status, 2);
    assert.equal(pota("unavailable").status, 2);
    assert.equal(pota("bogus").status, 2);
    assert.equal(pota("clear").stdout.trim(), "model fallback: cleared");
    assert.equal(pota("status").stdout.trim(), "model fallback: none");
  });
});

test("both delegation.md files tell the agent how the fallback works", async () => {
  for (const path of ["skills/pota-plan/delegation.md", "skills/pota-work/delegation.md"]) {
    const text = await readFile(path, "utf8");
    for (const token of ["### Automatic Fallback", "PostToolUseFailure", "pota model unavailable <model>", "pota model clear"]) {
      assert.ok(text.includes(token), `${path}: ${token}`);
    }
  }
});

async function withHome(work) {
  const base = await mkdtemp(join(tmpdir(), "pota-model-fallback-"));
  try {
    await work(join(base, "home"));
  } finally {
    await rm(base, { recursive: true, force: true });
  }
}

async function withRoot(work) {
  const root = await mkdtemp(join(tmpdir(), "pota-model-fallback-root-"));
  const home = `${root}-home`;
  const previous = process.env.POTA_HOME;
  process.env.POTA_HOME = home;
  try {
    await work(root, home);
  } finally {
    if (previous === undefined) delete process.env.POTA_HOME;
    else process.env.POTA_HOME = previous;
    await rm(root, { recursive: true, force: true });
    await rm(home, { recursive: true, force: true });
  }
}
