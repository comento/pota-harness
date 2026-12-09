import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdir, mkdtemp, realpath, rm, stat, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { startGoal } from "../scripts/pota-goal.mjs";
import { runStateResult } from "../scripts/pota-state.mjs";

async function withRoot(fn, { git = true } = {}) {
  const home = await realpath(await mkdtemp(join(tmpdir(), "pota-quick-path-")));
  const root = join(home, "project");
  await mkdir(git ? join(root, ".git") : root, { recursive: true });
  const previous = process.env.POTA_HOME;
  await mkdir(join(home, "pota-home"), { recursive: true });
  process.env.POTA_HOME = join(home, "pota-home");
  try {
    await fn(root);
  } finally {
    if (previous === undefined) delete process.env.POTA_HOME; else process.env.POTA_HOME = previous;
    await rm(home, { recursive: true, force: true });
  }
}

const edit = (root, file, extra = {}, locale = "en_US") => runStateResult("post-tool-use", {
  root, locale, commentChecker: { env: { ...process.env, POTA_COMMENT_CHECKER: "off" } },
  payload: { tool_name: "Edit", tool_input: { file_path: join(root, ...file.split("/")), old_string: "a", new_string: "b" }, ...extra },
});
const context = (result) => result.hookOutput?.hookSpecificOutput?.additionalContext;

test("a goal-less session is told once when it edits more files than Quick Path covers", async () => {
  await withRoot(async (root) => {
    for (const file of ["src/a.js", "src/b.js", "src/a.js", "src/c.js"]) {
      assert.equal(context(await edit(root, file, { session_id: "s1" })), undefined, file);
    }
    const fourth = await edit(root, "src/d.js", { session_id: "s1" });
    assert.equal(
      context(fourth),
      "Pota: 4 files edited in this session with no plan. Quick Path covers about 3: load pota-plan and create the plan and goal before further edits, or tell the user why this stays on Quick Path.",
    );
    assert.equal(fourth.message, context(fourth));
    assert.equal(context(await edit(root, "src/e.js", { session_id: "s1" })), undefined, "once per session");
    assert.equal(context(await edit(root, "src/a.js", { session_id: "s2" })), undefined, "a new session starts its own count");
  });
});

test("the Quick Path notice has a Korean form within 240 characters", async () => {
  await withRoot(async (root) => {
    let last;
    for (const file of ["a.js", "b.js", "c.js", "d.js"]) last = await edit(root, file, { session_id: "ko" }, "ko_KR");
    assert.match(context(last), /^Pota: 이 세션은 계획 없이 파일 4개를 고쳤습니다\. Quick Path는 약 3개까지입니다\./);
    assert.ok(context(last).length <= 240, String(context(last).length));
  });
});

test("plan and memory files, subagents, sessions without an id, and non-repositories are not counted", async () => {
  await withRoot(async (root) => {
    for (const file of ["docs/plan/x.md", "docs/memory/y.md", "MEMORY.md", "PLAN.md", "src/a.js", "src/b.js", "src/c.js"]) {
      assert.equal(context(await edit(root, file, { session_id: "s1" })), undefined, file);
    }
    for (const file of ["a.js", "b.js", "c.js", "d.js", "e.js"]) {
      assert.equal(context(await edit(root, file, { session_id: "sub", agent_id: "worker-1" })), undefined, `subagent ${file}`);
      assert.equal(context(await edit(root, file)), undefined, `no session ${file}`);
    }
  });
  await withRoot(async (root) => {
    for (const file of ["a.js", "b.js", "c.js", "d.js", "e.js"]) {
      assert.equal(context(await edit(root, file, { session_id: "s1" })), undefined, `outside a repository ${file}`);
    }
  }, { git: false });
});

test("a session with a goal is not told to plan", async () => {
  await withRoot(async (root) => {
    await startGoal({ root, goal: "g", planId: "docs/plan/x.md", ownerSessionId: "s1", tasks: [{ id: "t1", title: "t" }] });
    for (const file of ["a.js", "b.js", "c.js", "d.js", "e.js"]) {
      assert.doesNotMatch(context(await edit(root, file, { session_id: "s1" })) ?? "", /Quick Path/, file);
    }
  });
});

async function withGitRoot(fn) {
  await withRoot(async (root) => {
    await rm(join(root, ".git"), { recursive: true, force: true });
    const git = (...args) => spawnSync("git", ["-C", root, ...args], { encoding: "utf8" });
    if (git("init", "-q").status !== 0) return fn(null);
    const transcript = join(root, "..", "transcript.jsonl");
    await writeFile(transcript, "");
    const started = (await stat(transcript)).birthtimeMs;
    const write = async (file, offsetMs) => {
      await mkdir(join(root, file, ".."), { recursive: true });
      await writeFile(join(root, file), "x\n");
      const when = new Date(started + offsetMs);
      await utimes(join(root, file), when, when);
    };
    await fn(root, { transcript, write });
  });
}

const prompt = (root, extra = {}) => runStateResult("user-prompt-submit", { root, locale: "en_US", payload: extra });

test("files changed through shell commands are counted from git at the next prompt, once", async (t) => {
  await withGitRoot(async (root, tools) => {
    if (!root) return t.skip("git is not available");
    const { transcript, write } = tools;
    const idle = context(await prompt(root, { session_id: "s1", transcript_path: transcript }));
    assert.doesNotMatch(idle, /Quick Path/);
    for (const file of ["old/a.js", "old/b.js", "old/c.js", "old/d.js"]) await write(file, -60_000);
    assert.equal(context(await prompt(root, { session_id: "s1", transcript_path: transcript })), idle, "files older than the session");
    for (const file of ["a.js", "b.js", "c.js", "MEMORY.md", "docs/plan/x.md"]) await write(file, 5_000);
    assert.equal(context(await prompt(root, { session_id: "s1", transcript_path: transcript })), idle, "three files and plan or memory files");
    await write("d.js", 5_000);
    assert.equal(context(await prompt(root, { session_id: "s1" })), idle, "no transcript path");
    const told = context(await prompt(root, { session_id: "s1", transcript_path: transcript }));
    assert.equal(told, `${idle}\nPota: 4 files edited in this session with no plan. Quick Path covers about 3: load pota-plan and create the plan and goal before further edits, or tell the user why this stays on Quick Path.`);
    assert.equal(context(await prompt(root, { session_id: "s1", transcript_path: transcript })), idle, "once per session");
  });
});

test("an edit-tool call adds the files git reports to its own path", async (t) => {
  await withGitRoot(async (root, tools) => {
    if (!root) return t.skip("git is not available");
    const { transcript, write } = tools;
    for (const file of ["a.js", "b.js", "c.js"]) await write(file, 5_000);
    assert.match(context(await edit(root, "src/d.js", { session_id: "s1", transcript_path: transcript })), /^Pota: 4 files edited in this session with no plan\./);
  });
});
