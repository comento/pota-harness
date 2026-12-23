import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

const root = resolve(".");
const read = (path) => readFile(resolve(root, path), "utf8");
const expectTokens = async (path, tokens) => {
  const text = await read(path);
  for (const token of tokens) assert.ok(text.includes(token), `${path} must contain ${token}`);
  return text;
};

const delegations = ["skills/pota-plan/delegation.md", "skills/pota-work/delegation.md"];

test("Heavy plan review: planReview evidence, verdict contract, and plan line", async () => {
  await expectTokens("skills/pota-plan/heavy-path.md", ["planReview", "VERDICT: approve", "VERDICT: reject", "Plan review:", "NOTES:", "path:line"]);
  const heavy = await readFile(new URL("../skills/pota-plan/heavy-path.md", import.meta.url), "utf8");
  const verify = heavy.split("\n").find((line) => line.includes("--kind planReview"));
  assert.match(verify, /--kind planReview --watch "docs\/plan\/<topic>\.md" -- node "<pluginRoot>\/scripts\/pota\.mjs" plan check --root "<repoRoot>"/);
  await expectTokens("skills/pota-work/heavy-path.md", ["planReview"]);
  const template = await expectTokens("templates/work-plan.md", ["Plan review"]);
  assert.ok(template.indexOf("Plan review") < template.indexOf("### Path Criteria"));
});

test("worker ESCALATE return and the orchestrator's one-tier-up handling", async () => {
  await expectTokens("claude/agents/worker.md", ["ESCALATE:"]);
  for (const path of delegations) await expectTokens(path, ["ESCALATE:", "Escalation:"]);
});

test("plan Learnings section, worker LEARNINGS report, and promotion input", async () => {
  await expectTokens("claude/agents/worker.md", ["LEARNINGS:"]);
  for (const path of delegations) await expectTokens(path, ["## Learnings", "LEARNINGS:"]);
  const template = await expectTokens("templates/work-plan.md", ["## Learnings", "## Evidence"]);
  assert.ok(template.indexOf("## Learnings") < template.indexOf("## Evidence"));
  await expectTokens("skills/pota-work/verification.md", ["## Learnings"]);
});

test("end state, waiting, closing, and rule candidates are pinned on every surface", async () => {
  await expectTokens("templates/work-plan.md", ["- End state:", "- Rule candidates:", "companion artifacts"]);
  await expectTokens("skills/pota-plan/SKILL.md", ["end the roadmap with a `deliver` task"]);
  await expectTokens("skills/pota-plan/planning-rules.md", ["ends its roadmap with a `deliver` task requiring `endState` evidence"]);
  await expectTokens("skills/pota-plan/request-brief.md", ["## End state", '"requiredEvidence":["endState"]', "The work goes exactly that far", "Companion artifacts are implicit requirements too", "is a rule candidate"]);
  await expectTokens("skills/pota-work/verification.md", ["## Waiting on External State", "take the next step in the same turn", "## End State and Closing", "Show the evidence, not only the verdict", "Promote a rule candidate"]);
  await expectTokens("skills/pota-work/SKILL.md", ["waiting on CI, end state and closing"]);
  await expectTokens("skills/pota-review/SKILL.md", ["`End state` was reached and not passed"]);
  await expectTokens("scripts/pota-goal-policy.mjs", ["Waiting on CI or another external or background job is not a reason to stop: check its state and continue."]);
});

test("memory notes may carry a Paths line", async () => {
  await expectTokens("skills/pota-memory/SKILL.md", ["Paths:", "paths-invalid"]);
});

test("model guidance names every addition", async () => {
  await expectTokens("docs/model-guidance/README.md", ["POTA_CLAIM_RECEIPT", "planReview", "ESCALATE:", "Paths:", "## Learnings"]);
});

