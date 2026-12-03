import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, readFile, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { reduceDagState } from "../hooks/dag-events.mjs";
import { buildDagModel, parseGoalStatus } from "../hooks/dag-model.mjs";
import { renderDagSvg } from "../hooks/dag-svg.mjs";
import { cardLines, taskDetail } from "../hooks/dag-text.mjs";
import { createDagMcpServer } from "../scripts/pota-dag-mcp-core.mjs";
import { goalHistoryPath } from "../scripts/pota-goal-history.mjs";

const goalScript = resolve("scripts/pota-goal.mjs");
const KINDS = ["moduleAcceptance", "surfaceIntegration"];

test("a goal verified and finished between two panel reads shows its recorded evidence", async () => {
  await withQuickGoal(async ({ root, goal, before, callMcp }) => {
    const live = await callMcp();
    assert.deepEqual(live.tasks.map((task) => task.receipts.length), [0, 0]);

    finishQuickly(goal);
    assert.equal(goal("status").trim(), "null");
    const { recent } = JSON.parse(goal("stats", "--history", "--limit", "5"));

    const ended = reduceDagState(before, { snapshot: null, error: null, now: 2, recent });
    assert.equal(ended.ended.status, "completed");
    for (const task of ended.snapshot.tasks) {
      assert.deepEqual(task.evidence, KINDS);
      assert.equal(task.evidenceUnknown, undefined);
      assert.deepEqual(task.receipts.map((receipt) => receipt.kind), KINDS);
    }
    assert.deepEqual(progress(ended.snapshot), ["evidence ●● 2/2", "evidence ●● 2/2"]);

    const panel = await callMcp();
    assert.equal(panel.ended.status, "completed");
    assert.equal(panel.svg.source.match(/ 2\/2<\/text>/g)?.length, 2);
    assert.deepEqual(panel.tasks.map((task) => [task.receipts.length, task.evidenceUnknown]), [[2, false], [2, false]]);
    assert.ok(!(await readFile(goalHistoryPath(root), "utf8")).includes(root));
  });
});

test("a history record without per-task evidence reads as unknown, not as 0/2", async () => {
  await withQuickGoal(async ({ root, goal, before, callMcp }) => {
    await callMcp();
    finishQuickly(goal);
    const record = JSON.parse(await readFile(goalHistoryPath(root), "utf8"));
    delete record.taskEvidence;
    await writeFile(goalHistoryPath(root), `${JSON.stringify(record)}\n`);
    const stats = JSON.parse(goal("stats", "--history", "--limit", "5"));
    assert.equal(stats.skippedLines, 0);

    const ended = reduceDagState(before, { snapshot: null, error: null, now: 2, recent: stats.recent });
    assert.equal(ended.ended.status, "completed");
    assert.deepEqual(ended.snapshot.tasks.map((task) => task.evidenceUnknown), [true, true]);
    assert.deepEqual(progress(ended.snapshot), ["evidence unknown", "evidence unknown"]);
    assert.ok(taskDetail(ended.snapshot.tasks[0], "en").includes("evidence recorded: unknown"));
    const { source } = render(ended.snapshot);
    assert.ok(source.includes("evidence unknown") && !source.includes("0/2"));

    const panel = await callMcp();
    assert.deepEqual(panel.tasks.map((task) => task.evidenceUnknown), [true, true]);
    assert.ok(panel.svg.source.includes("evidence unknown") && !panel.svg.source.includes("0/2"));
  });
});

test("completion alone never fills evidence, and evidence already seen in full stays", async () => {
  await withQuickGoal(async ({ before }) => {
    const [a, b] = before.snapshot.tasks;
    const goalId = before.snapshot.goalId;
    const end = (state, entry) => reduceDagState(state, { snapshot: null, error: null, now: 2, recent: [{ goalId, endedAt: 1, ...entry }] }).snapshot.tasks;

    const partial = end(before, { status: "completed", taskEvidence: { [a.id]: { moduleAcceptance: 2 }, [b.id]: {} } });
    assert.deepEqual(partial.map((task) => task.evidence), [["moduleAcceptance"], []]);
    assert.equal(partial[0].receipts.length, 2);
    assert.equal(partial[1].evidenceUnknown, undefined);

    const seen = { ...before, snapshot: { ...before.snapshot, tasks: [{ ...a, evidence: KINDS }, b] } };
    const legacy = end(seen, { status: "cancelled" });
    assert.deepEqual(legacy.map((task) => task.evidenceUnknown), [undefined, true]);
    assert.deepEqual(legacy[0].evidence, KINDS);
  });
});

function finishQuickly(goal) {
  const pass = ["--watch", "watched.txt", "--", process.execPath, "-e", "process.exit(0)"];
  goal("verify", "--quiet", "--task", "a", "--kind", KINDS.join("|"), ...pass);
  goal("task", "--quiet", "--task", "a", "--status", "completed");
  goal("verify", "--quiet", "--task", "b", "--kind", KINDS.join("|"), ...pass);
  goal("finish", "--quiet", ...pass);
}

function render(snapshot) {
  const ctx = { locale: "en", minute: 0, timeline: {}, snapshot };
  return renderDagSvg(buildDagModel(snapshot, "all"), { width: 420, epoch: 0, ctx });
}

function progress(snapshot) {
  const ctx = { locale: "en", minute: 0, timeline: {}, snapshot };
  return snapshot.tasks.map((task) => cardLines({ task, state: task.status }, ctx).progress);
}

// A two-task goal whose panel last read it before any evidence was recorded.
async function withQuickGoal(work) {
  const base = await realpath(await mkdtemp(join(tmpdir(), "pota-final-evidence-")));
  const root = join(base, "repo");
  const previousPotaHome = process.env.POTA_HOME;
  process.env.POTA_HOME = join(base, "home");
  const env = { ...process.env, HARNESS_REPO_ROOT: root };
  const run = (command, args) => {
    const ran = spawnSync(command, args, { cwd: root, encoding: "utf8", env });
    assert.equal(ran.status, 0, ran.stderr);
    return ran.stdout;
  };
  const goal = (sub, ...args) => run(process.execPath, [goalScript, sub, "--root", root, ...args]);
  try {
    assert.equal(spawnSync("git", ["init", "-q", root]).status, 0);
    await writeFile(join(root, "watched.txt"), "x\n");
    goal("start", "--quiet", "--goal", "Quick", "--plan", "plan-quick", "--tasks", JSON.stringify([
      { id: "a", title: "A", requiredEvidence: KINDS },
      { id: "b", title: "B", requiredEvidence: KINDS, dependsOn: ["a"] },
    ]));
    const { snapshot } = parseGoalStatus(goal("status"));
    const before = reduceDagState(null, { snapshot, error: null, now: 1 });
    const server = createDagMcpServer({ env });
    const callMcp = async () => (await server.handleMessage({
      jsonrpc: "2.0", id: 1, method: "tools/call",
      params: { name: "pota_dag_state", arguments: { root, locale: "en", view: "all", width: 420 } },
    })).result.structuredContent;
    await work({ root, goal, before, callMcp });
  } finally {
    if (previousPotaHome === undefined) delete process.env.POTA_HOME;
    else process.env.POTA_HOME = previousPotaHome;
    await rm(base, { recursive: true, force: true });
  }
}
