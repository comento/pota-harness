import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { assignTask, recordReceipt, setTaskApprovalGate, setTaskStatus, startGoal } from "../scripts/pota-goal.mjs";
import { runStateResult } from "../scripts/pota-state.mjs";

const SESSION = "S1";

async function withGoal(tasks, run) {
  const root = await mkdtemp(join(tmpdir(), "pota-dispatch-sync-"));
  const stateHome = `${root}-home`;
  const previous = process.env.POTA_HOME;
  process.env.POTA_HOME = stateHome;
  try {
    await startGoal({ root, goal: "G", planId: "docs/plan/sync.md", evidencePolicy: "declared", ownerSessionId: SESSION, tasks });
    await run(root);
  } finally {
    if (previous === undefined) delete process.env.POTA_HOME;
    else process.env.POTA_HOME = previous;
    await rm(root, { recursive: true, force: true });
    await rm(stateHome, { recursive: true, force: true });
  }
}

const parallel = [
  { id: "base", title: "Base" },
  { id: "card", title: "Card", dependsOn: [], writeScope: ["card"] },
  { id: "docs", title: "Docs", dependsOn: ["base"], writeScope: ["docs"] },
];
async function dispatch(root, input, { locale = "en-US", ...payload } = {}) {
  const result = await runStateResult("post-tool-use", {
    root, locale,
    payload: { session_id: SESSION, cwd: root, tool_name: "Agent", tool_input: { subagent_type: "pota:ui-designer", description: "", prompt: "TASK: x", ...input }, ...payload },
  });
  return result.hookOutput?.hookSpecificOutput?.additionalContext ?? "";
}
const closeBase = async (root) => {
  await recordReceipt({ root, taskId: "base", kind: "finalReview", command: "c", exitCode: 0 });
  await setTaskStatus({ root, taskId: "base", status: "completed" });
};
const tasks = parallel.map((item) => ({ ...item, requiredEvidence: ["finalReview"] }));

test("a dispatch for a pending task names the commands, and the refusal when activation would fail", async () => {
  await withGoal(tasks, async (root) => {
    const refused = await dispatch(root, { name: "docs" });
    assert.match(refused, /dispatched for docs, but the goal still has it pending\. Activation would be refused now \(Task docs is waiting for: base\); clear that first/);
    assert.match(refused, /goal task --task docs --status active and goal assign --task docs --agent docs\./);
    assert.equal(await dispatch(root, { name: "docs" }), "", "once per task and state");
  });
  await withGoal(tasks, async (root) => {
    await closeBase(root);
    const open = await dispatch(root, { name: "docs" }, { tool_response: { agentId: "a6c479e5" }, locale: "ko-KR" });
    assert.match(open, /docs의 에이전트를 dispatch했지만 goal에서는 아직 pending입니다\. 지금 goal task --task docs --status active와 goal assign --task docs --agent a6c479e5를 실행하세요/);
  });
  await withGoal(tasks, async (root) => {
    await closeBase(root);
    await setTaskApprovalGate({ root, taskId: "docs", enabled: true });
    assert.match(await dispatch(root, { name: "docs" }), /manual approval gate/);
  });
});

test("an active task without an assignee asks for goal assign, and nothing once it has one", async () => {
  await withGoal(tasks, async (root) => {
    const notice = await dispatch(root, { description: "base 구현" });
    assert.match(notice, /nobody assigned to it\. Record it: goal assign --task base --agent <agent-id>/);
  });
  await withGoal(tasks, async (root) => {
    await assignTask({ root, taskId: "base", agentId: "base" });
    assert.equal(await dispatch(root, { name: "base" }), "");
  });
});

test("a review of the task main works on is not offered as its assignee", async () => {
  const review = { name: "base", subagent_type: "general-purpose" };
  await withGoal(tasks, async (root) => {
    assert.equal(await dispatch(root, review), "");
    assert.equal(await dispatch(root, { description: "docs 폴더에서 정책 찾기", subagent_type: "general-purpose" }), "");
    assert.match(await dispatch(root, { name: "docs", subagent_type: "general-purpose" }), /then run goal task --task docs --status active\.$/);
  });
  await withGoal([{ ...tasks[0], kind: "review" }], async (root) => {
    assert.match(await dispatch(root, review), /goal assign --task base --agent base/);
  });
});

test("a mention links only an implementer, and reads, subagents, other sessions and finished tasks are quiet", async () => {
  await withGoal(tasks, async (root) => {
    assert.equal(await dispatch(root, { prompt: "review `docs`", subagent_type: "general-purpose" }), "");
    assert.equal(await dispatch(root, { description: "docs 조사", subagent_type: "pota:explorer" }), "");
    assert.equal(await dispatch(root, { name: "docs" }, { agent_id: "a1" }), "");
    assert.equal(await dispatch(root, { name: "docs" }, { session_id: "other" }), "");
    assert.equal(await dispatch(root, { prompt: "`docs` and `card`" }), "", "two mentions name no one task");
    assert.match(await dispatch(root, { prompt: "implement `docs`" }), /dispatched for docs/);
    await closeBase(root);
    assert.equal(await dispatch(root, { name: "base" }), "");
  });
});

test("while the planning task is open a ui-designer dispatch gets the triage notice only", async () => {
  await withGoal([{ id: "triage-plan", title: "Triage", requiredEvidence: ["planArtifact", "triageDecision"] }, ...tasks], async (root) => {
    const notice = await dispatch(root, { name: "card" });
    assert.match(notice, /still triage-plan \(planning\), but a ui-designer was dispatched/);
    assert.doesNotMatch(notice, /dispatched for card/);
    assert.equal(await dispatch(root, { name: "docs" }), "");
  });
});
