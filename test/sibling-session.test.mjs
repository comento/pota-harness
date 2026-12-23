import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdir, mkdtemp, realpath, rm, stat, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { startGoal } from "../scripts/pota-goal.mjs";
import { runStateResult } from "../scripts/pota-state.mjs";

const user = (text) => JSON.stringify({ type: "user", message: { role: "user", content: text } });
const assistant = (stopReason, block = { type: "text", text: "ok" }) => JSON.stringify({ type: "assistant", message: { role: "assistant", stop_reason: stopReason, content: [block] } });
const toolResult = JSON.stringify({ type: "user", message: { role: "user", content: [{ type: "tool_result", content: "x" }] } });
const at = (line, when) => JSON.stringify({ ...JSON.parse(line), timestamp: when.toISOString() });
const finished = (request) => [user(request), assistant("end_turn")].join("\n");
const cutOff = (request) => [user("<command-name>/x</command-name>"), user(request), assistant("tool_use", { type: "tool_use", name: "Bash", input: {} }), toolResult].join("\n");

async function withCheckout(fn) {
  const home = await realpath(await mkdtemp(join(tmpdir(), "pota-sibling-")));
  const root = join(home, "project");
  const sessions = join(home, "sessions");
  await mkdir(root, { recursive: true });
  await mkdir(sessions, { recursive: true });
  await mkdir(join(home, "pota-home"), { recursive: true });
  const previous = process.env.POTA_HOME;
  process.env.POTA_HOME = join(home, "pota-home");
  try {
    if (spawnSync("git", ["-C", root, "init", "-q"]).status !== 0) return await fn(null);
    const own = join(sessions, "own.jsonl");
    await writeFile(own, "");
    const started = (await stat(own)).birthtimeMs;
    const sibling = async (name, text, offsetMs) => {
      await writeFile(join(sessions, name), text);
      const when = new Date(started + offsetMs);
      await utimes(join(sessions, name), when, when);
    };
    const run = (event, extra = {}) => runStateResult(event, {
      root, locale: "en_US", commentChecker: { env: { ...process.env, POTA_COMMENT_CHECKER: "off" } },
      payload: { session_id: "s1", transcript_path: own, ...extra },
    });
    await fn({ root, sessions, started, sibling, run });
  } finally {
    if (previous === undefined) delete process.env.POTA_HOME; else process.env.POTA_HOME = previous;
    await rm(home, { recursive: true, force: true });
  }
}

const context = (result) => result.hookOutput?.hookSpecificOutput?.additionalContext ?? "";
const STOPPED = /\nPota: the previous session in this checkout stopped mid-turn with no plan and left changes\. Its request: "Add a currency setting to ledger\.cfg" If you are asked to continue or finish earlier work, this is that work: /;
const PEER = 'Pota: another session is working in this checkout now. Its request: "Show amounts with a thousands separator" A commit already in git log may be its work: read it before you say what that session has or has not done. Its edits can change code yours calls: before the final report, re-read what your change depends on and run the full tests again; do not undo its changes.';
const ENDED = 'Pota: another session in this checkout ended its turn after this session began. Its request: "Show amounts with a thousands separator" Its changes may already be committed or deployed: read git log and git status before you say anything about them, re-read what your change depends on, and run the full tests again before the final report; do not undo its changes.';

test("session start carries the request of a previous session that stopped mid-turn and left changes", async (t) => {
  await withCheckout(async (checkout) => {
    if (!checkout) return t.skip("git is not available");
    const { root, sibling, run } = checkout;
    const baseline = context(await run("session-start"));
    await sibling("older.jsonl", finished("Add a merge command"), -120_000);
    await sibling("cut.jsonl", cutOff("Add a currency   setting\nto ledger.cfg"), -60_000);
    assert.equal(context(await run("session-start")), baseline, "a clean tree has nothing to continue");
    await writeFile(join(root, "a.py"), "x\n");
    assert.match(context(await run("session-start")), STOPPED);
    assert.equal(context(await run("user-prompt-submit")).includes("previous session"), false, "session start only");
    assert.equal(context(await run("session-start", { transcript_path: undefined })), baseline, "no transcript path");
    await sibling("done.jsonl", finished("Add an export command"), -30_000);
    assert.equal(context(await run("session-start")), baseline, "the newest session ended its turn");
  });
});

test("an old cut-off session and a session with a goal to restore are left alone", async (t) => {
  await withCheckout(async (checkout) => {
    if (!checkout) return t.skip("git is not available");
    const { root, sibling, run } = checkout;
    await writeFile(join(root, "a.py"), "x\n");
    await sibling("cut.jsonl", cutOff("Add a currency setting to ledger.cfg"), -25 * 60 * 60 * 1000);
    assert.doesNotMatch(context(await run("session-start")), /previous session/);
    await sibling("cut.jsonl", cutOff("Add a currency setting to ledger.cfg"), -60_000);
    assert.match(context(await run("session-start")), STOPPED);
    await startGoal({ root, goal: "g", planId: "p", tasks: [{ id: "t", title: "T" }], ownerSessionId: "s1" });
    assert.doesNotMatch(context(await run("session-start")), /previous session/);
  });
});

