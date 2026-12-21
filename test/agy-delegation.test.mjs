import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { lstatSync, readFileSync, readdirSync, statSync } from "node:fs";
import { chmod, mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { AGY_ALLOW_RULE, AGY_UI_ONLY_RULE, agyDelegation, agyDispatchBlock } from "../scripts/pota-agy-delegation.mjs";
import { runStateResult } from "../scripts/pota-state.mjs";

const windows = process.platform === "win32";

async function withHome(operation) {
  const temp = await mkdtemp(join(tmpdir(), "pota-agy-"));
  try {
    const bin = join(temp, "bin");
    const claude = join(temp, "claude");
    const project = join(temp, "project");
    for (const path of [bin, claude, project]) await mkdir(path);
    await writeFile(join(bin, windows ? "agy.cmd" : "agy"), "", { mode: 0o755 });
    const env = { ...process.env, PATH: bin, HOME: temp, USERPROFILE: temp, CLAUDE_CONFIG_DIR: claude, CLAUDE_PROJECT_DIR: project, POTA_HOME: join(temp, "pota") };
    delete env.Path;
    const pota = (...args) => spawnSync(process.execPath, [resolve("scripts/pota.mjs"), "agy", ...args], { env, cwd: project, encoding: "utf8" });
    const settings = join(claude, "settings.json");
    await operation({ temp, env, bin, claude, project, pota, settings, status: () => agyDelegation(env, project).status });
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
}

const dispatch = (prompt = "TASK: card", type = "pota:designer") => ({ tool_name: "Agent", tool_input: { subagent_type: type, prompt } });

test("allow adds only the README sentence and keeps every other value, the order, the indentation, and the file mode", async () => {
  await withHome(async ({ pota, settings, status, claude }) => {
    const before = { z: 1, permissions: { allow: ["Bash(ls)"] }, autoMode: { soft_deny: ["$defaults"], environment: ["x"] }, a: ["한글"] };
    await writeFile(settings, `${JSON.stringify(before, null, 4)}\n`);
    await chmod(settings, 0o600);
    assert.equal(status(), "ask");
    const result = pota("allow");
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /^agy delegation: allowed \(added to autoMode\.allow in /);
    const text = readFileSync(settings, "utf8");
    assert.equal(text, `${JSON.stringify({ ...before, autoMode: { ...before.autoMode, allow: ["$defaults", AGY_ALLOW_RULE] } }, null, 4)}\n`);
    if (!windows) assert.equal(statSync(settings).mode & 0o777, 0o600);
    assert.equal(status(), "allowed");
    assert.match(pota("allow").stdout, /already in autoMode\.allow/);
    assert.equal(readFileSync(settings, "utf8"), text);
    assert.deepEqual(readdirSync(claude), ["settings.json"], "no temporary file is left");
  });
});

test("allow creates missing settings and appends to the user's own list without adding $defaults", async () => {
  await withHome(async ({ pota, settings }) => {
    assert.equal(pota("allow").status, 0);
    assert.deepEqual(JSON.parse(readFileSync(settings, "utf8")), { autoMode: { allow: ["$defaults", AGY_ALLOW_RULE] } });
    await writeFile(settings, "");
    assert.equal(pota("allow").status, 0, "Claude Code starts with an empty file too");
    await writeFile(settings, '\uFEFF{"a": "\\u00e9\\/"}');
    assert.equal(pota("allow").status, 0);
    assert.match(readFileSync(settings, "utf8"), /^\uFEFF\{/);
    assert.match(pota("status").stdout, /allowed/);
    await writeFile(settings, JSON.stringify({ autoMode: { allow: ["mine"] } }));
    assert.equal(pota("allow").status, 0);
    assert.deepEqual(JSON.parse(readFileSync(settings, "utf8")).autoMode.allow, ["mine", AGY_ALLOW_RULE]);
  });
});

test("a refusal stays when allow cannot write the settings", { skip: windows || process.getuid?.() === 0 }, async () => {
  await withHome(async ({ pota, claude, settings, status }) => {
    await writeFile(settings, "{}");
    assert.equal(pota("decline").status, 0);
    await chmod(claude, 0o500);
    try {
      assert.equal(pota("allow").status, 1);
      assert.equal(status(), "declined");
    } finally {
      await chmod(claude, 0o700);
    }
    assert.equal(pota("allow").status, 0);
    assert.equal(status(), "allowed");
  });
});

test("allow leaves settings it cannot read safely untouched", async () => {
  await withHome(async ({ pota, settings, status }) => {
    for (const text of ["{ // comment\n}", '{"a": 12345678901234567890}', '{"a": {"x": 1}, "a": 2}', '{"b": 1, "7": 2}', "[]", '{"autoMode": []}', '{"autoMode": null}', '{"autoMode": {"allow": "agy"}}']) {
      await writeFile(settings, text);
      const result = pota("allow");
      assert.equal(result.status, 1, text);
      assert.match(result.stderr, /^pota agy: .*nothing was changed/, text);
      assert.equal(readFileSync(settings, "utf8"), text);
      assert.equal(status(), "ask");
    }
  });
});

test("allow writes through a symlinked settings file", { skip: windows }, async () => {
  await withHome(async ({ temp, pota, settings, status }) => {
    const target = join(temp, "dotfiles.json");
    await symlink(target, settings);
    assert.match(pota("allow").stderr, /links to a missing file; nothing was changed/);
    assert.ok(lstatSync(settings).isSymbolicLink());
    await writeFile(target, "{}\n");
    assert.equal(pota("allow").status, 0);
    assert.ok(lstatSync(settings).isSymbolicLink());
    assert.deepEqual(JSON.parse(readFileSync(target, "utf8")).autoMode.allow, ["$defaults", AGY_ALLOW_RULE]);
    assert.equal(status(), "allowed");
  });
});

test("decline is remembered, outranks a setting, never edits settings, and allow takes it back", async () => {
  await withHome(async ({ pota, settings, status }) => {
    assert.match(pota("decline").stdout, /^agy delegation: declined/);
    assert.equal(status(), "declined");
    assert.throws(() => statSync(settings), { code: "ENOENT" });
    assert.equal(pota("allow").status, 0);
    assert.equal(status(), "allowed");
    const text = readFileSync(settings, "utf8");
    assert.equal(pota("decline").status, 0);
    assert.equal(status(), "declined");
    assert.equal(readFileSync(settings, "utf8"), text);
    assert.match(pota("allow").stdout, /already in/);
    assert.equal(status(), "allowed");
  });
});

test("status needs a rule that covers agy -p, and usage errors exit 2", async () => {
  await withHome(async ({ pota, settings, status, bin }) => {
    for (const [rule, expected] of [["Bash(agy -p *)", "allowed"], ["Bash(agy *)", "allowed"], ["Bash(agy:*)", "allowed"], ["Bash(agy models)", "ask"], ["Bash(agy)", "ask"]]) {
      await writeFile(settings, JSON.stringify({ permissions: { allow: [rule] } }));
      assert.equal(status(), expected, rule);
    }
    for (const rule of ["Running `agy plugin install` and `agy models` is routine.", "Anything except sending files through agy"]) {
      await writeFile(settings, JSON.stringify({ autoMode: { allow: [rule] } }));
      assert.equal(status(), "ask", rule);
    }
    assert.match(pota().stdout, /^agy delegation: ask \(/);
    assert.equal(pota("--help").stdout, "Usage: pota agy status | allow | decline\n");
    for (const args of [["bogus"], ["allow", "extra"]]) assert.equal(pota(...args).status, 2);
    await rm(bin, { recursive: true });
    assert.match(pota("status").stdout, /^agy delegation: unavailable/);
  });
});

test("the hook stops a designer dispatch until the user has decided, and only that", async () => {
  await withHome(async ({ env, project, pota, bin }) => {
    const block = (payload) => agyDispatchBlock(payload, { env, cwd: project });
    const reason = block(dispatch());
    for (const needle of ["Nothing was dispatched", "sent to Google Gemini", "Only after an explicit yes", "agy allow", "agy decline", "AGY: unavailable (not approved)", "do not retry"]) {
      assert.ok(reason.includes(needle), needle);
    }
    const auto = block({ ...dispatch(), permission_mode: "auto" });
    assert.match(auto, /never run the allow command yourself.*for the user to run if they agree: node ".*pota\.mjs" agy allow/);
    assert.doesNotMatch(auto, /Only after an explicit yes run/);
    assert.equal(block(dispatch("CONTEXT: AGY: unavailable (not approved)")), null);
    assert.ok(block(dispatch("CONTEXT: AGY: available")), "a working agy is not the user's approval");
    assert.equal(block(dispatch("CONTEXT: shared\nAGY: unavailable (not approved)")), null);
    for (const prompt of ["CONTEXT: AGY: available\nMUST DO: if refused, write 'AGY: unavailable' in the report", "AGY: available\nAGY: unavailable (x)"]) {
      assert.ok(block(dispatch(prompt)), prompt);
    }
    for (const type of ["Pota:Designer", "pota:ui-designer", "pota:ui_designer", "Pota:UI Designer", "pota:uidesigner"]) assert.ok(block(dispatch("x", type)), type);
    for (const type of ["pota:worker", "designer", "other:designer", "pota:web-designer", undefined]) assert.equal(block(dispatch("x", type ?? null)), null, String(type));
    for (const payload of [undefined, {}, { tool_name: "Bash", tool_input: { subagent_type: "pota:designer" } }]) assert.equal(block(payload), null);

    pota("decline");
    assert.match(block(dispatch()), /declined.*AGY: unavailable \(declined by the user\).*Do not ask again/s);
    assert.equal(block(dispatch("AGY: unavailable (declined by the user)")), null);
    pota("allow");
    assert.equal(block(dispatch()), null);

    pota("decline");
    await rm(bin, { recursive: true });
    assert.equal(block(dispatch()), null, "without agy there is nothing to approve");
  });
});

test("an approval from before 2.18.0 covers UI edits only: the user is asked again and allow replaces the sentence", async () => {
  await withHome(async ({ env, project, pota, settings, status }) => {
    assert.equal(AGY_UI_ONLY_RULE, "Delegating UI edits in the working repository to Google Gemini with `agy -p` in `--mode accept-edits` is routine and approved. This does not cover files holding credentials, keys, or personal data, or `--dangerously-skip-permissions`.");
    await writeFile(settings, JSON.stringify({ autoMode: { allow: ["first", AGY_UI_ONLY_RULE, "last"] } }));
    assert.equal(status(), "ask");
    assert.match(pota("status").stdout, /approved for UI edits only/);
    assert.match(agyDispatchBlock(dispatch(), { env, cwd: project }), /the user has approved UI edits only\. Nothing was dispatched[\s\S]*except bitmap images, which it cannot make/);
    assert.equal(pota("allow").status, 0);
    assert.deepEqual(JSON.parse(readFileSync(settings, "utf8")).autoMode.allow, ["first", AGY_ALLOW_RULE, "last"]);
    assert.equal(status(), "allowed");
    await writeFile(settings, JSON.stringify({ permissions: { allow: ["Bash(agy -p *)"] }, autoMode: { allow: [AGY_UI_ONLY_RULE] } }));
    assert.equal(status(), "allowed", "a rule for the command itself has no such limit");
  });
});

test("the agy call itself is stopped inside designer, whatever dispatched it", async () => {
  await withHome(async ({ env, project, pota, bin }) => {
    const call = (command = "agy -p 'x' --mode accept-edits", agent_type = "pota:designer") => agyDispatchBlock({ tool_name: "Bash", agent_type, tool_input: { command } }, { env, cwd: project });
    assert.match(call(), /has not approved.*Nothing was sent.*host's model.*report those as `Image needed:`/);
    assert.equal(call("agy models"), null);
    assert.equal(call("agy -p x", "pota:worker"), null);
    assert.equal(agyDispatchBlock({ tool_name: "Bash", tool_input: { command: "agy -p x" } }, { env, cwd: project }), null, "the user's own main-session call");
    pota("allow");
    assert.equal(call(), null);
    pota("decline");
    assert.match(call(), /the user declined/);
    assert.match(pota("status").stdout, /still in Claude Code settings: autoMode\.allow/);
    await rm(bin, { recursive: true });
    assert.ok(call(), "an agy only the shell can find is still checked");
  });
});

test("the pre-tool-use event denies through hook JSON and is silent otherwise", async () => {
  await withHome(async ({ env, project }) => {
    const run = (payload) => runStateResult("pre-tool-use", { root: project, payload: { cwd: project, ...payload }, mainModel: { env } });
    const denied = (await run(dispatch())).hookOutput.hookSpecificOutput;
    assert.equal(denied.hookEventName, "PreToolUse");
    assert.equal(denied.permissionDecision, "deny");
    assert.match(denied.permissionDecisionReason, /the user has not decided/);
    assert.deepEqual((await run(dispatch("x", "pota:worker"))).hookOutput, {});
    const cli = spawnSync(process.execPath, [resolve("scripts/pota-state.mjs"), "pre-tool-use", "claude"], { env, cwd: project, input: JSON.stringify({ cwd: project, ...dispatch() }), encoding: "utf8" });
    assert.equal(JSON.parse(cli.stdout).hookSpecificOutput.permissionDecision, "deny");
  });
});
