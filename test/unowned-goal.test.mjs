import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { readGoalState, setTaskStatus, startGoal } from "../scripts/pota-goal.mjs";
import { runStateResult } from "../scripts/pota-state.mjs";

const cliScript = resolve("scripts/pota.mjs");

async function withTempRoot(run) {
  const root = await mkdtemp(join(tmpdir(), "pota-unowned-goal-"));
  const stateHome = `${root}-home`;
  const previous = process.env.POTA_HOME;
  process.env.POTA_HOME = stateHome;
  try {
    await run(root);
  } finally {
    if (previous === undefined) delete process.env.POTA_HOME;
    else process.env.POTA_HOME = previous;
    await rm(root, { recursive: true, force: true });
    await rm(stateHome, { recursive: true, force: true });
  }
}

function cliStart(root, { session, env = {} } = {}) {
  const base = { ...process.env };
  delete base.CLAUDE_CODE_SESSION_ID;
  const result = spawnSync(process.execPath, [
    cliScript, "goal", "start", "--quiet", "--root", root, "--goal", "G", "--plan", "docs/plan/u.md",
    ...(session ? ["--session", session] : []), "--tasks", "Only task",
  ], { cwd: root, encoding: "utf8", env: { ...base, ...env } });
  assert.equal(result.status, 0, result.stderr);
}

test("goal start defaults the owner to the host session id", async () => {
  await withTempRoot(async (root) => {
    cliStart(root, { env: { CLAUDE_CODE_SESSION_ID: "abc" } });
    assert.equal((await readGoalState({ root })).goal.ownerSessionId, "abc");
  });
  await withTempRoot(async (root) => {
    cliStart(root, { session: "x", env: { CLAUDE_CODE_SESSION_ID: "abc" } });
    assert.equal((await readGoalState({ root })).goal.ownerSessionId, "x");
  });
  await withTempRoot(async (root) => {
    cliStart(root);
    assert.ok(!(await readGoalState({ root })).goal.ownerSessionId);
  });
});

const stop = (root, payload, event = "stop") => runStateResult(event, { root, locale: "en-US", payload });
const blocked = (result) => result.hookOutput.decision === "block";

async function startPlain(root, ownerSessionId) {
  await startGoal({ root, goal: "G", planId: "docs/plan/u.md", evidencePolicy: "declared", ownerSessionId, tasks: [{ id: "t", title: "T" }, { id: "u", title: "U" }] });
}

test("an ownerless goal blocks each session once per revision", async () => {
  await withTempRoot(async (root) => {
    await startPlain(root);
    const first = await stop(root, { session_id: "S1" });
    assert.ok(blocked(first));
    assert.match(first.hookOutput.reason, /goal claim --session S1/);
    assert.match(first.hookOutput.reason, /No session owns this goal/);
    const second = await stop(root, { session_id: "S1" });
    assert.equal(second.hookOutput.decision, undefined);
    assert.equal(second.hookOutput.continue, true);
    assert.ok(blocked(await stop(root, { session_id: "S2" })));
    assert.equal((await stop(root, { session_id: "S2" })).hookOutput.continue, true);
    assert.equal((await stop(root, { session_id: "S1" })).hookOutput.continue, true);

    await setTaskStatus({ root, taskId: "t", status: "active" });
    const after = await stop(root, { session_id: "S1" });
    assert.ok(blocked(after));
    assert.match(after.hookOutput.reason, /goal claim --session S1/);
  });
});

test("the session id in the claim hint is sanitized and clipped", async () => {
  await withTempRoot(async (root) => {
    await startPlain(root);
    const result = await stop(root, { session_id: `a\nb\u0007${"z".repeat(300)}` });
    assert.ok(blocked(result));
    const hint = result.hookOutput.reason.match(/goal claim --session (\S[^<]*?) </)?.[1] ?? "";
    assert.ok(!/[\u0000-\u001f]/.test(result.hookOutput.reason.replace(/\n/g, "")));
    assert.ok(result.hookOutput.reason.includes("goal claim --session "));
    assert.ok(!result.hookOutput.reason.includes("z".repeat(129)));
    assert.ok(hint.length <= 130);
  });
});

test("an owned goal still blocks its owner every time", async () => {
  await withTempRoot(async (root) => {
    await startPlain(root, "owner");
    for (let index = 0; index < 3; index += 1) {
      const result = await stop(root, { session_id: "owner" });
      assert.ok(blocked(result));
      assert.ok(!result.hookOutput.reason.includes("No session owns"));
    }
  });
});

test("a payload without session_id on an ownerless goal behaves as before", async () => {
  await withTempRoot(async (root) => {
    await startPlain(root);
    for (let index = 0; index < 3; index += 1) {
      const result = await stop(root, {});
      assert.ok(blocked(result));
      assert.ok(!result.hookOutput.reason.includes("No session owns"));
    }
  });
});

test("subagent-stop on an ownerless goal is unchanged", async () => {
  await withTempRoot(async (root) => {
    await startPlain(root);
    await setTaskStatus({ root, taskId: "t", status: "active" });
    const first = await stop(root, { session_id: "S1", agent_id: "a1" }, "subagent-stop");
    const second = await stop(root, { session_id: "S1", agent_id: "a1", stop_hook_active: true }, "subagent-stop");
    assert.ok(!(first.hookOutput.reason ?? "").includes("No session owns"));
    assert.ok(!(second.hookOutput.reason ?? second.hookOutput.systemMessage ?? "").includes("No session owns"));
  });
});

test("unowned records coexist with the turn scope progress guard", async () => {
  await withTempRoot(async (root) => {
    await startPlain(root);
    assert.ok(blocked(await stop(root, { session_id: "S1" })));
    // The turn scope was recorded at this revision, so a stop_hook_active repeat from another session is a no-progress repeat.
    const repeat = await stop(root, { session_id: "S2", stop_hook_active: true });
    assert.equal(repeat.hookOutput.continue, true);
    // S1's record was not overwritten by S2's.
    assert.equal((await stop(root, { session_id: "S1" })).hookOutput.continue, true);
  });
});