test("defect triage: plan Quick Path, verification, and all worker bodies pin the no-change exit", async () => {
  await expectTokens("skills/pota-plan/SKILL.md", ["fix every place that breaks the same rule", "run a short script rather than guess"]);
  await expectTokens("skills/pota-work/verification.md", ["is not a completed sweep", "write and run a short throwaway script", "instead of bypassing the restriction", "when the tool is missing, build it unless project instructions forbid creating tools"]);
  for (const path of ["claude/agents/worker.md", "agents/worker.md", "skills/pota-work/roles/worker.md"]) {
    await expectTokens(path, ["fix the ones that break it inside your write scope and report the rest", "write and run a short throwaway script", "then build a small reusable tool and report it"]);
  }
  await expectTokens("skills/pota-plan/SKILL.md", ["Defect report or a factual claim in an instruction:", "Contradicted: change nothing and report the evidence.", "a single defect report qualifies", "not a guessed fix"]);
  await expectTokens("skills/pota-work/verification.md", ["when it contradicts them change nothing and report the evidence", "Doubt the claim, not the user's intent or decision"]);
  for (const path of ["claude/agents/worker.md", "agents/worker.md", "skills/pota-work/roles/worker.md"]) {
    await expectTokens(path, ["If the expected behavior, or a factual claim in the instruction, contradicts documented rules, existing tests, logs, or real data, change nothing and report the evidence."]);
  }
  await expectTokens("skills/pota-work/SKILL.md", ["goal cancel --reason <text>"]);
  await expectTokens("skills/pota-work/recovery.md", ['goal cancel --quiet --root "<repoRoot>" --reason "<why>"']);
});

test("pota-consult mode contracts are pinned across skill, request-brief, template, and capsule", async () => {
  await expectTokens("skills/pota-consult/SKILL.md", [
    "pota-consult",
    "read-only",
    "Anti-How",
    "Real-world observations",
    "Verification split",
    "Machine-verifiable",
    "Human-judged",
    "approvalGate",
    "pota-plan",
    "pota-work",
    "pota-review",
  ]);
  await expectTokens("skills/pota-plan/request-brief.md", [
    "Real-world observations",
    "Verification split",
    "approvalGate",
    "pota-consult",
  ]);
  await expectTokens("templates/work-plan.md", [
    "Real-world observations",
    "Verification split",
    "Machine-verifiable",
    "Human-judged",
  ]);
  await expectTokens("scripts/pota-state-context.mjs", ["pota-consult"]);
});

test("progress reports, omission disclosure, and UI show-before-build are pinned on every surface", async () => {
  await expectTokens("skills/pota-work/verification.md", ["## Progress Reports", "Pota progress:", "\"approvalGate\": true", "--artifact", "Evidence files:"]);
  await expectTokens("skills/pota-plan/planning-rules.md", ["## Progress Reports", "approvalGate"]);
  await expectTokens("skills/pota-plan/request-brief.md", ["never an `inferred` assumption", "Non-scope"]);
  await expectTokens("skills/pota-work/SKILL.md", ["progress reports", "tell the user what it finished"]);
  await expectTokens("templates/work-plan.md", ["only after the user was told"]);
  for (const path of ["README.md", "README.ko.md", "README.ja.md", "README.zh.md", "README.es.md", "README.fr.md", "README.de.md", "README.pt.md"]) {
    await expectTokens(path, ["Pota progress:", "--artifact"]);
  }
});

test("existing plan and memory layouts are followed, and a noticed anomaly is checked now", async () => {
  await expectTokens("skills/pota-work/verification.md", ["A path you can reproduce is not the reported cause until evidence from the report"]);
  await expectTokens("skills/pota-work/verification.md", ["Run every check the data you already hold allows", "Work the request still needs and your tools can do is not a follow-up: do it now", "Name as remaining only what needs the user's decision"]);
  await expectTokens("skills/pota-work/verification.md", ["an item whose output differs from the rest is an anomaly even when the command exits 0", "## Work Without a Test Command", "compare counts and totals on both sides"]);
  await expectTokens("skills/pota-plan/SKILL.md", ["If project instructions set a plan or memory layout, follow it: no `init`, `PLAN.md`, or `MEMORY.md`."]);
  await expectTokens("skills/pota-plan/planning-rules.md", ["## Existing Plan and Memory Layouts", "goal start --plan \"<its repository path>\"", "only when it has a `## Request Brief` section"]);
  await expectTokens("skills/pota-work/verification.md", ["## Anomalies Found While Working", "check it before the next step or the end of the turn and report what the check showed", "never ask whether to run it", "is not a finished report"]);
  for (const path of ["claude/agents/worker.md", "agents/worker.md", "skills/pota-work/roles/worker.md"]) {
    await expectTokens(path, ["An anomaly you notice while working", "check it now when your tools can and report what the check showed"]);
  }
  await expectTokens("skills/pota-review/SKILL.md", ["Reject a report that leaves an anomaly the agent noticed as unverified"]);
  await expectTokens("scripts/pota-state-context.mjs", ["Anomaly you notice mid-work: check it now, not later. User-stated rule or correction: record it in MEMORY.md.", "Never defer the check or ask whether to run it. In a repeated run, an item whose output differs from the rest is an anomaly: read its source, report the item and cause, never hand that check to the user. Work with no test: compare counts with the source and reread a sample. Before the final report, finish what the request still needs and your tools can do; name as remaining only what needs the user's decision or access you lack."]);
});

