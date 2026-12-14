import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readGoalState, recordReceipt, setTaskStatus, startGoal } from "../scripts/pota-goal.mjs";
import { readHookGuard } from "../scripts/pota-goal-state.mjs";
import { runStateResult } from "../scripts/pota-state.mjs";

const SESSION = "S1";

async function withGoal(run) {
  const root = await mkdtemp(join(tmpdir(), "pota-triage-drift-"));
  const stateHome = `${root}-home`;
  const previous = process.env.POTA_HOME;
  process.env.POTA_HOME = stateHome;
  try {
    await startGoal({
      root, goal: "G", planId: "docs/plan/drift.md", evidencePolicy: "declared", ownerSessionId: SESSION,
      tasks: [{ id: "triage-plan", title: "Triage", requiredEvidence: ["planArtifact", "triageDecision"] }, { id: "implement", title: "Implement" }],
    });
    await run(root);
  } finally {
    if (previous === undefined) delete process.env.POTA_HOME;
    else process.env.POTA_HOME = previous;
    await rm(root, { recursive: true, force: true });
    await rm(stateHome, { recursive: true, force: true });
  }
}

const post = (root, payload, locale = "en-US") => runStateResult("post-tool-use", { root, locale, payload: { session_id: SESSION, cwd: root, ...payload } });
const edit = (root, file) => ({ tool_name: "Edit", tool_input: { file_path: join(root, file), old_string: "a", new_string: "b" } });
const dispatch = (subagent_type) => ({ tool_name: "Agent", tool_input: { subagent_type, prompt: "TASK: x" } });
const context = (result) => result.hookOutput?.hookSpecificOutput?.additionalContext ?? "";
const stop = (root, payload = {}) => runStateResult("stop", { root, locale: "en-US", payload: { session_id: SESSION, ...payload } });
const background = [{ id: "a-1", type: "subagent", status: "running", description: "d" }];

test("a source edit while the planning task is current tells the model once to close triage, with the commands", async () => {
  await withGoal(async (root) => {
    const first = context(await post(root, edit(root, "src/app.mjs")));
    assert.match(first, /the current task is still triage-plan \(planning\), but app\.mjs was edited/);
    assert.match(first, /goal replan --steer none --reason <text> --tasks/);
    assert.match(first, /goal verify --task triage-plan --kind "planArtifact\|triageDecision" -- <check>/);
    assert.match(first, /goal task --task triage-plan --status completed/);
    assert.doesNotMatch(context(await post(root, edit(root, "src/other.mjs"))), /still triage-plan/);
    assert.deepEqual(await readHookGuard(root, "drift"), { goalId: (await readGoalState({ root })).goal.id, taskId: "triage-plan", sessionId: SESSION });
  });
});

test("plan and memory documents, explorer dispatches, and subagent edits are part of triage", async () => {
  await withGoal(async (root) => {
    for (const file of ["docs/plan/drift.md", "PLAN.md", "MEMORY.md", "docs/memory/hooks.md", ".claude/worktrees/w/docs/plan/drift.md"]) {
      assert.doesNotMatch(context(await post(root, edit(root, file))), /still triage-plan/, file);
    }
    for (const type of ["pota:explorer", "Explore", "general-purpose"]) {
      assert.doesNotMatch(context(await post(root, dispatch(type))), /still triage-plan/, type);
    }
    assert.doesNotMatch(context(await post(root, { ...edit(root, "src/app.mjs"), agent_id: "agent-1" })), /still triage-plan/);
    assert.equal(await readHookGuard(root, "drift"), null);
  });
});

test("a worker dispatch while the planning task is current is reported, in Korean too", async () => {
  await withGoal(async (root) => {
    const result = await post(root, dispatch("pota:worker"), "ko-KR");
    assert.match(context(result), /현재 task는 아직 triage-plan\(계획\)인데 worker를 dispatch했습니다/);
    assert.equal(result.hookOutput.hookSpecificOutput.hookEventName, "PostToolUse");
  });
  await withGoal(async (root) => {
    assert.match(context(await post(root, dispatch("worker"))), /a worker was dispatched/);
  });
});