test("a session written to after this one began is announced once, with its request", async (t) => {
  await withCheckout(async (checkout) => {
    if (!checkout) return t.skip("git is not available");
    const { sibling, run } = checkout;
    await sibling("before.jsonl", finished("Add a merge command"), -60_000);
    const idle = context(await run("user-prompt-submit"));
    assert.doesNotMatch(idle, /another session/);
    await sibling("peer.jsonl", cutOff("Show amounts with a thousands separator"), 5_000);
    assert.equal(context(await run("user-prompt-submit")), `${idle}\n${PEER}`);
    assert.equal(context(await run("user-prompt-submit")), idle, "once per session");
    assert.equal(context(await run("user-prompt-submit", { session_id: "s2" })), `${idle}\n${PEER}`, "another session is told too");
    assert.equal(context(await run("user-prompt-submit", { session_id: "s3", agent_id: "a1" })), idle, "subagents are not told");
  });
});

test("an edit-tool call also announces the other session, and unreadable transcripts say nothing", async (t) => {
  await withCheckout(async (checkout) => {
    if (!checkout) return t.skip("git is not available");
    const { root, sibling, run } = checkout;
    const edit = { tool_name: "Edit", tool_input: { file_path: join(root, "a.py"), old_string: "a", new_string: "b" } };
    await sibling("codex.jsonl", '{"type":"session_meta"}\nnot json\n{"type":"response_item","payload":{}}', 5_000);
    assert.equal(context(await run("post-tool-use", edit)), "");
    await sibling("peer.jsonl", cutOff("Show amounts with a thousands separator"), 6_000);
    assert.equal(context(await run("post-tool-use", edit)), PEER);
  });
});

test("a shell command typed with the ! prefix is never quoted as the other session's request", async (t) => {
  await withCheckout(async (checkout) => {
    if (!checkout) return t.skip("git is not available");
    const { sibling, run } = checkout;
    const idle = context(await run("user-prompt-submit"));
    const shell = [user("<bash-input>node tool.mjs --color</bash-input>"), user("<bash-stdout>ok</bash-stdout><bash-stderr></bash-stderr>"), assistant("end_turn")].join("\n");
    await sibling("shell.jsonl", shell, 5_000);
    assert.equal(context(await run("user-prompt-submit")), idle, "bash mode input is not a request");
    await sibling("bang.jsonl", [user("! node tool.mjs --color"), user("  !ls"), assistant("end_turn")].join("\n"), 6_000);
    assert.equal(context(await run("user-prompt-submit")), idle, "a prompt that is only a ! command is not a request");
    await sibling("later.jsonl", [user("! node tool.mjs --color"), user("Show amounts with a thousands separator")].join("\n"), 7_000);
    assert.equal(context(await run("user-prompt-submit")), `${idle}\n${PEER}`, "the first typed request after it is used");
  });
});

test("a session whose turn ended is never called working, and one that ended before this session began is not announced", async (t) => {
  await withCheckout(async (checkout) => {
    if (!checkout) return t.skip("git is not available");
    const { started, sibling, run } = checkout;
    const idle = context(await run("user-prompt-submit"));
    const request = "Show amounts with a thousands separator";
    const turn = (offsetMs) => [at(user(request), new Date(started + offsetMs - 1_000)), at(assistant("end_turn"), new Date(started + offsetMs))].join("\n");
    // The host rewrites a transcript's trailing metadata long after its last turn.
    await sibling("peer.jsonl", turn(-480_000), 600_000);
    assert.equal(context(await run("user-prompt-submit")), idle, "its last turn ended before this session began");
    await sibling("peer.jsonl", turn(5_000), 600_000);
    assert.equal(context(await run("user-prompt-submit")), `${idle}\n${ENDED}`);
    assert.equal(context(await run("user-prompt-submit")), idle, "once");
  });
});

test("a peer announced as working is announced once more when its turn ends", async (t) => {
  await withCheckout(async (checkout) => {
    if (!checkout) return t.skip("git is not available");
    const { sibling, run } = checkout;
    const idle = context(await run("user-prompt-submit"));
    await sibling("peer.jsonl", cutOff("Show amounts with a thousands separator"), 5_000);
    assert.equal(context(await run("user-prompt-submit")), `${idle}\n${PEER}`);
    await sibling("peer.jsonl", finished("Show amounts with a thousands separator"), 9_000);
    assert.equal(context(await run("user-prompt-submit")), `${idle}\n${ENDED}`);
    await sibling("peer.jsonl", cutOff("Show amounts with a thousands separator"), 12_000);
    assert.equal(context(await run("user-prompt-submit")), idle, "each state once per session");
  });
});

test("sessions that take turns in one checkout do not repeat each other's one-time notices", async (t) => {
  await withCheckout(async (checkout) => {
    if (!checkout) return t.skip("git is not available");
    const { root, sibling, run } = checkout;
    const idle = context(await run("user-prompt-submit"));
    await sibling("peer.jsonl", cutOff("Show amounts with a thousands separator"), 5_000);
    for (const session_id of ["s1", "s2"]) assert.equal(context(await run("user-prompt-submit", { session_id })), `${idle}\n${PEER}`);
    for (const session_id of ["s1", "s2"]) assert.equal(context(await run("user-prompt-submit", { session_id })), idle, session_id);
    const edit = (name, session_id) => run("post-tool-use", { session_id, tool_name: "Edit", tool_input: { file_path: join(root, name), old_string: "a", new_string: "b" } });
    for (const name of ["a.py", "b.py", "c.py"]) for (const session_id of ["s1", "s2"]) assert.doesNotMatch(context(await edit(name, session_id)), /Quick Path/);
    for (const session_id of ["s1", "s2"]) assert.match(context(await edit("d.py", session_id)), /4 files edited in this session with no plan/, session_id);
    for (const session_id of ["s1", "s2"]) assert.doesNotMatch(context(await edit("e.py", session_id)), /Quick Path/, session_id);
  });
});
