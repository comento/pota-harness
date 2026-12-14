import test from "node:test";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { goalStatePath, handleGoalCli, readGoalState, recordReceipt, replanGoal, setTaskStatus, startGoal } from "../scripts/pota-goal.mjs";

const PLAN_ID = "docs/plan/triage.md";

const brief = `## Request Brief

- Original request: "make it faster"
- Interpreted outcome: faster search
- End state: local change
- Prior records: none: no related plans
- Assumptions:
  - A1 (inferred): only node
- Implicit requirements: none: no external effects
`;

const plan = ({ path = "Light Path. Existing layers only.", ids = [], table = [] } = {}) => `# Plan

${brief}
## Complexity Triage

- Selected path: ${path}
- Heavy Path signals checked:
  - Security/auth/session: none

## Agent Assignments

| Task | Agent | Route | model | dispatch effort |
| --- | --- | --- | --- | --- |
${table.map((id) => `| \`${id}\` | \`pota:worker\` | light | opus | medium |`).join("\n")}

## Module Tasks

${ids.map((id) => `### Task: ${id}\n\n- Task ID: \`${id}\`\n`).join("\n")}
`;

test("triage cannot complete while the plan names tasks the goal roadmap lacks or remaining tasks have no route", async () => {
  await withTempRoot(async (root) => {
    await writePlan(root, plan({ ids: ["search"], table: ["page-requests", "<task-id>"] }));
    await startTriageGoal(root);
    await recordTriage(root);
    const before = await readFile(goalStatePath(root), "utf8");
    await assert.rejects(setTaskStatus({ root, taskId: "triage-plan", status: "completed" }), (error) => {
      assert.match(error.message, /names tasks the goal roadmap lacks: search, page-requests(;|\.)/);
      assert.match(error.message, /tasks without a route: implement, verify/);
      assert.match(error.message, /goal replan --steer none --reason <text> --tasks/);
      assert.match(error.message, /--allow-triage-gap <reason>/);
      assert.doesNotMatch(error.message, /<task-id>,/);
      return true;
    });
    assert.equal(await readFile(goalStatePath(root), "utf8"), before);
  });
});

test("a replan during triage keeps the active triage task and its receipts, and then triage completes", async () => {
  await withTempRoot(async (root) => {
    await writePlan(root, plan({ ids: ["search", "verify"] }));
    await startTriageGoal(root);
    await recordTriage(root);
    const replanned = await replanGoal({
      root, steer: "none", reason: "triage result",
      tasks: [
        { id: "search", title: "Search", route: "light", dependsOn: ["triage-plan"] },
        { id: "verify", title: "Verify", route: "light", dependsOn: ["search"] },
      ],
    });
    assert.deepEqual(replanned.tasks.map((task) => [task.id, task.status]), [["triage-plan", "active"], ["search", "pending"], ["verify", "pending"]]);
    assert.equal(replanned.receipts.filter((receipt) => receipt.taskId === "triage-plan").length, 2);
    const done = await setTaskStatus({ root, taskId: "triage-plan", status: "completed" });
    assert.deepEqual(done.tasks.map((task) => [task.id, task.status]), [["triage-plan", "completed"], ["search", "active"], ["verify", "pending"]]);
  });
});

test("a replan that names the active triage task replaces it, as before", async () => {
  await withTempRoot(async (root) => {
    await writePlan(root, plan());
    await startTriageGoal(root);
    await recordTriage(root);
    const state = await replanGoal({
      root, steer: "none", reason: "restart triage",
      tasks: [{ id: "triage-plan", title: "Triage again", requiredEvidence: ["planArtifact", "triageDecision"] }, { id: "work", title: "Work", route: "light" }],
    });
    assert.deepEqual(state.tasks.map((task) => [task.id, task.title, task.status]), [["triage-plan", "Triage again", "active"], ["work", "Work", "pending"]]);
    assert.equal(state.receipts.length, 0);
  });
});

test("the selected path must name Light or Heavy alone, and Heavy needs a heavy task", async () => {
  await withTempRoot(async (root) => {
    await writePlan(root, plan({ path: "Light Path or Heavy Path." }));
    await startTriageGoal(root, [{ id: "work", title: "Work", route: "light" }]);
    await recordTriage(root);
    await assert.rejects(setTaskStatus({ root, taskId: "triage-plan", status: "completed" }), /"Selected path:" under "## Complexity Triage" does not open with Light Path or Heavy Path/);
    await writePlan(root, plan({ path: "Light Path → Heavy Path" }));
    await assert.rejects(setTaskStatus({ root, taskId: "triage-plan", status: "completed" }), /does not open with Light Path or Heavy Path/);
    await writePlan(root, plan({ path: "Heavy Path. New authorization route." }));
    await assert.rejects(setTaskStatus({ root, taskId: "triage-plan", status: "completed" }), /selects Heavy Path but no task has route "heavy"/);
    // A rationale after the path may name the other one.
    await writePlan(root, plan({ path: "Light Path. No Heavy signal applies (Heavy 신호 없음)." }));
    const state = await setTaskStatus({ root, taskId: "triage-plan", status: "completed" });
    assert.equal(state.tasks[0].status, "completed");
  });
});

test("a plan without a Complexity Triage section, an uninspectable plan, and a non-triage task are not gated", async () => {
  await withTempRoot(async (root) => {
    await writePlan(root, `# Plan\n\n${brief}\n## Module Tasks\n\n- Task ID: \`search\`\n`);
    await startTriageGoal(root);
    await recordTriage(root);
    assert.equal((await setTaskStatus({ root, taskId: "triage-plan", status: "completed" })).tasks[0].status, "completed");
  });
  await withTempRoot(async (root) => {
    await startTriageGoal(root);
    await recordTriage(root);
    assert.equal((await setTaskStatus({ root, taskId: "triage-plan", status: "completed" })).tasks[0].status, "completed");
  });
  await withTempRoot(async (root) => {
    await writePlan(root, plan({ ids: ["missing"] }));
    await startGoal({ root, goal: "g", planId: PLAN_ID, evidencePolicy: "declared", requiredEvidence: ["finalReview"], tasks: [{ id: "work", title: "Work" }] });
    for (const kind of ["moduleAcceptance", "surfaceIntegration"]) await recordReceipt({ root, taskId: "work", kind, command: "c", exitCode: 0 });
    assert.equal((await setTaskStatus({ root, taskId: "work", status: "completed" })).tasks[0].status, "completed");
  });
});

