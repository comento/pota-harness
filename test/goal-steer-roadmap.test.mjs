import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { access, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { assignTask, readGoalState, recordReceipt, replanGoal, setTaskStatus, startGoal } from "../scripts/pota-goal.mjs";
import { steeringPath } from "../scripts/pota-goal-steering.mjs";

const execFileAsync = promisify(execFile);
const script = join(fileURLToPath(new URL("..", import.meta.url)), "scripts", "pota.mjs");
const cli = (root, args) => execFileAsync(process.execPath, [script, "goal", ...args, "--root", root]);
const roadmap = (state) => state.tasks.map(({ id, status }) => [id, status]);

const start = (root, tasks) => startGoal({ root, goal: "g", planId: "plan-status", evidencePolicy: "declared", tasks });
const implementAndVerify = [
  { id: "implement", title: "Implement" },
  { id: "verify", title: "Verify the user's page", route: "light", requiredEvidence: ["surfaceIntegration"], dependsOn: ["implement"] },
];
const complete = async (root, taskId) => {
  for (const kind of (await readGoalState({ root })).tasks.find((task) => task.id === taskId).requiredEvidence) {
    await recordReceipt({ root, taskId, kind, command: "c", exitCode: 0 });
  }
  return setTaskStatus({ root, taskId, status: "completed" });
};
// The refusal carries a replan command; read its --tasks the way a POSIX shell would.
const suggestedTasks = (message) => JSON.parse(message.match(/--tasks '((?:[^']|'\\'')*)'/)[1].replaceAll("'\\''", "'"));

for (const kind of ["addition", "redirect"]) {
  test(`goal steer refuses ${kind}, records nothing, and hands over a replan that keeps the remaining tasks`, async () => {
    await withTempRoot(async (root) => {
      await start(root, implementAndVerify);
      const error = await cli(root, ["steer", "--kind", kind, "--reason", "the user's sidebar"]).then(() => assert.fail("accepted"), (caught) => caught);
      assert.match(error.stderr, new RegExp(`goal replan --steer ${kind} --reason 'the user'\\\\''s sidebar'`));
      await assert.rejects(access(steeringPath(root)));
      const tasks = suggestedTasks(error.stderr);
      assert.deepEqual(tasks, [
        { id: "<new-task-id>", title: "<new task>", route: "light", dependsOn: ["implement"] },
        { id: "verify", title: "Verify the user's page", route: "light", requiredEvidence: ["surfaceIntegration"], dependsOn: ["implement", "<new-task-id>"] },
      ]);
      const filled = JSON.stringify(tasks).replaceAll("<new-task-id>", "sidebar").replaceAll("<new task>", "Sidebar");
      await cli(root, ["replan", "--steer", kind, "--reason", "r", "--tasks", filled]);
      assert.deepEqual(roadmap(await readGoalState({ root })), [["implement", "active"], ["sidebar", "pending"], ["verify", "pending"]]);
    });
  });
}

test("a correction keeps the roadmap while work remains, and needs a task once every task is completed", async () => {
  await withTempRoot(async (root) => {
    await start(root, [{ id: "only", title: "Only" }]);
    assert.equal(JSON.parse((await cli(root, ["steer", "--kind", "correction", "--reason", "one"])).stdout).seq, 1);
    await complete(root, "only");
    const error = await cli(root, ["steer", "--kind", "correction", "--reason", "two"]).then(() => assert.fail("accepted"), (caught) => caught);
    assert.match(error.stderr, /every task is completed/);
    assert.deepEqual(suggestedTasks(error.stderr), [{ id: "<new-task-id>", title: "<new task>", route: "light" }]);
    const state = await replanGoal({ root, tasks: [{ id: "align", title: "Align" }], steer: "correction", reason: "two" });
    assert.deepEqual(roadmap(state), [["only", "completed"], ["align", "active"]]);
  });
});

test("goal replan keeps an active task the new list leaves out, with its evidence and assignment, and says so", async () => {
  await withTempRoot(async (root) => {
    await start(root, implementAndVerify);
    await assignTask({ root, taskId: "implement", agentId: "worker-1" });
    await recordReceipt({ root, taskId: "implement", kind: "moduleAcceptance", command: "c", exitCode: 0 });
    const out = await cli(root, ["replan", "--steer", "addition", "--reason", "r", "--tasks", '[{"id":"sidebar","title":"Sidebar"}]']);
    assert.match(out.stderr, /kept the active task implement.*--drop-active/);
    const state = await readGoalState({ root });
    assert.deepEqual(roadmap(state), [["implement", "active"], ["sidebar", "pending"]]);
    assert.equal(state.tasks[0].assignedAgentId, "worker-1");
    assert.deepEqual(state.tasks[1].dependsOn, ["implement"]);
    assert.deepEqual(state.receipts.map((receipt) => receipt.taskId), ["implement"]);
  });
});

test("goal replan replaces the active task when the list names it or --drop-active is given", async () => {
  await withTempRoot(async (root) => {
    await start(root, implementAndVerify);
    const renamed = await cli(root, ["replan", "--steer", "none", "--reason", "r", "--tasks", '[{"id":"implement","title":"Renamed"}]']);
    assert.equal(renamed.stderr, "");
    assert.deepEqual((await readGoalState({ root })).tasks.map((task) => task.title), ["Renamed"]);
    const dropped = await cli(root, ["replan", "--steer", "redirect", "--reason", "r", "--drop-active", "--tasks", '[{"id":"other","title":"Other"}]']);
    assert.equal(dropped.stderr, "");
    assert.deepEqual(roadmap(await readGoalState({ root })), [["other", "active"]]);
  });
});

async function withTempRoot(work) {
  const root = await mkdtemp(join(tmpdir(), "pota-steer-roadmap-"));
  const stateHome = `${root}-home`;
  const previous = process.env.POTA_HOME;
  process.env.POTA_HOME = stateHome;
  try {
    await work(root);
  } finally {
    if (previous === undefined) delete process.env.POTA_HOME;
    else process.env.POTA_HOME = previous;
    await rm(root, { recursive: true, force: true });
    await rm(stateHome, { recursive: true, force: true });
  }
}
