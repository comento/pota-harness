import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, realpath, rm, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import * as operations from "../scripts/pota-goal.mjs";
import { runGoalCli } from "../scripts/pota-goal-cli.mjs";
import { readHookGuard } from "../scripts/pota-goal-state.mjs";
import { runStateResult } from "../scripts/pota-state.mjs";

const { recordReceipt, setTaskStatus, startGoal } = operations;
const SESSION = "S1";
const TRIAGE = { id: "triage-plan", title: "Triage", requiredEvidence: ["planArtifact", "triageDecision"] };
const LIST = "mcp__ccd_turn__update_plan";

async function withRepo(run) {
  const root = await realpath(await mkdtemp(join(tmpdir(), "pota-list-sync-")));
  const stateHome = `${root}-home`;
  const previous = process.env.POTA_HOME;
  process.env.POTA_HOME = stateHome;
  try {
    execFileSync("git", ["init", "-q", root]);
    await run(root);
  } finally {
    if (previous === undefined) delete process.env.POTA_HOME;
    else process.env.POTA_HOME = previous;
    await rm(root, { recursive: true, force: true });
    await rm(stateHome, { recursive: true, force: true });
  }
}

const begin = (root, tasks) => startGoal({ root, goal: "G", planId: "docs/plan/x.md", evidencePolicy: "declared", ownerSessionId: SESSION, tasks });
const put = async (root, file, text = "x\n") => {
  await mkdir(dirname(join(root, file)), { recursive: true });
  await writeFile(join(root, file), text);
};
const list = async (root, tool_input = { advance: true }, { tool_name = LIST, locale = "en-US", ...payload } = {}) => {
  const result = await runStateResult("post-tool-use", { root, locale, payload: { session_id: SESSION, cwd: root, tool_name, tool_input, ...payload } });
  return result.hookOutput?.hookSpecificOutput?.additionalContext ?? "";
};

test("a list step after shell-written source files reports the open planning task once", async () => {
  await withRepo(async (root) => {
    await begin(root, [TRIAGE, { id: "server", title: "Server" }]);
    for (let index = 0; index < 70; index += 1) await put(root, `old/${index}.txt`);
    const past = new Date(Date.now() - 60_000);
    for (let index = 0; index < 70; index += 1) await utimes(join(root, `old/${index}.txt`), past, past);
    await put(root, "src/app.mjs");
    // File clocks are coarser than Date on some systems; set the write clearly after the goal began.
    const later = new Date(Date.now() + 5_000);
    await utimes(join(root, "src/app.mjs"), later, later);
    const first = await list(root);
    assert.match(first, /still triage-plan \(planning\), but app\.mjs was edited/);
    assert.match(first, /goal task --task triage-plan --status completed/);
    assert.equal((await readHookGuard(root, "drift")).taskId, "triage-plan");
    // Ignored once, the next step still says the goal has not moved.
    assert.match(await list(root), /moved on 2 times while the goal stayed at triage-plan/);
  });
});

test("plan documents and files last written before the goal began are not implementation", async () => {
  await withRepo(async (root) => {
    await put(root, "src/old.mjs");
    const past = new Date(Date.now() - 60_000);
    await utimes(join(root, "src/old.mjs"), past, past);
    await begin(root, [TRIAGE, { id: "server", title: "Server" }]);
    await put(root, "docs/plan/x.md");
    await put(root, "PLAN.md");
    assert.equal(await list(root), "");
    assert.equal(await readHookGuard(root, "drift"), null);
  });
});

test("later tasks are reported at the second and fourth step of one goal revision, and a goal change restarts the count", async () => {
  await withRepo(async (root) => {
    await begin(root, [{ id: "server", title: "Server", requiredEvidence: ["moduleAcceptance"] }, { id: "client", title: "Client" }]);
    const said = [];
    for (let step = 0; step < 6; step += 1) said.push(await list(root) !== "");
    assert.deepEqual(said, [false, true, false, true, false, false]);
    await recordReceipt({ root, scope: "task", taskId: "server", kind: "moduleAcceptance", command: "check", exitCode: 0 });
    await setTaskStatus({ root, taskId: "server", status: "completed" });
    assert.equal(await list(root), "");
    assert.match(await list(root, { advance: true }, { locale: "ko-KR" }), /작업 목록은 2번 진행됐지만 goal은 그대로 client \(Client\)/);
  });
});

test("only a finished step of the main agent in the owning session counts", async () => {
  await withRepo(async (root) => {
    await begin(root, [{ id: "server", title: "Server" }]);
    for (const input of [{ items: [{ content: "a", status: "in_progress" }] }, { start: 2 }, { done: [] }, {}]) await list(root, input);
    await list(root, { advance: true }, { agent_id: "a-1" });
    await list(root, { advance: true }, { session_id: "S2" });
    assert.equal(await readHookGuard(root, "list-sync"), null);
    await list(root, { done: [1], start: 2 });
    const finished = { content: "a", status: "completed" };
    // Resending the list with nothing newly finished, or starting a shorter one, is not progress.
    await list(root, { items: [finished, { content: "b", status: "pending" }] });
    assert.equal((await readHookGuard(root, "list-sync")).count, 1);
    await list(root, { todos: [finished, finished] }, { tool_name: "TodoWrite" });
    await list(root, { items: [{ content: "c", status: "in_progress" }] });
    assert.equal((await readHookGuard(root, "list-sync")).count, 2);
    await list(root, { items: [finished] });
    await list(root, { taskId: "1", status: "completed" }, { tool_name: "TaskUpdate" });
    assert.equal((await readHookGuard(root, "list-sync")).count, 4);
  });
});

test("a repository without a goal stays silent", async () => {
  await withRepo(async (root) => {
    await put(root, "src/app.mjs");
    assert.equal(await list(root), "");
  });
});

test("goal start on a final plan says on stderr to close the planning task, and keeps stdout JSON", async () => {
  await withRepo(async (root) => {
    const start = async (text) => {
      await put(root, "docs/plan/x.md", text);
      const out = [];
      const err = [];
      await runGoalCli(["start", "--root", root, "--goal", "G", "--plan", "docs/plan/x.md", "--session", SESSION, "--tasks", JSON.stringify([TRIAGE])], {
        operations, stdout: (line) => out.push(line), stderr: (line) => err.push(line),
      });
      assert.equal(JSON.parse(out.join("\n")).goal.planId, "docs/plan/x.md");
      await runGoalCli(["cancel", "--root", root], { operations, stdout() {}, stderr() {} });
      return err.join("\n");
    };
    assert.match(await start("- Finalized: decision-complete for implementation.\n"), /close triage-plan before the first edit: goal replan --steer none .*goal verify --task triage-plan/);
    assert.doesNotMatch(await start("- initial: decision-complete for triage; not implementation-ready\n"), /already final/);
  });
});
