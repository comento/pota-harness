import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { startGoal } from "../scripts/pota-goal.mjs";
import { runStateResult } from "../scripts/pota-state.mjs";

async function withGoal(run, tasks = [{ id: "triage-plan", title: "Triage" }, { id: "implement", title: "Implement" }]) {
  const root = await mkdtemp(join(tmpdir(), "pota-steer-capsule-"));
  const stateHome = `${root}-home`;
  const previous = process.env.POTA_HOME;
  process.env.POTA_HOME = stateHome;
  try {
    await startGoal({ root, goal: "G", planId: "docs/plan/steer.md", evidencePolicy: "declared", ownerSessionId: "S1", tasks });
    await run(root);
  } finally {
    if (previous === undefined) delete process.env.POTA_HOME;
    else process.env.POTA_HOME = previous;
    await rm(root, { recursive: true, force: true });
    await rm(stateHome, { recursive: true, force: true });
  }
}

const capsule = async (root, prompt, locale = "en-US") => (await runStateResult("user-prompt-submit", {
  root, locale, payload: { session_id: "S1", cwd: root, ...(prompt === undefined ? {} : { prompt }) },
})).hookOutput.hookSpecificOutput.additionalContext;

test("a prompt the user typed tells the model to record a steer before resuming", async () => {
  await withGoal(async (root) => {
    const en = await capsule(root, "작업이 완료되면 develop pr 머지 후 main pr 머지까지 해줘");
    assert.match(en, /If this steers scope, an assumption, or the end state, first log S<n> in the plan and run goal steer or goal replan --steer\. After that or a side question, resume triage-plan to final review/);
    assert.ok(en.length <= 700, String(en.length));
    const ko = await capsule(root, "main은 하지 마", "ko-KR");
    assert.match(ko, /조향\(범위·가정·end state 변경\)이면 먼저 plan의 Steering log S<n>에 적고 goal steer나 goal replan --steer로 기록하세요/);
    assert.ok(ko.length <= 700, String(ko.length));
  });
});

test("task notifications, subagent hand-backs, and other sessions' messages carry no steer or resume sentence; pasted markup and bang text are the user's", async () => {
  await withGoal(async (root) => {
    for (const prompt of [
      "<task-notification>\n<task-id>a1</task-id>\n</task-notification>",
      "<agent-message from=\"search-worker\">\nreport\n</agent-message>",
      "  <command-name>/dag</command-name>",
      "Another Claude session sent a message:\n<agent-message from=\"w\">x</agent-message>",
    ]) {
      const text = await capsule(root, prompt);
      assert.match(text, /Current: triage-plan \(Triage\)/, prompt);
      assert.doesNotMatch(text, /goal steer|side question|resume triage-plan/i, prompt);
    }
    for (const prompt of ["<div>이걸로 바꿔줘</div>", "!! main까지 머지해줘"]) assert.match(await capsule(root, prompt), /goal steer or goal replan --steer/, prompt);
  });
});

test("a payload without prompt text keeps the plain resume sentence", async () => {
  await withGoal(async (root) => {
    for (const prompt of [undefined, "", "   "]) {
      const text = await capsule(root, prompt);
      assert.match(text, /After a side question or steer, resume triage-plan, then advance remaining tasks to final review unless asked to pause, stop, or switch\.$/);
      assert.doesNotMatch(text, /goal steer/);
    }
  });
});

test("the steer sentence shortens and then falls back to the plain sentence to stay within the capsule budget", async () => {
  const long = (n) => "x".repeat(n);
  for (const size of [8, 24, 40, 56, 62]) {
    const tasks = Array.from({ length: 4 }, (_, index) => ({ id: `${long(size)}-${index}`, title: long(80) }));
    await withGoal(async (root) => {
      for (const locale of ["en-US", "ko-KR"]) {
        // Ids of about 40 characters already pass the budget with the plain sentence; the steer forms never add to that.
        const plain = await capsule(root, undefined, locale);
        const text = await capsule(root, "change the scope", locale);
        assert.ok(text.length <= Math.max(700, plain.length), `${locale} ${size}: ${text.length}`);
        assert.match(text, /resume|재개/, `${locale} ${size}`);
        // Short ids leave room for a steer form; ids of 40 characters leave none and the plain sentence returns.
        if (size === 8) assert.match(text, /goal steer/, `${locale} ${size}`);
        if (size === 40 && locale === "en-US") assert.equal(text, plain, `${locale} ${size}`);
      }
    }, tasks);
  }
});