test("--allow-triage-gap bypasses the gate with a stderr record, and only on completion", async () => {
  await withTempRoot(async (root) => {
    await writePlan(root, plan({ ids: ["search"] }));
    await startTriageGoal(root);
    await recordTriage(root);
    await assert.rejects(cli(root, ["goal", "task", "--task", "triage-plan", "--status", "blocked", "--reason", "x", "--allow-triage-gap", "y"]), /--allow-triage-gap applies only when completing a task/);
    const { stderr } = await cli(root, ["goal", "task", "--quiet", "--task", "triage-plan", "--status", "completed", "--allow-triage-gap", "plan keeps coarse tasks"]);
    assert.match(stderr, /Pota warning: triage gate bypassed for goal task: plan keeps coarse tasks/);
    assert.equal((await readGoalState({ root })).tasks[0].status, "completed");
  });
});

async function writePlan(root, text) {
  const path = join(root, PLAN_ID);
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, text);
}

function startTriageGoal(root, rest = [{ id: "implement", title: "Implement" }, { id: "verify", title: "Verify" }]) {
  return startGoal({
    root,
    goal: "Triage goal",
    planId: PLAN_ID,
    evidencePolicy: "declared",
    requiredEvidence: ["finalReview"],
    tasks: [{ id: "triage-plan", title: "Triage", requiredEvidence: ["planArtifact", "triageDecision"] }, ...rest],
  });
}

async function recordTriage(root) {
  for (const kind of ["planArtifact", "triageDecision"]) {
    await recordReceipt({ root, taskId: "triage-plan", kind, command: `record ${kind}`, exitCode: 0 });
  }
}

async function cli(root, args) {
  const out = [];
  const err = [];
  await handleGoalCli([...args, "--root", root], { stdout: (line) => out.push(line), stderr: (line) => err.push(line), env: { ...process.env } });
  return { stdout: out.join("\n"), stderr: err.join("\n") };
}

async function withTempRoot(work) {
  const root = await mkdtemp(join(tmpdir(), "pota-triage-gate-"));
  const stateHome = `${root}-home`;
  const previousPotaHome = process.env.POTA_HOME;
  process.env.POTA_HOME = stateHome;
  try {
    await work(root);
  } finally {
    if (previousPotaHome === undefined) delete process.env.POTA_HOME;
    else process.env.POTA_HOME = previousPotaHome;
    await rm(root, { recursive: true, force: true });
    await rm(stateHome, { recursive: true, force: true });
  }
}

test("goal finish on a lone triage task goes through the same gate", async () => {
  await withTempRoot(async (root) => {
    await writePlan(root, plan({ path: "Light Path or Heavy Path." }));
    await startTriageGoal(root, []);
    await recordTriage(root);
    await assert.rejects(
      handleGoalCli(["finish", "--root", root, "--", process.execPath, "-e", ""], { stdout() {}, stderr() {}, env: { ...process.env } }),
      /does not open with Light Path or Heavy Path/,
    );
  });
});
