import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { assignTask, readGoalState, startGoal } from "../scripts/pota-goal.mjs";
import { readStopGuard } from "../scripts/pota-goal-state.mjs";
import { runStateResult } from "../scripts/pota-state.mjs";

async function withGoal(run) {
  const root = await mkdtemp(join(tmpdir(), "pota-stop-background-"));
  const stateHome = `${root}-home`;
  const previous = process.env.POTA_HOME;
  process.env.POTA_HOME = stateHome;
  try {
    await startGoal({ root, goal: "G", planId: "docs/plan/b.md", evidencePolicy: "declared", ownerSessionId: "S1", tasks: [{ id: "t", title: "T" }, { id: "u", title: "U" }] });
    await run(root);
  } finally {
    if (previous === undefined) delete process.env.POTA_HOME;
    else process.env.POTA_HOME = previous;
    await rm(root, { recursive: true, force: true });
    await rm(stateHome, { recursive: true, force: true });
  }
}

const stop = (root, payload, { event = "stop", locale = "en-US" } = {}) => runStateResult(event, { root, locale, payload: { session_id: "S1", ...payload } });
const task = (type, status = "running") => ({ id: `${type}-1`, type, status, description: "d" });

test("Stop lets the turn end while a background subagent, workflow, or teammate of this session is in flight", async () => {
  await withGoal(async (root) => {
    assert.equal((await stop(root, {})).hookOutput.decision, "block");
    for (const type of ["subagent", "workflow", "teammate", "Subagent"]) {
      const waiting = await stop(root, { background_tasks: [task("shell"), task(type)] });
      assert.equal(waiting.hookOutput.decision, undefined, type);
      assert.equal(waiting.hookOutput.continue, true, type);
      assert.equal(waiting.hookOutput.systemMessage, 'Pota stop gate: waiting on 1 background agent task; goal "G" is still active and resumes when it reports back.', type);
      assert.equal(waiting.message, waiting.hookOutput.systemMessage);
    }
    const two = await stop(root, { background_tasks: [task("subagent"), task("subagent", "pending")] });
    assert.match(two.hookOutput.systemMessage, /waiting on 2 background agent tasks;/);
    const ko = await stop(root, { background_tasks: [task("subagent")] }, { locale: "ko-KR" });
    assert.equal(ko.hookOutput.systemMessage, 'Pota 종료 게이트: 백그라운드 에이전트 작업 1개를 기다리는 중입니다. 목표 "G"는 아직 active이며 결과가 돌아오면 이어집니다.');
    assert.equal((await readGoalState({ root })).goal.status, "active");
  });
});

test("Stop still blocks when no background agent task is in flight", async () => {
  await withGoal(async (root) => {
    const payloads = [
      { background_tasks: [] },
      { background_tasks: [task("shell"), task("monitor"), task("MCP task")] },
      { background_tasks: [task("subagent", "completed"), task("subagent", "failed"), task("workflow", "killed")] },
      { background_tasks: "subagent" },
      { background_tasks: [null, "subagent", { type: 1 }] },
    ];
    for (const payload of payloads) {
      const result = await stop(root, payload);
      assert.equal(result.hookOutput.decision, "block", JSON.stringify(payload));
      assert.match(result.hookOutput.reason, /Waiting on CI or another external or background job is not a reason to stop/);
    }
  });
});

test("waiting on a background agent leaves the stop guard untouched, so the next real stop still blocks", async () => {
  await withGoal(async (root) => {
    await stop(root, { background_tasks: [task("subagent")] });
    assert.equal(await readStopGuard(root), null);
    assert.equal((await stop(root, { stop_hook_active: true })).hookOutput.decision, "block");
  });
});

test("SubagentStop ignores background tasks and never asks the worker to record evidence", async () => {
  await withGoal(async (root) => {
    await assignTask({ root, taskId: "t", agentId: "worker-1" });
    const result = await stop(root, { agent_id: "worker-1", background_tasks: [task("subagent")] }, { event: "subagent-stop" });
    assert.equal(result.hookOutput.decision, "block");
    assert.match(result.hookOutput.reason, /^Pota task t \(T\) is assigned to this subagent and is active\. Finish only this assigned task, then hand off with a final report; the orchestrator records the evidence\./);
    assert.doesNotMatch(result.hookOutput.reason, /record a successful evidence/i);
  });
});
