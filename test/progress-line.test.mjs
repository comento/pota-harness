import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { verifyAndRecord } from "../scripts/pota-goal.mjs";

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

const verify = (root, taskId) => verifyAndRecord({
  root, taskId, kind: ["moduleAcceptance", "surfaceIntegration"], argv: [process.execPath, "-e", "0"],
});

const progressLines = (text) => text.split("\n").filter((line) => line.startsWith("Pota progress:"));

test("task start, completion, and finish print one progress line", async () => {
  await withTempRoot(async (root) => {
    start(root);
    const started = goal(root, ["task", "--task", "task-1", "--status", "active", "--quiet"]);
    assert.equal(started.status, 0, started.stderr);
    assert.equal(started.stdout.trim(), "Pota progress: 0/2 done. Started task-1 (First task). Tell the user in one line where the work stands.");
    assert.deepEqual(progressLines(started.stderr), []);

    await verify(root, "task-1");
    const completed = goal(root, ["task", "--task", "task-1", "--status", "completed", "--quiet"]);
    assert.equal(completed.status, 0, completed.stderr);
    assert.equal(
      completed.stdout.trim(),
      "Pota progress: 1/2 done. Completed task-1 (First task). Next: task-2 (Second task). Tell the user now what this task finished and what comes next; if it built or changed UI, show it before starting the next task.",
    );

    goal(root, ["task", "--task", "task-2", "--status", "active", "--quiet"]);
    await verify(root, "task-2");
    const last = goal(root, ["task", "--task", "task-2", "--status", "completed", "--quiet"]);
    assert.match(last.stdout, /^Pota progress: 2\/2 done\. Completed task-2 \(Second task\)\. Next: none\. /);

    const finished = goal(root, ["finish", "--quiet", "--", process.execPath, "-e", "0"]);
    assert.equal(finished.status, 0, finished.stderr);
    assert.equal(
      finished.stdout.trim(),
      "Pota progress: 2/2 done. Goal completed: Progress goal. Tell the user what was delivered and show the evidence, including any UI that was built.",
    );
  });
});

test("without --quiet no progress line is printed: stdout stays JSON and stderr stays for warnings", async () => {
  await withTempRoot(async (root) => {
    start(root);
    const started = goal(root, ["task", "--task", "task-1", "--status", "active"]);
    assert.equal(started.status, 0, started.stderr);
    assert.equal(JSON.parse(started.stdout).tasks[0].status, "active");
    assert.equal(started.stderr, "");
    assert.equal(progressLines(started.stdout).length, 0);
  });
});

test("long titles keep the line within 320 characters", async () => {
  await withTempRoot(async (root) => {
    start(root, `${"T".repeat(300)}|${"U".repeat(300)}`);
    const started = goal(root, ["task", "--task", "task-1", "--status", "active", "--quiet"]);
    assert.ok(started.stdout.trim().length <= 320);
    await verify(root, "task-1");
    const completed = goal(root, ["task", "--task", "task-1", "--status", "completed", "--quiet"]);
    const line = completed.stdout.trim();
    assert.ok(line.length <= 320, String(line.length));
    assert.equal(line.split("\n").length, 1);
  });
});

test("blocked tasks print no progress line", async () => {
  await withTempRoot(async (root) => {
    start(root);
    goal(root, ["task", "--task", "task-1", "--status", "active", "--quiet"]);
    const blocked = goal(root, ["task", "--task", "task-1", "--status", "blocked", "--reason", "waiting", "--quiet"]);
    assert.equal(blocked.status, 0, blocked.stderr);
    assert.equal(blocked.stdout, "");
    assert.deepEqual(progressLines(blocked.stderr), []);
  });
});
