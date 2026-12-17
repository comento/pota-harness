import assert from "node:assert/strict";
import test from "node:test";

import { overlayAgents, reduceAgents, reduceDagState, resolveAgentTasks } from "../hooks/dag-events.mjs";
import { buildDagModel, summarize } from "../hooks/dag-model.mjs";
import { cardLines, detailSections, runningRows } from "../hooks/dag-text.mjs";

const T0 = 1_000_000;
const task = (id, dependsOn = [], status = "pending", extra = {}) => ({
  id, title: `Task ${id}`, status, dependsOn, assignedAgentId: null, route: null, kind: null, effort: null, model: null,
  effectiveModel: null, requiredEvidence: ["moduleAcceptance"], evidence: [], writeScope: null, blocker: null, createdAt: T0, updatedAt: T0, ...extra,
});
const snapshot = (tasks, extra = {}) => ({
  goalId: "g", title: "Goal", planId: "p", status: "active", blocker: null, revision: 1, createdAt: T0, requiredEvidence: [], evidence: [], tasks, ...extra,
});
const agent = (id, extra = {}) => ({
  id, name: null, type: "pota:ui-designer", description: "", model: null, parentId: null, mentions: [], status: "running",
  activity: "Edit x", startedAt: T0 + 10, activityAt: T0 + 20, calls: 1, ...extra,
});
const main = agent("main", { name: "main", type: null });
const ids = ["card", "gangnam", "dashboard", "ops", "docs", "manage"];
// The observed session: six agents at work, two activations refused, and a prompt that mentions another task.
const observed = () => snapshot([
  task("foundation", [], "completed"),
  ...ids.map((id, index) => task(id, ["foundation"], index < 4 ? "active" : "pending")),
  task("integrate", ids),
]);
const six = (status = "running") => [main, ...ids.map((id) => agent(`e-${id}`, { name: id, mentions: id === "card" ? ["gangnam"] : [], status }))];
const status = (shown, id) => shown.snapshot.tasks.find((item) => item.id === id);
const card = (shown, id) => {
  const node = buildDagModel(shown.snapshot, "all").nodes.find((item) => item.id === id);
  return cardLines(node, { locale: "ko", minute: T0 + 120_010, timeline: {}, snapshot: shown.snapshot });
};

test("six agents named after their tasks are six running cards, even where the goal still says pending", () => {
  const recorded = observed();
  const before = structuredClone(recorded);
  const shown = overlayAgents(recorded, six(), {});
  assert.deepEqual(shown.agentTask, Object.fromEntries(ids.map((id) => [`e-${id}`, id])));
  assert.equal(summarize(shown.snapshot).running, 6);
  for (const id of ids) assert.equal(card(shown, id).meta, `@${id}`);
  assert.equal(card(shown, "docs").status, "실행 중 · 2분");
  assert.equal(buildDagModel(shown.snapshot, "all").edges.find((edge) => edge.to === "docs").state, "flow");
  assert.deepEqual(recorded, before, "the recorded snapshot is not touched");
});

test("agents that ended without a completion leave the card waiting for evidence, and a completion clears it", () => {
  const shown = overlayAgents(observed(), six("done"), {});
  assert.equal(summarize(shown.snapshot).running, 0);
  assert.equal(card(shown, "card").status, "작업 끝 · 증거 대기");
  const ctx = { locale: "ko", minute: 0, timeline: {}, snapshot: shown.snapshot };
  const sections = detailSections(shown.snapshot, shown.agentTask, six("done"), ctx);
  assert.deepEqual(sections.awaiting.map((item) => [item.id, item.who]), ids.map((id) => [id, `@${id}`]));
  assert.deepEqual(sections.next.map((item) => item.id), ["integrate"]);
  assert.ok(runningRows(shown.snapshot, shown.agentTask, six("done"), ctx).some((row) => row.text === "○ Task card — @card · 작업 끝 · 증거 대기"));

  const completed = snapshot([task("a", [], "completed"), task("b", [], "blocked")]);
  assert.equal(overlayAgents(completed, [agent("1", { name: "a" }), agent("2", { name: "b", status: "done" })], {}).snapshot, completed);
});

