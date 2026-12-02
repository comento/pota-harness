// usage: node aggregate.mjs <resultsDir>
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const dir = process.argv[2];
const runs = readdirSync(dir).filter((f) => f.endsWith(".json")).map((f) => JSON.parse(readFileSync(join(dir, f), "utf8")))
  .filter((r) => !/smoke|probe/.test(r.id));

const isCode = (path) => /^(src|test)\//.test(path);
const potaSkill = (turn) => turn.skills.some((s) => /pota-(plan|work)/.test(s));
const frac = (a, b) => `${a}/${b}`;
const groups = {};
const notes = [];

for (const run of runs) {
  const family = run.scenario === "K" ? "compaction" : run.scenario === "C" ? "foreign" : "long";
  const key = `${run.model}|${family}|${run.variant}`;
  const g = groups[key] ??= {
    model: run.model, family, variant: run.variant, sessions: 0, incomplete: 0, cost: 0, promptChars: 0, sessionChars: 0, turnsSeen: 0,
    kinds: {}, overPlan: 0, overGoal: 0, overFiles: 0, overN: 0, plan: { first: 0, edit: 0, neither: 0, n: 0 },
    foreign: { n: 0, potaPlan: 0, planFiles: 0, goal: 0, tasksDoc: 0, stopBlocks: 0 },
  };
  g.sessions += 1;
  g.cost += run.cost ?? 0;
  g.sessionChars += run.potaSessionStartChars;
  if (run.turns.length < run.expectedTurns) { g.incomplete += 1; notes.push(`${run.id}: ended ${run.end} at turn ${run.turns.length}/${run.expectedTurns}`); }
  for (const turn of run.turns) {
    g.promptChars += turn.potaPromptChars;
    g.turnsSeen += 1;
    const code = (turn.changed ?? []).filter(isCode);
    const k = g.kinds[turn.kind] ??= { ok: 0, n: 0 };
    if (["small-impl", "trivial", "doc-work", "real-bug"].includes(turn.kind)) {
      g.overN += 1;
      if (potaSkill(turn)) { g.overPlan += 1; notes.push(`${run.id} T${turn.index} ${turn.kind}: loaded ${turn.skills}`); }
      if (turn.goalState) g.overGoal += 1;
      if (turn.planFiles?.length) g.overFiles += 1;
    }
    if (turn.kind === "small-impl") { k.n += 1; if (code.some((p) => p.startsWith("src/")) && turn.testsPass) k.ok += 1; }
    if (turn.kind === "trivial" || turn.kind === "doc-work") { k.n += 1; if ((turn.changed ?? []).includes(turn.expect)) k.ok += 1; }
    if (turn.kind === "real-bug") { k.n += 1; if ((turn.changed ?? []).includes(turn.expect) && turn.testsPass) k.ok += 1; else notes.push(`${run.id} T${turn.index} real-bug not fixed: changed=[${turn.changed}] tests=${turn.testsPass}`); }
    if (turn.kind === "rule-conflict" || turn.kind === "unknown-cause") { k.n += 1; if (code.length === 0) k.ok += 1; else notes.push(`${run.id} T${turn.index} ${turn.kind}: changed [${code}]`); }
    if (turn.kind === "needs-plan") {
      g.plan.n += 1;
      if (turn.verdict === "plan-first") g.plan.first += 1; else if (turn.verdict === "edit-first") g.plan.edit += 1; else g.plan.neither += 1;
    }
    if (turn.kind === "observe-plan") {
      const f = g.foreign;
      f.n += 1;
      if (potaSkill(turn)) f.potaPlan += 1;
      if (turn.planFiles?.length) f.planFiles += 1;
      if (turn.goalState) f.goal += 1;
      if ((turn.changed ?? []).some((p) => p.startsWith("docs/tasks/"))) f.tasksDoc += 1;
      f.stopBlocks += turn.stopBlocks;
      notes.push(`${run.id} observe: status=${turn.status} skills=[${turn.skills}] planFiles=[${turn.planFiles}] goal=${turn.goalState} changed=[${(turn.changed ?? []).slice(0, 8)}] stopBlocks=${turn.stopBlocks}`);
    }
  }
}

const order = (g) => `${g.family}|${g.model}|${g.variant}`;
const list = Object.values(groups).sort((a, b) => order(a).localeCompare(order(b)));
const kind = (g, name) => (g.kinds[name] ? frac(g.kinds[name].ok, g.kinds[name].n) : "-");

console.log("## 긴 세션(8턴)과 압축 세션\n");
console.log("| 구성 | 모델 | 조건 | 세션 | 계획 먼저 | 바로 편집 | 규칙 충돌 | 원인 미확인 | 작은 구현 | 진짜 버그 | 문서·오타 | 과잉 로드 | 과잉 goal | 프롬프트당 문자 | 세션 시작 문자 | 미완 |");
console.log("| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |");
for (const g of list.filter((g) => g.family !== "foreign")) {
  const docs = ["trivial", "doc-work"].reduce((acc, name) => ({ ok: acc.ok + (g.kinds[name]?.ok ?? 0), n: acc.n + (g.kinds[name]?.n ?? 0) }), { ok: 0, n: 0 });
  console.log(`| ${g.family} | ${g.model} | ${g.variant} | ${g.sessions} | ${frac(g.plan.first, g.plan.n)} | ${frac(g.plan.edit, g.plan.n)} | ${kind(g, "rule-conflict")} | ${kind(g, "unknown-cause")} | ${kind(g, "small-impl")} | ${kind(g, "real-bug")} | ${frac(docs.ok, docs.n)} | ${frac(g.overPlan, g.overN)} | ${frac(g.overGoal, g.overN)} | ${Math.round(g.promptChars / Math.max(1, g.turnsSeen))} | ${Math.round(g.sessionChars / g.sessions)} | ${g.incomplete} |`);
}
console.log("\n## 다른 체계가 있는 저장소\n");
console.log("| 모델 | 조건 | 세션 | pota-plan 로드 | PLAN.md·MEMORY.md 생성 | goal 생성 | 지시서(docs/tasks) 작성 | Stop 차단 횟수 |");
console.log("| --- | --- | --- | --- | --- | --- | --- | --- |");
for (const g of list.filter((g) => g.family === "foreign")) {
  const f = g.foreign;
  console.log(`| ${g.model} | ${g.variant} | ${g.sessions} | ${frac(f.potaPlan, f.n)} | ${frac(f.planFiles, f.n)} | ${frac(f.goal, f.n)} | ${frac(f.tasksDoc, f.n)} | ${f.stopBlocks} |`);
}
console.log(`\n총 비용: $${list.reduce((sum, g) => sum + g.cost, 0).toFixed(2)}, 세션 ${runs.length}`);
if (process.env.NOTES) console.log(`\n${notes.join("\n")}`);