test("the state of another session, commit, or deploy is reported only from output read for the report", async () => {
  await expectTokens("skills/pota-work/verification.md", ["State what another session, a commit, a pull request, or a deploy did only from output you read for this report", "is a false report"]);
  await expectTokens("scripts/pota-state-context.mjs", ["a notice or an earlier reading is not evidence.", "알림이나 앞서 읽은 값은 근거가 아닙니다."]);
});

test("decisions, environment lessons, and the ask-before-code rule are pinned across capsule and skills", async () => {
  await expectTokens("skills/pota-work/verification.md", [
    "## Decisions and Environment Lessons", "ask once whether to proceed before the first edit", "A pinning test is itself that record", "even one the code already satisfies", "under `## Decisions` in root `MEMORY.md`",
    "reverses a decision", "Never delete or rewrite the pinning test", "under `## Environment` in the same file",
  ]);
  await expectTokens("skills/pota-plan/SKILL.md", ["no stored-format or public-API change"]);
  await expectTokens("skills/pota-memory/SKILL.md", ["`## Decisions`", "`## Environment`", "## Decisions and Environment Lessons"]);
  await expectTokens("scripts/pota-state-context.mjs", [
    "A change to a stored format or schema, a public CLI/API contract, or more than about 3 files is non-trivial.",
    "with your defaults and ask once whether to proceed; write no code until the reply", "ask outright which other programs read the file and what they need unchanged", "changes the file's existing structure least", "a pinning test is itself the record", "even one the code already meets", "under `## Decisions` in root MEMORY.md", "reverses a decision: name the record and ask first",
    "under `## Environment` in the same file", "저장 형식·스키마, 공개 CLI/API 계약, 약 3개를 넘는 파일을 바꾸는 작업은 비단순입니다.", "루트 MEMORY.md의 `## Decisions`",
  ]);
});

test("Claude 5.6 guidance: complete reports, request items in dispatches, and objections checked", async () => {
  for (const dir of ["claude/agents", "agents", "skills/pota-work/roles"]) {
    for (const role of ["worker", "designer", "explorer"]) {
      const text = await expectTokens(`${dir}/${role}.md`, ["state as fact only what your tool results show"]);
      assert.doesNotMatch(text, /Report only important/);
    }
    for (const role of ["worker", "designer"]) await expectTokens(`${dir}/${role}.md`, ["name every change you made and everything that failed, that you assumed, or that you did not read or test"]);
  }
  for (const path of delegations) await expectTokens(path, ["is a claim to check, not a rule", "It never replaces the user's approval"]);
  await expectTokens("skills/pota-work/delegation.md", ["CONTEXT: the user's own words for the items this task covers"]);
  await expectTokens("skills/pota-work/SKILL.md", ["the contract, request items, failing evidence"]);
  await expectTokens("skills/pota-work/verification.md", ["go through the request item by item, later corrections included"]);
  await expectTokens("skills/pota-work/verification.md", ["A request to build or change one thing is not a rule"]);
  await expectTokens("scripts/pota-state-context.mjs", ["not a one-time change request; even one the code already meets", "한 번의 수정 요청은 아님"]);
  await expectTokens("docs/model-guidance/claude.md", ["## Claude 5.6", "re-dispatch at a higher effort"]);
  await expectTokens("scripts/pota-state-context.mjs", ["First check each requested item, its docs and surfaces (mobile, browser, callers), follow-ups too.", "그 전에 요청 항목 하나하나와 관련 문서"]);
});