test("a paused goal is drawn as recorded", () => {
  const paused = snapshot([task("a")], { status: "paused" });
  assert.equal(overlayAgents(paused, [agent("1", { name: "a" })], {}).snapshot, paused);
});

test("a review or a lookup that only mentions a task neither starts nor ends it", () => {
  const tasks = [task("impl", [], "active"), task("verify", ["impl"]), task("extra")];
  const link = (extra) => overlayAgents(snapshot(tasks), [main, agent("r", extra)], {});
  assert.equal(link({ type: "pota:explorer", mentions: ["extra"] }).signature, "");
  assert.equal(link({ type: "Explore", description: "extra 조사" }).signature, "");
  assert.equal(link({ type: "general-purpose", mentions: ["verify"] }).signature, "", "its dependency is still open");
  assert.equal(link({ type: "general-purpose", mentions: ["impl"], status: "done" }).signature, "");
  assert.equal(link({ type: "pota:explorer", mentions: ["impl"] }).signature, "");
  assert.equal(status(link({ type: "pota:worker", mentions: ["extra"] }), "extra").status, "active");
  assert.equal(link({ type: "general-purpose", mentions: ["extra"] }).signature, "");
  assert.equal(link({ type: "general-purpose", description: "verify 관련 정책 찾기" }).signature, "", "a description alone does not pass an open dependency");
});

test("a description that starts with the id or is the title links; the longest id wins and a longer word does not match", () => {
  const tasks = [task("core"), task("core-security"), task("web", [], "pending", { title: "웹 앱 구현" })];
  const linked = (description) => resolveAgentTasks([agent("1", { description })], tasks);
  assert.deepEqual(linked("core-security 구현"), { 1: "core-security" });
  assert.deepEqual(linked("core 구현"), { 1: "core" });
  assert.deepEqual(linked("웹 앱 구현"), { 1: "web" });
  assert.deepEqual(linked("corework"), {});
});

test("only an end after the goal began and after the task was reopened counts", () => {
  const done = agent("1", { name: "a", status: "done", activityAt: T0 + 20, endedAt: T0 + 600 });
  assert.equal(overlayAgents(snapshot([task("a")], { createdAt: T0 + 700 }), [done], {}).signature, "");
  // Activated, assigned or gated late: the end still counts.
  const active = snapshot([task("a", [], "active", { updatedAt: T0 + 650 })]);
  assert.equal(status(overlayAgents(active, [done], { a: { activeAt: T0 + 650 } }), "a").agentDone, "ended");
  assert.equal(status(overlayAgents(snapshot([task("a", [], "pending", { updatedAt: T0 + 650 })]), [done], {}), "a").agentDone, "ended");
  assert.equal(overlayAgents(active, [done], { a: { reopenedAt: T0 + 640 } }).signature, "");
  // One still at work keeps it running.
  assert.equal(status(overlayAgents(active, [done, agent("2", { parentId: "1" })], {}), "a").status, "active");
});

test("a retry starts a new attempt, whether or not the pending step in between was seen", () => {
  const fold = (prev, item, now) => reduceDagState(prev, { snapshot: snapshot([item]), error: null, now });
  const first = fold(null, task("a", [], "active", { updatedAt: T0 + 1 }), 1);
  const blocked = fold(first, task("a", [], "blocked", { updatedAt: T0 + 2 }), 2);
  for (const steps of [["active"], ["pending", "active"]]) {
    let state = blocked;
    steps.forEach((value, index) => { state = fold(state, task("a", [], value, { updatedAt: T0 + 30 + index }), 3 + index); });
    assert.equal(state.timeline.a.reopenedAt, T0 + 30);
    assert.equal(state.timeline.a.activeAt, T0 + 30 + steps.length - 1);
    const old = agent("1", { name: "a", status: "done", endedAt: T0 + 20 });
    assert.equal(overlayAgents(state.snapshot, [old], state.timeline).signature, "");
  }
  assert.equal(first.timeline.a.reopenedAt, undefined);
});

