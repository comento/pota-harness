import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { verifyAndRecord } from "../scripts/pota-goal.mjs";
import { validateState } from "../scripts/pota-goal-state-validation.mjs";
import { finishProgressLine, taskProgressLine } from "../scripts/pota-goal-cli.mjs";

const cliScript = resolve("scripts/pota.mjs");

async function withTempRoot(run) {
  const root = await mkdtemp(join(tmpdir(), "pota-progress-line-"));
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

const goal = (root, args) => spawnSync(process.execPath, [cliScript, "goal", args[0], "--root", root, ...args.slice(1)], {
  cwd: root,
  encoding: "utf8",
  env: { ...process.env, POTA_HOME: process.env.POTA_HOME },
});

function start(root, tasks = "First task|Second task") {
  const started = goal(root, ["start", "--quiet", "--goal", "Progress goal", "--plan", "docs/plan/p.md", "--evidence-policy", "declared", "--tasks", tasks]);
  assert.equal(started.status, 0, started.stderr);
  assert.equal(started.stdout, "");
  return started;
}

const verify = (root, taskId, extra = {}) => verifyAndRecord({
  root, taskId, kind: ["moduleAcceptance", "surfaceIntegration"], argv: [process.execPath, "-e", "0"], ...extra,
});

const readState = (root) => JSON.parse(goal(root, ["status"]).stdout);

const progressLines = (text) => text.split("\n").filter((line) => line.startsWith("Pota progress:"));

test("task start, completion, and finish print the progress block", async () => {
  await withTempRoot(async (root) => {
    start(root);
    const started = goal(root, ["task", "--task", "task-1", "--status", "active", "--quiet"]);
    assert.equal(started.status, 0, started.stderr);
    assert.equal(started.stdout.trim(), [
      "Pota progress: 0/2 done",
      "Roadmap: ▶ First task → · Second task",
      "Started: task-1 (First task)",
      "Tell the user in one line where the work stands.",
    ].join("\n"));
    assert.deepEqual(progressLines(started.stderr), []);

    await verify(root, "task-1");
    const completed = goal(root, ["task", "--task", "task-1", "--status", "completed", "--quiet"]);
    assert.equal(completed.status, 0, completed.stderr);
    const lines = completed.stdout.trim().split("\n");
    assert.equal(lines[0], "Pota progress: 1/2 done");
    assert.equal(lines[1], "Roadmap: ✓ First task → ▶ Second task");
    assert.equal(lines[2], "Done: task-1 (First task)");
    assert.match(lines[3], /^Evidence: moduleAcceptance exit 0 — .*; surfaceIntegration exit 0 — /);
    assert.equal(lines[4], "Next: task-2 (Second task)");
    assert.match(lines[5], /^Show the user this roadmap, what finished, its evidence, and what is next, in their language\. Attach image evidence files .* show it before starting the next task\.$/);
    assert.equal(lines.length, 6);

    goal(root, ["task", "--task", "task-2", "--status", "active", "--quiet"]);
    await verify(root, "task-2");
    const last = goal(root, ["task", "--task", "task-2", "--status", "completed", "--quiet"]);
    assert.match(last.stdout, /^Pota progress: 2\/2 done\nRoadmap: ✓ First task → ✓ Second task\nDone: task-2 \(Second task\)\nEvidence: .*\nNext: none\n/);

    const finished = goal(root, ["finish", "--quiet", "--", process.execPath, "-e", "0"]);
    assert.equal(finished.status, 0, finished.stderr);
    const finishLines = finished.stdout.trim().split("\n");
    assert.equal(finishLines[0], "Pota progress: 2/2 done");
    assert.equal(finishLines[1], "Roadmap: ✓ First task → ✓ Second task");
    assert.equal(finishLines[2], "Goal completed: Progress goal");
    assert.match(finishLines[3], /^Evidence: finalReview exit 0 — /);
    assert.equal(finishLines[4], "Show the user this roadmap, what was delivered, and its evidence, in their language. Attach image evidence files to the message itself, including any UI that was built. If the result leaves work the request still needs and your tools can do, do it before that report instead of listing it.");
    assert.equal(finishLines.length, 5);
  });
});

test("Evidence shows the latest receipt per kind in first-appearance order, and none when absent", async () => {
  await withTempRoot(async (root) => {
    start(root);
    goal(root, ["task", "--task", "task-1", "--status", "active", "--quiet"]);
    await verifyAndRecord({ root, taskId: "task-1", kind: ["moduleAcceptance"], argv: [process.execPath, "-e", "0", "first"] });
    await verifyAndRecord({ root, taskId: "task-1", kind: ["surfaceIntegration"], argv: [process.execPath, "-e", "0"] });
    await verifyAndRecord({ root, taskId: "task-1", kind: ["moduleAcceptance"], argv: [process.execPath, "-e", "0", "second"] });
    const completed = goal(root, ["task", "--task", "task-1", "--status", "completed", "--quiet"]);
    const evidence = completed.stdout.split("\n").find((line) => line.startsWith("Evidence:"));
    assert.match(evidence, /^Evidence: moduleAcceptance exit 0 — .*second; surfaceIntegration exit 0 — /);
    assert.equal(evidence.includes("first"), false);
    assert.equal(completed.stdout.includes("Evidence files:"), false);

  });
});

const synthetic = (count, statuses, receipts = []) => ({
  goal: { title: "G" },
  tasks: Array.from({ length: count }, (_, index) => ({ id: `t${index + 1}`, title: `Step ${index + 1}`, dependsOn: index === 0 ? [] : [`t${index}`], status: statuses[index] ?? "pending" })),
  receipts,
});

test("Evidence reads none recorded when the task has no receipts", () => {
  const state = synthetic(2, ["completed"], [{ scope: "task", taskId: "t2", kind: "moduleAcceptance", exitCode: 0, command: "x" }]);
  const block = taskProgressLine(state, "t1");
  assert.ok(block.split("\n").includes("Evidence: none recorded"));
  assert.equal(block.includes("Evidence files:"), false);
  assert.ok(finishProgressLine(synthetic(1, ["completed"])).includes("Evidence: none recorded"));
});

test("Evidence files lists absolute artifact paths only when recorded", async () => {
  await withTempRoot(async (root) => {
    start(root);
    await writeFile(join(root, "shot.png"), "png");
    goal(root, ["task", "--task", "task-1", "--status", "active", "--quiet"]);
    const verified = goal(root, ["verify", "--task", "task-1", "--kind", "moduleAcceptance|surfaceIntegration", "--artifact", "shot.png", "--", process.execPath, "-e", "0"]);
    assert.equal(verified.status, 0, verified.stderr);
    const state = readState(root);
    assert.deepEqual(state.receipts.map((receipt) => receipt.artifacts), [[join(root, "shot.png")], [join(root, "shot.png")]]);
    const completed = goal(root, ["task", "--task", "task-1", "--status", "completed", "--quiet"]);
    assert.ok(completed.stdout.split("\n").includes(`Evidence files: ${join(root, "shot.png")}`), completed.stdout);
  });
});

test("--artifact rejects a missing file or more than 8 files and records nothing", async () => {
  await withTempRoot(async (root) => {
    start(root);
    goal(root, ["task", "--task", "task-1", "--status", "active", "--quiet"]);
    const missing = goal(root, ["verify", "--task", "task-1", "--kind", "moduleAcceptance", "--artifact", "nope.png", "--", process.execPath, "-e", "0"]);
    assert.notEqual(missing.status, 0);
    assert.match(missing.stderr, /artifact/);
    assert.equal(readState(root).receipts.length, 0);

    const names = [];
    for (let index = 0; index < 9; index += 1) {
      await writeFile(join(root, `a${index}.png`), "x");
      names.push(`a${index}.png`);
    }
    const many = goal(root, ["verify", "--task", "task-1", "--kind", "moduleAcceptance", "--artifact", names.join("|"), "--", process.execPath, "-e", "0"]);
    assert.notEqual(many.status, 0);
    assert.match(many.stderr, /at most 8/);
    assert.equal(readState(root).receipts.length, 0);

    const finish = goal(root, ["finish", "--artifact", "nope.png", "--", process.execPath, "-e", "0"]);
    assert.notEqual(finish.status, 0);
    assert.equal(readState(root).tasks[0].status, "active");
  });
});

test("a state file without artifacts still loads and receipts keep the field", async () => {
  await withTempRoot(async (root) => {
    start(root);
    goal(root, ["task", "--task", "task-1", "--status", "active", "--quiet"]);
    await verify(root, "task-1");
    const state = readState(root);
    assert.equal(state.receipts.every((receipt) => receipt.artifacts === undefined), true);
    assert.equal(goal(root, ["status"]).status, 0);
  });
});

test("roadmap folds long goals but keeps the current, active, and next tasks visible", () => {
  const statuses = ["completed", "completed", "completed", "completed", "completed", "completed", "active", "pending", "pending", "pending", "pending", "pending"];
  const block = taskProgressLine(synthetic(12, statuses), "t6");
  assert.equal(block.split("\n")[1], "Roadmap: ✓ ×5 → ✓ Step 6 → ▶ Step 7 → · +5");
  assert.match(block, /\nNext: t7 \(Step 7\)\n/);
  // a blocked task is marked and an active task in the pending tail stays visible
  const mixed = synthetic(11, ["completed", "completed", "completed", "blocked", "completed", "pending", "pending", "active", "pending", "pending", "pending"]);
  const line = taskProgressLine(mixed, "t5").split("\n")[1];
  assert.equal(line, "Roadmap: ✓ ×3 → ! Step 4 → ✓ Step 5 → · Step 6 → · Step 7 → ▶ Step 8 → · +3");
  // finish keeps the last task visible
  assert.equal(finishProgressLine(synthetic(10, Array(10).fill("completed"))).split("\n")[1], "Roadmap: ✓ ×9 → ✓ Step 10");
});

test("the block stays within 1200 characters with the instruction line intact", async () => {
  await withTempRoot(async (root) => {
    start(root, `${"T".repeat(300)}|${"U".repeat(300)}`);
    const started = goal(root, ["task", "--task", "task-1", "--status", "active", "--quiet"]);
    assert.ok(started.stdout.trim().length <= 1200);
    for (let index = 0; index < 8; index += 1) await writeFile(join(root, `${"f".repeat(100)}${index}.png`), "x");
    const names = Array.from({ length: 8 }, (_, index) => `${"f".repeat(100)}${index}.png`).join("|");
    const verified = goal(root, ["verify", "--task", "task-1", "--kind", "moduleAcceptance|surfaceIntegration", "--artifact", names, "--", process.execPath, "-e", `0//${"x".repeat(300)}`]);
    assert.equal(verified.status, 0, verified.stderr);
    const completed = goal(root, ["task", "--task", "task-1", "--status", "completed", "--quiet"]);
    const block = completed.stdout.trim();
    assert.ok(block.length <= 1200, String(block.length));
    assert.match(block, /If this task built or changed UI, show it before starting the next task\.$/);
    assert.match(block, /Evidence files: .*…\n/);
    assert.ok(block.split("\n").some((line) => line.startsWith("Done: task-1 (T")));
  });
});

test("without --quiet no progress block is printed: stdout stays JSON and stderr stays for warnings", async () => {
  await withTempRoot(async (root) => {
    start(root);
    const started = goal(root, ["task", "--task", "task-1", "--status", "active"]);
    assert.equal(started.status, 0, started.stderr);
    assert.equal(JSON.parse(started.stdout).tasks[0].status, "active");
    assert.equal(started.stderr, "");
    assert.equal(progressLines(started.stdout).length, 0);
  });
});

test("blocked tasks print no progress block", async () => {
  await withTempRoot(async (root) => {
    start(root);
    goal(root, ["task", "--task", "task-1", "--status", "active", "--quiet"]);
    const blocked = goal(root, ["task", "--task", "task-1", "--status", "blocked", "--reason", "waiting", "--quiet"]);
    assert.equal(blocked.status, 0, blocked.stderr);
    assert.equal(blocked.stdout, "");
    assert.deepEqual(progressLines(blocked.stderr), []);
  });
});

test("state validation preserves artifacts and rejects a non-array or non-string entries", async () => {
  await withTempRoot(async (root) => {
    start(root);
    goal(root, ["task", "--task", "task-1", "--status", "active", "--quiet"]);
    await verify(root, "task-1");
    const state = readState(root);
    state.receipts[0].artifacts = ["/tmp/a.png"];
    assert.deepEqual(validateState(structuredClone(state)).receipts[0].artifacts, ["/tmp/a.png"]);
    for (const bad of ["/tmp/a.png", [1], [""]]) {
      const broken = structuredClone(state);
      broken.receipts[0].artifacts = bad;
      assert.throws(() => validateState(broken), /artifacts/);
    }
  });
});