test("nothing is said once triage is complete, without a goal, or to another session", async () => {
  await withGoal(async (root) => {
    for (const kind of ["planArtifact", "triageDecision"]) await recordReceipt({ root, taskId: "triage-plan", kind, command: "c", exitCode: 0 });
    await setTaskStatus({ root, taskId: "triage-plan", status: "completed" });
    assert.doesNotMatch(context(await post(root, edit(root, "src/app.mjs"))), /planning/);
    assert.deepEqual((await post(root, dispatch("pota:worker"))).hookOutput, {});
  });
  await withGoal(async (root) => {
    assert.deepEqual((await post(root, { ...dispatch("pota:worker"), session_id: "other" })).hookOutput, {});
  });
});

test("Stop blocks once instead of waiting on background agents when the drift was reported and triage is still open", async () => {
  await withGoal(async (root) => {
    // Without a reported drift, waiting on background agents lets the turn end as before.
    assert.deepEqual((await stop(root, { background_tasks: background })).hookOutput.continue, true);
    await post(root, dispatch("pota:worker"));
    const blocked = await stop(root, { background_tasks: background });
    assert.equal(blocked.hookOutput.decision, "block");
    assert.match(blocked.hookOutput.reason, /implementation has started, but the current task is still triage-plan \(planning\)/);
    assert.match(blocked.hookOutput.reason, /Before waiting on the 1 background agent task: /);
    assert.match(blocked.hookOutput.reason, /goal verify --task triage-plan --kind "planArtifact\|triageDecision"/);
    assert.doesNotMatch(blocked.hookOutput.reason, /Waiting on CI/);
    // Only once: the next Stop waits on the agents again.
    const second = await stop(root, { background_tasks: background });
    assert.equal(second.hookOutput.continue, true);
    assert.match(second.hookOutput.systemMessage, /waiting on 1 background agent task/);
  });
});

test("closing triage after the drift report lets the next Stop wait on the agents", async () => {
  await withGoal(async (root) => {
    await post(root, dispatch("pota:worker"));
    for (const kind of ["planArtifact", "triageDecision"]) await recordReceipt({ root, taskId: "triage-plan", kind, command: "c", exitCode: 0 });
    await setTaskStatus({ root, taskId: "triage-plan", status: "completed" });
    const result = await stop(root, { background_tasks: background });
    assert.equal(result.hookOutput.continue, true);
    assert.match(result.hookOutput.systemMessage, /waiting on 1 background agent task/);
  });
});

test("files outside the repository are not implementation, and the plan id matches whole path segments", async () => {
  await withGoal(async (root) => {
    for (const file of ["../scratch/notes.md", "../.claude/projects/p/memory/feedback.md"]) {
      assert.doesNotMatch(context(await post(root, edit(root, file))), /still triage-plan/, file);
    }
    assert.equal(await readHookGuard(root, "drift"), null);
    assert.match(context(await post(root, edit(root, "src/docs/plan-drift.md"))), /plan-drift\.md was edited/);
  });
});

test("a Stop the loop guard lets through does not spend the one drift block", async () => {
  await withGoal(async (root) => {
    await stop(root);
    await post(root, dispatch("pota:worker"));
    const passed = await stop(root, { background_tasks: background, stop_hook_active: true });
    assert.equal(passed.hookOutput.continue, true);
    assert.equal((await readHookGuard(root, "drift")).stopBlocked, undefined);
    const blocked = await stop(root, { background_tasks: background });
    assert.equal(blocked.hookOutput.decision, "block");
    assert.match(blocked.hookOutput.reason, /still triage-plan \(planning\)/);
    assert.equal((await readHookGuard(root, "drift")).stopBlocked, true);
  });
});