test("a review that ended leaves main's task running; the recorded assignee or an implementer ends it", () => {
  const doneAs = (extra, item = {}) => overlayAgents(snapshot([task("verify", [], "active", item)]), [main, agent("r", { name: "verify", status: "done", ...extra })], {});
  assert.equal(doneAs({ type: "general-purpose" }).signature, "");
  assert.equal(doneAs({ type: "pota:worker" }).snapshot.tasks[0].agentDone, "ended");
  assert.equal(doneAs({ type: "general-purpose" }, { assignedAgentId: "verify" }).snapshot.tasks[0].agentDone, "ended");
  assert.equal(doneAs({ type: "pota:worker" }, { assignedAgentId: "someone" }).signature, "");
});

test("the card names the agent that does the work, not one that only touches the task", () => {
  const who = (agents, item) => status(overlayAgents(snapshot([task("docs", [], "active", item)]), agents, {}), "docs").assignedAgentId;
  const scout = agent("s", { name: "scout", type: "general-purpose", mentions: ["docs"] });
  assert.equal(who([scout, agent("w", { name: "w1" })], { assignedAgentId: "w1" }), "w1");
  assert.equal(who([main, scout], {}), null);
  assert.equal(who([agent("o", { name: "old1", status: "done" }), agent("abcdef123456", { description: "docs 구현" })], { assignedAgentId: "old1" }), "abcdef12");
  assert.equal(who([agent("x", { name: "find-tests", type: "Explore" })], { assignedAgentId: "gone" }), "gone");
});

test("an agent of an earlier goal links to nothing in the next one", () => {
  const old = agent("old", { name: "verify", status: "done", endedAt: T0 - 1 });
  assert.deepEqual(overlayAgents(snapshot([task("verify", [], "active")]), [main, old], {}).agentTask, { main: "verify" });
});

test("an agent that broke off is not shown as finished work, and recorded evidence leaves only the completion", () => {
  const shown = (extra, item) => card(overlayAgents(snapshot([task("a", [], "active", item)]), [agent("1", { name: "a", status: "done", ...extra })], {}), "a").status;
  assert.equal(shown({ stopped: true }), "에이전트 중단됨");
  assert.equal(shown({}, { evidence: ["moduleAcceptance"] }), "작업 끝 · 완료 처리 대기");
});

test("ends, waits and resumes keep the agent's state true", () => {
  const spawn = { type: "spawn", id: "1", name: "a", agentType: "pota:worker", description: "d", model: null, parentId: null, mentions: [], at: 1 };
  const ended = reduceAgents(reduceAgents([], spawn), { type: "done", id: "1", at: 9, stopped: true });
  assert.deepEqual([ended[0].status, ended[0].endedAt, ended[0].stopped], ["done", 9, true]);
  const waiting = reduceAgents(ended, { type: "sync", running: ["1"], waiting: ["1"] });
  assert.deepEqual([waiting[0].status, waiting[0].endedAt, waiting[0].stopped], ["running", undefined, undefined]);
  assert.equal(reduceAgents(reduceAgents([], spawn), { type: "sync", running: [], stopped: ["1"] })[0].stopped, true);
  const resumed = reduceAgents(ended, { ...spawn, name: null, agentType: null, description: "", at: 12 });
  assert.deepEqual([resumed[0].name, resumed[0].type, resumed[0].description, resumed[0].status], ["a", "pota:worker", "d", "running"]);
});

test("main is left to the one active task no subagent works on", () => {
  const tasks = [task("a", [], "active"), task("b", [], "active")];
  assert.deepEqual(resolveAgentTasks([main, agent("1", { name: "a" })], tasks), { 1: "a", main: "b" });
  assert.deepEqual(resolveAgentTasks([main, agent("1", { name: "a" })], tasks.slice(0, 1)), { 1: "a" });
});

test("a spawn keeps its type and start, and twelve workers with their reviewers all stay listed", () => {
  let list = [];
  for (let index = 0; index < 24; index += 1) {
    list = reduceAgents(list, { type: "spawn", id: `s${index}`, name: null, agentType: "pota:worker", description: "", model: null, parentId: null, mentions: [], at: index + 1 });
  }
  assert.equal(list.length, 24);
  assert.deepEqual([list[0].type, list[0].startedAt], ["pota:worker", 1]);
});
