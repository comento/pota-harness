import test from "node:test";
import assert from "node:assert/strict";
import { goalCommandUsage } from "../scripts/pota-goal-cli.mjs";
import { handleGoalCli } from "../scripts/pota-goal.mjs";

function capture() {
  const out = [];
  return { out, io: { stdout: (line) => out.push(line), stderr: () => {} } };
}

test("goal <command> --help lists that command's options and an example instead of the common usage", async () => {
  const { out, io } = capture();
  await handleGoalCli(["goal", "verify", "--help"], io);
  assert.equal(out.length, 1);
  assert.match(out[0], /^Usage: pota goal verify /);
  for (const option of ["--task <task-id>", "--kind <kind>", "--watch <path\|path>", "--timeout-ms <ms>", "[--root PATH]", "[--quiet]"]) assert.ok(out[0].includes(option), option);
  assert.match(out[0], / -- <tool> <arg> \.\.\.\n/);
  assert.match(out[0], /Example: pota goal verify --task triage-plan --kind "planArtifact\|triageDecision"/);
});

test("every goal command has a usage line; aliases are hidden and boolean options take no value", () => {
  for (const command of ["start", "status", "ready", "stats", "task", "gate", "retry", "replan", "steer", "claim", "assign", "receipt", "verify", "finish", "pause", "resume", "block", "cancel", "complete"]) {
    assert.match(goalCommandUsage(command), new RegExp(`^Usage: pota goal ${command} `), command);
  }
  const receipt = goalCommandUsage("receipt");
  assert.ok(receipt.includes("[--exit-code <n>]"));
  assert.doesNotMatch(receipt, /--exitCode|--exit |--goalId/);
  assert.ok(goalCommandUsage("gate").includes("[--on] [--off]"));
  assert.ok(goalCommandUsage("replan").includes("--steer <correction|addition|redirect|none>"));
  assert.ok(goalCommandUsage("task").includes("[--allow-triage-gap <value>]"));
});

test("an unknown option names the options the command accepts and where to read more", async () => {
  const { io } = capture();
  await assert.rejects(
    handleGoalCli(["goal", "receipt", "--task", "triage-plan", "--evidence", "planArtifact"], io),
    (error) => {
      assert.match(error.message, /^Unknown option for receipt: --evidence\. Options: /);
      assert.match(error.message, /--kind/);
      assert.match(error.message, /\(pota goal receipt --help\)$/);
      assert.doesNotMatch(error.message, /--exitCode/);
      return true;
    },
  );
});

test("goal --help keeps the common usage and points to per-command help", async () => {
  const { out, io } = capture();
  await handleGoalCli(["goal", "--help"], io);
  assert.match(out[0], /^Usage: pota goal <start\|/);
  assert.match(out[0], /Options of one command: pota goal <command> --help\.$/);
});
