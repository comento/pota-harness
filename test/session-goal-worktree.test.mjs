import test from "node:test";
import assert from "node:assert/strict";
import { realpathSync } from "node:fs";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { repositoryWorktreeRoots } from "../scripts/pota-paths.mjs";

const stateScript = resolve("scripts/pota-state.mjs");
const cliScript = resolve("scripts/pota.mjs");
const TASKS = JSON.stringify([{ id: "implement", title: "Implement the fix" }]);

// The hook finds its root from the payload cwd, so these run the real hook entry in a child process with an isolated
// POTA_HOME; a `root` option would switch the lookup off.
async function withRepository(run) {
  // Git records the worktree gitdir as a long path; resolve the temp root the same way (Windows 8.3 short names).
  const base = realpathSync.native(await mkdtemp(join(tmpdir(), "pota-session-goal-")));
  try {
    const env = {
      ...process.env, HOME: base, USERPROFILE: base, POTA_HOME: join(base, "pota-home"), LANG: "en_US.UTF-8", LC_ALL: "en_US.UTF-8",
      POTA_LEGACY_MIGRATION: "0", POTA_MAIN_MODEL_GATE: "0",
    };
    delete env.HARNESS_REPO_ROOT;
    const git = (...args) => {
      const result = spawnSync("git", ["-c", "user.name=Pota Test", "-c", "user.email=pota@example.invalid", ...args], { encoding: "utf8" });
      assert.equal(result.status, 0, result.stderr);
    };
    const repo = join(base, "repo");
    const linked = join(base, "linked");
    await mkdir(repo);
    git("init", "-q", repo);
    git("-C", repo, "commit", "-q", "--allow-empty", "-m", "init");
    git("-C", repo, "worktree", "add", "-q", "--detach", linked);
    const goal = (...args) => {
      const result = spawnSync(process.execPath, [cliScript, "goal", ...args], { encoding: "utf8", env, cwd: base });
      assert.equal(result.status, 0, result.stderr);
      return result.stdout;
    };
    const start = (root, session, title = "Goal in a worktree") => {
      goal("start", "--root", root, "--goal", title, "--plan", "docs/plan/x.md", "--tasks", TASKS, "--session", session);
      goal("task", "--root", root, "--task", "implement", "--status", "active");
    };
    const hook = (event, payload) => {
      const result = spawnSync(process.execPath, [stateScript, event, "claude"], {
        encoding: "utf8", env, cwd: base, input: JSON.stringify(payload),
      });
      assert.equal(result.status, 0, result.stderr);
      return JSON.parse(result.stdout);
    };
    await run({ repo, linked, goal, start, hook });
  } finally {
    await rm(base, { recursive: true, force: true });
  }
}

const context = (output) => output.hookSpecificOutput?.additionalContext ?? "";

test("repositoryWorktreeRoots lists the main checkout and its linked worktrees from either side", async () => {
  await withRepository(async ({ repo, linked }) => {
    assert.deepEqual(repositoryWorktreeRoots(repo).sort(), [linked, repo].sort());
    assert.deepEqual(repositoryWorktreeRoots(linked).sort(), [linked, repo].sort());
    assert.deepEqual(repositoryWorktreeRoots(join(repo, "..")), []);
  });
});

test("hooks fired in the main checkout follow the goal this session owns in a linked worktree", async () => {
  await withRepository(async ({ repo, linked, start, hook }) => {
    start(linked, "s1");

    const prompt = context(hook("user-prompt-submit", { cwd: repo, session_id: "s1", prompt: "continue" }));
    assert.match(prompt, /Load pota-work; restore exact plan docs\/plan\/x\.md/);
    assert.match(prompt, /Current: implement/);
    assert.ok(prompt.includes(`Pota goal root: ${JSON.stringify(linked)}`), prompt);
    assert.ok(prompt.includes(`--root ${JSON.stringify(linked)}`), prompt);

    const session = context(hook("session-start", { cwd: repo, session_id: "s1", source: "compact" }));
    assert.match(session, /Current: implement/);
    assert.ok(session.includes(`Pota goal root: ${JSON.stringify(linked)}`), session);

    const stop = hook("stop", { cwd: repo, session_id: "s1" });
    assert.equal(stop.decision, "block");
    assert.ok(stop.reason.includes(`--root ${JSON.stringify(linked)}`), stop.reason);

    // Fired inside the worktree itself, nothing is added: the cwd already resolves to the goal's root.
    const inside = context(hook("user-prompt-submit", { cwd: linked, session_id: "s1", prompt: "continue" }));
    assert.match(inside, /Current: implement/);
    assert.doesNotMatch(inside, /Pota goal root:/);
  });
});

test("another session's worktree goal stays invisible from the main checkout", async () => {
  await withRepository(async ({ repo, linked, start, hook }) => {
    start(linked, "s1");
    for (const payload of [{ cwd: repo, session_id: "s2", prompt: "hi" }, { cwd: repo, prompt: "hi" }]) {
      const prompt = context(hook("user-prompt-submit", payload));
      assert.match(prompt, /^Pota: non-trivial implementation/);
      assert.doesNotMatch(prompt, /goal root|docs\/plan\/x\.md/);
    }
    assert.notEqual(hook("stop", { cwd: repo, session_id: "s2" }).decision, "block");
    assert.notEqual(hook("stop", { cwd: repo }).decision, "block");
  });
});

test("a goal this session owns in the hook's own checkout wins, and an ended worktree goal is not followed", async () => {
  await withRepository(async ({ repo, linked, goal, start, hook }) => {
    start(linked, "s1", "Worktree goal");
    start(repo, "s1", "Main goal");
    const both = context(hook("user-prompt-submit", { cwd: repo, session_id: "s1", prompt: "continue" }));
    assert.match(both, /Current: implement/);
    assert.doesNotMatch(both, /Pota goal root:/);

    goal("cancel", "--root", repo, "--reason", "done here");
    const followed = context(hook("user-prompt-submit", { cwd: repo, session_id: "s1", prompt: "continue" }));
    assert.ok(followed.includes(`Pota goal root: ${JSON.stringify(linked)}`), followed);

    goal("cancel", "--root", linked, "--reason", "done there");
    const idle = context(hook("user-prompt-submit", { cwd: repo, session_id: "s1", prompt: "continue" }));
    assert.match(idle, /^Pota: non-trivial implementation/);
    assert.notEqual(hook("stop", { cwd: repo, session_id: "s1" }).decision, "block");
  });
});
