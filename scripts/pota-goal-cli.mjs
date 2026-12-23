import { readFileSync } from "node:fs";
import { join } from "node:path";
import { currentTask } from "./pota-goal-policy.mjs";
import { memoryPromotionReminder } from "./pota-goal-history.mjs";
import { readPlanText } from "./pota-goal-steering.mjs";
import { hostSessionId, mainModelGateEnabled } from "./pota-goal-state.mjs";
import { invalidModelCeilingWarning, resolveModelCeiling } from "./pota-model-ceiling.mjs";
import { classifyModel, isBelowTier, isStrongerOrAbove } from "./pota-model-tier.mjs";
import { resolvePluginRoot, resolveRepoRoot } from "./pota-paths.mjs";

const GOAL_COMMANDS = ["start", "status", "ready", "stats", "task", "gate", "retry", "replan", "steer", "claim", "assign", "receipt", "verify", "finish", "pause", "resume", "block", "cancel", "complete"];
const GOAL_USAGE = [
  `Usage: pota goal <${GOAL_COMMANDS.join("|")}> [options] [--root PATH]`,
  "Note: --criteria (completionCriteria) is advisory and is not enforced; completion is gated only by required evidence.",
  "Request Brief: completing a triageDecision task (goal task --status completed, goal finish) needs a filled \"## Request Brief\" in a plan file; bypass with --allow-no-request-brief <reason>.",
  "Triage gate: completing a triageDecision task needs the plan's \"Selected path\" and task ids to match the goal roadmap, with a route on every remaining task; bypass with --allow-triage-gap <reason>.",
  "Steering: goal steer --kind correction --reason <text> keeps the roadmap; an addition or redirect uses goal replan. With a plan file, goal replan needs --steer <correction|addition|redirect|none> --reason <text>.",
  "Approval gate: goal gate --task <id> --on|--off [--reason <text>]; activate a gated task with goal task --status active --approve-gate.",
  "Cancel: goal cancel [--reason <text>] closes the goal and records the reason in the goal history.",
  "Retry: goal retry --task <id> returns a blocked task to pending, clears its dispatch record and receipts, and reactivates a goal that task blocking had blocked.",
  "Options of one command: pota goal <command> --help.",
].join("\n");

// Spellings kept for compatibility; help and error hints show only the canonical option.
const OPTION_ALIASES = new Set(["exitCode", "exit", "goalId", "evidencePolicy"]);
const BOOLEAN_OPTIONS = new Set(["quiet", "history", "on", "off", "approve-gate", "drop-active"]);
const OPTION_VALUES = {
  task: "<task-id>",
  kind: "<kind>",
  status: "<pending|active|completed|blocked>",
  steer: "<correction|addition|redirect|none>",
  tasks: "'<JSON array>'",
  watch: "<path|path>",
  "exit-code": "<n>",
  "timeout-ms": "<ms>",
  route: "<light|heavy>",
  scope: "<task|goal>",
};
const COMMAND_NOTES = {
  verify: [
    "Runs the argv after -- without a shell and records one receipt per kind (--kind \"a|b\") for the task.",
    "Example: pota goal verify --task triage-plan --kind \"planArtifact|triageDecision\" --watch \"docs/plan/<topic>.md\" -- grep -c \"decision-complete for implementation\" docs/plan/<topic>.md",
  ],
  receipt: ["Records a result that already ran; prefer goal verify, which runs the command and binds its output.", "Example: pota goal receipt --task <task-id> --kind moduleAcceptance --command \"npm test\" --exit-code 0"],
  task: ["--status is required; goal task status [--task <task-id>] prints a task instead.", "Example: pota goal task --task <task-id> --status completed"],
  replan: [
    "Replaces the pending tasks; completed tasks stay, and so does an active task unless the list names its id or --drop-active is given (an active planning task always stays).",
    "Example: pota goal replan --steer none --reason \"triage result\" --tasks '[{\"id\":\"api\",\"title\":\"API\",\"route\":\"light\",\"dependsOn\":[\"triage-plan\"],\"writeScope\":[\"src/api\"]}]'",
  ],
  steer: ["Records a correction that keeps the task roadmap. An addition, a redirect, or a correction after every task is completed uses goal replan --steer.", "Example: pota goal steer --kind correction --reason \"<what changed>\""],
  assign: ["Example: pota goal assign --task <task-id> --agent <agent-id> --effort medium --effort-source host-option --route light"],
};

function optionSpec(key) {
  return BOOLEAN_OPTIONS.has(key) ? `[--${key}]` : `[--${key} ${OPTION_VALUES[key] ?? "<value>"}]`;
}

function canonicalOptions(command) {
  return [...allowedOptions(command)].filter((key) => !OPTION_ALIASES.has(key));
}

export function goalCommandUsage(command) {
  const specific = canonicalOptions(command).filter((key) => key !== "root" && key !== "quiet").map(optionSpec);
  const tail = command === "verify" ? " -- <tool> <arg> ..." : "";
  return [
    `Usage: pota goal ${command} ${[...specific, "[--root PATH]", "[--quiet]"].join(" ")}${tail}`,
    ...(COMMAND_NOTES[command] ?? []),
  ].join("\n");
}

export async function runGoalCli(args, {
  stdout = console.log,
  stderr = console.error,
  defaultGoalEvidence,
  operations,
  env = process.env,
}) {
  const [firstCommand = "help", ...remaining] = args;
  const [command = "help", ...rest] = firstCommand === "goal" ? remaining : [firstCommand, ...remaining];
  // Help and version are answered before parsing options or touching state; arguments after -- are passed through.
  const leading = [command, ...rest];
  const separator = leading.indexOf("--");
  const beforeSeparator = separator === -1 ? leading : leading.slice(0, separator);
  const help = command === "help" || beforeSeparator.includes("--help");
  const version = beforeSeparator.includes("--version");
  if (help && version) throw new Error("--help and --version cannot be used together");
  if (help) {
    stdout(GOAL_COMMANDS.includes(command) ? goalCommandUsage(command) : GOAL_USAGE);
    return null;
  }
  if (version) {
    stdout(`pota ${JSON.parse(readFileSync(join(resolvePluginRoot(import.meta.url), "package.json"), "utf8")).version}`);
    return null;
  }
  if (!GOAL_COMMANDS.includes(command)) throw new Error(unknownCommandMessage(command));
  const { options, positional, passthrough } = parseArgs(rest, command);
  // Without --root, resolve the repository (HARNESS_REPO_ROOT or the nearest .git ancestor), not a subdirectory cwd.
  const root = resolveRepoRoot({ explicitRoot: options.root ?? null });
  const emit = options.quiet ? () => {} : stdout;
  // Terminal notices go to stderr only; stdout and the exit code stay those of the transition.
  const onTerminal = (record, { historyError } = {}) => {
    if (historyError) stderr(`Pota warning: goal history was not recorded: ${firstLine(historyError)}`);
    if (record?.status === "completed" && record.memoryPromotion === "missing") stderr(memoryPromotionReminder(record.planId));
  };
  const sessionId = hostSessionId(env);
  const mainModelGate = mainModelGateEnabled(env);
  const mainModelWaiver = options["allow-main-model"];
  // The bypass is not stored in goal state; stderr and the plan's Evidence are its record.
  const reportMainModelWaiver = () => {
    if (mainModelWaiver !== undefined) stderr(`Pota warning: main-model gate bypassed for goal ${command}: ${mainModelWaiver}`);
  };
  const triageGapWaiver = options["allow-triage-gap"];
  const reportTriageGapWaiver = () => {
    if (triageGapWaiver !== undefined) stderr(`Pota warning: triage gate bypassed for goal ${command}: ${triageGapWaiver}`);
  };
  const requestBriefWaiver = options["allow-no-request-brief"];
  const reportRequestBriefWaiver = () => {
    if (requestBriefWaiver !== undefined) stderr(`Pota warning: request-brief gate bypassed for goal ${command}: ${requestBriefWaiver}`);
  };
  // Read only by the gated commands (a task status change, finish, complete), once per call; an invalid value warns once.
  let ceilingSetting = null;
  const modelCeiling = () => {
    if (ceilingSetting === null) {
      ceilingSetting = resolveModelCeiling({ env, purpose: "gate" });
      if (ceilingSetting.invalid) stderr(invalidModelCeilingWarning(ceilingSetting.invalid));
    }
    return ceilingSetting.ceiling;
  };
  if (command === "start") {
    const tasks = parseTasks(options.tasks ?? positional.slice(0));
    const state = await operations.startGoal({
      root,
      goal: options.goal,
      planId: options.plan,
      tasks,
      completionCriteria: splitValues(options.criteria),
      requiredEvidence: options.requiredEvidence ? splitValues(options.requiredEvidence) : defaultGoalEvidence,
      // Without --session the host session owns the goal; an unowned goal makes every session its owner.
      ownerSessionId: options.session ?? sessionId ?? undefined,
      evidencePolicy: options.evidencePolicy ?? options["evidence-policy"] ?? "tool-bound",
    });
    emit(JSON.stringify(state));
    const planned = finalPlanTriageTask(root, state);
    if (planned) {
      stderr(`Pota: the plan is already final, so close ${planned.id} before the first edit: goal replan --steer none --reason <text> --tasks '[...]' if the roadmap or a route differs from the plan, goal verify --task ${planned.id} --kind "planArtifact|triageDecision" --watch "${state.goal.planId}" -- <check>, then goal task --task ${planned.id} --status completed. Until then the DAG stays on planning.`);
    }
    return state;
  }
  if (command === "status") {
    const state = await operations.readGoalState({ root });
    stdout(JSON.stringify(state));
    return state;
  }
  if (command === "task") {
    if (positional[0] === "status" && options.status === undefined) {
      const state = await operations.readGoalState({ root });
      if (!state) {
        stdout(JSON.stringify(null));
        return null;
      }
      const requestedTaskId = options.task ?? positional[1];
      const task = requestedTaskId === undefined
        ? state.tasks.find((candidate) => candidate.status === "active") ?? null
        : state.tasks.find((candidate) => candidate.id === requestedTaskId);
      if (requestedTaskId !== undefined && task === undefined) throw new Error(`Unknown task: ${requestedTaskId}`);
      stdout(JSON.stringify(task));
      return task;
    }
    const taskAction = taskStatusFromAction(positional[0]);
    const state = await operations.setTaskStatus({
      root,
      taskId: options.task ?? (taskAction ? positional[1] : positional[0]),
      status: options.status ?? taskAction ?? positional[1],
      blocker: options.reason,
      approveGate: Boolean(options["approve-gate"]),
      effortWaiver: options["allow-inherited-effort"],
      designWaiver: options["allow-no-design-model"],
      mainModelWaiver,
      requestBriefWaiver,
      triageGapWaiver,
      sessionId,
      mainModelGate,
      modelCeiling: modelCeiling(),
    });
    emit(JSON.stringify(state));
    const taskLine = taskProgressLine(state, options.task ?? (taskAction ? positional[1] : positional[0]));
    // Only under --quiet: without it stdout carries the state JSON and stderr stays reserved for warnings.
    if (taskLine && options.quiet) stdout(taskLine);
    reportMainModelWaiver();
    reportRequestBriefWaiver();
    reportTriageGapWaiver();
    return state;
  }
  if (command === "gate") {
    // --on과 --off의 정확한 XOR만 허용한다.
    if ((options.on !== undefined && options.off !== undefined) || Boolean(options.on) === Boolean(options.off)) {
      throw new Error("goal gate requires exactly one of --on or --off");
    }
    const state = await operations.setTaskApprovalGate({
      root,
      taskId: options.task ?? positional[0],
      enabled: Boolean(options.on),
      reason: options.reason,
      sessionId,
    });
    emit(JSON.stringify(state));
    return state;
  }
  if (command === "retry") {
    const state = await operations.retryTask({ root, taskId: options.task ?? positional[0] });
    emit(JSON.stringify(state));
    return state;
  }
  if (command === "replan") {
    let kept = [];
    const state = await operations.replanGoal({
      root,
      tasks: parseTasks(options.tasks ?? positional.slice(0)),
      steer: options.steer,
      reason: options.reason,
      dropActive: options["drop-active"] === true,
      onKept: (ids) => { kept = ids; },
    });
    if (kept.length > 0) stderr(`Pota: kept the active task ${kept.join(", ")} with its evidence, because the new list leaves it out. If the new work replaces it, replan with --drop-active.`);
    emit(JSON.stringify(state));
    return state;
  }
  if (command === "steer") {
    const entry = await operations.steerGoal({ root, kind: options.kind, reason: options.reason });
    emit(JSON.stringify(entry));
    return entry;
  }
  if (command === "claim") {
    const state = await operations.claimGoal({ root, sessionId: options.session });
    emit(JSON.stringify(state));
    return state;
  }
  if (command === "assign") {
    const state = await operations.assignTask({
      root,
      taskId: options.task ?? positional[0],
      agentId: options.agent ?? positional[1] ?? null,
      effort: options.effort,
      effortSource: options["effort-source"],
      route: options.route,
      effortWaiver: options["allow-inherited-effort"],
      kind: options.kind,
      model: options.model,
      modelSource: options["model-source"],
      designWaiver: options["allow-no-design-model"],
      effectiveModel: options["effective-model"],
      modelHost: options.host,
    });
    const task = state.tasks.find((item) => item.id === String(options.task ?? positional[0]).trim());
    if (task?.route === "heavy" && task.assignedAgentId && (!task.effort || task.effortSource === "not-applied")) {
      stderr(`Pota warning: Heavy task ${task.id} is assigned without an applied effort (effort ${task.effort ?? "none"}, source ${task.effortSource ?? "none"}); dispatch with the plan's effort and record --effort <level> --effort-source host-option.`);
    }
    // A worker-reported ID that does not contain the passed alias hints at a silent fallback; warn, never block.
    if (task?.model && task.effectiveModel && task.effectiveModel !== "unreported" && !task.effectiveModel.toLowerCase().includes(task.model.toLowerCase())) {
      const host = task.modelHost ?? null;
      const passedTier = classifyModel(task.model, host)?.tier;
      const lower = isBelowTier(classifyModel(task.effectiveModel, host)?.tier, passedTier);
      // Only a stronger-or-above passed model can be the reason to set a ceiling.
      const ceilingHint = isStrongerOrAbove(passedTier)
        ? `; if this account cannot use ${task.model}, have the user set a model ceiling (see delegation.md "Model Ceiling").`
        : ".";
      const hint = lower ? ` The host may have substituted a lower model${ceilingHint}` : "";
      stderr(`Pota warning: Task ${task.id} effective model ${task.effectiveModel} does not match the passed model ${task.model}; check the dispatch result.${hint}`);
    }
    emit(JSON.stringify(state));
    return state;
  }
  if (command === "receipt") {
    const state = await operations.recordReceipt({
      root,
      taskId: options.task ?? positional[0],
      kind: options.kind,
      scope: options.scope,
      command: options.command,
      exitCode: numberOption(options.exitCode ?? options["exit-code"] ?? options.exit),
      timestamp: options.timestamp,
      goalId: options.goalId ?? options["goal-id"],
      planId: options.plan,
    });
    emit(JSON.stringify(state));
    return state;
  }
  if (command === "verify") {
    const result = await operations.verifyAndRecord({
      root,
      taskId: options.task ?? positional[0],
      kind: splitValues(options.kind),
      scope: options.scope,
      watchPaths: splitValues(options.watch),
      artifacts: splitValues(options.artifact),
      argv: passthrough,
      timeoutMs: options["timeout-ms"] === undefined
        ? 600_000
        : positiveIntegerOption(options["timeout-ms"], "timeout-ms"),
    });
    const summaries = result.receipts.map((receipt) => ({
      id: receipt.id,
      scope: receipt.scope,
      kind: receipt.kind,
      exitCode: receipt.exitCode,
      outputDigest: receipt.outputDigest,
      workspaceFingerprint: receipt.workspaceFingerprint,
    }));
    emit(JSON.stringify(summaries.length === 1 ? summaries[0] : summaries));
    return result.state;
  }
  if (command === "finish") {
    const state = await operations.finishGoal({
      root,
      onTerminal,
      watchPaths: splitValues(options.watch),
      artifacts: splitValues(options.artifact),
      argv: passthrough,
      timeoutMs: options["timeout-ms"] === undefined
        ? 600_000
        : positiveIntegerOption(options["timeout-ms"], "timeout-ms"),
      effortWaiver: options["allow-inherited-effort"],
      mainModelWaiver,
      requestBriefWaiver,
      triageGapWaiver,
      sessionId,
      mainModelGate,
      modelCeiling: modelCeiling(),
    });
    emit(JSON.stringify({ id: state.goal.id, status: state.goal.status }));
    if (options.quiet) stdout(finishProgressLine(state));
    reportMainModelWaiver();
    reportRequestBriefWaiver();
    reportTriageGapWaiver();
    return state;
  }
  if (command === "ready") {
    const state = await operations.readGoalState({ root });
    const ids = (status) => (state ? state.tasks.filter((task) => task.status === status).map((task) => task.id) : []);
    // Gated ready tasks need the user's approval before activation, so they never appear under ready; the gated key is
    // present only when such a task exists, keeping the 2.2.x shape otherwise.
    const readyList = operations.readyTasks(state);
    const gated = readyList.filter((task) => task.approvalGate === true).map((task) => task.id);
    const ready = readyList.filter((task) => task.approvalGate !== true).map((task) => task.id);
    const summary = gated.length > 0
      ? { active: ids("active"), ready, gated, blocked: ids("blocked") }
      : { active: ids("active"), ready, blocked: ids("blocked") };
    stdout(JSON.stringify(summary));
    return summary;
  }
  if (command === "stats") {
    if (options.limit !== undefined && !options.history) throw new Error("--limit requires --history");
    if (options.history) {
      const history = await operations.goalHistoryStats({ root, limit: options.limit });
      stdout(JSON.stringify(history));
      return history;
    }
    const stats = operations.goalStats(await operations.readGoalState({ root }), root);
    stdout(JSON.stringify(stats));
    return stats;
  }
  if (["pause", "resume", "block", "cancel", "complete"].includes(command)) {
    const state = await operations.transitionGoal({
      root,
      status: { pause: "paused", resume: "active", block: "blocked", cancel: "cancelled", complete: "completed" }[command],
      blocker: options.reason,
      onTerminal,
      mainModelWaiver,
      sessionId,
      mainModelGate,
      modelCeiling: command === "complete" ? modelCeiling() : null,
    });
    emit(JSON.stringify(state));
    reportMainModelWaiver();
    return state;
  }
  throw new Error(unknownCommandMessage(command));
}

function unknownCommandMessage(command) {
  return `unknown goal command: ${command} (run pota goal --help)`;
}

function parseArgs(args, command) {
  const options = {};
  const positional = [];
  const passthrough = [];
  const booleanOptions = BOOLEAN_OPTIONS;
  const allowed = allowedOptions(command);
  const seenCanonicalOptions = new Set();
  for (let index = 0; index < args.length; index += 1) {
    const value = args[index];
    if (value === "--") {
      passthrough.push(...args.slice(index + 1));
      break;
    }
    if (!value.startsWith("--")) {
      positional.push(value);
      continue;
    }
    const option = value.slice(2);
    const equalsIndex = option.indexOf("=");
    const key = equalsIndex === -1 ? option : option.slice(0, equalsIndex);
    const inline = equalsIndex === -1 ? undefined : option.slice(equalsIndex + 1);
    if (!allowed.has(key)) {
      throw new Error(`Unknown option for ${command}: --${key}. Options: ${canonicalOptions(command).map((name) => `--${name}`).join(", ")} (pota goal ${command} --help)`);
    }
    const canonicalKey = canonicalOptionKey(key);
    if (seenCanonicalOptions.has(canonicalKey)) throw new Error(`--${canonicalKey} may only be provided once`);
    seenCanonicalOptions.add(canonicalKey);
    if (inline !== undefined) {
      if (!booleanOptions.has(key) && inline.length === 0) throw new Error(`--${key} requires a value`);
      if (booleanOptions.has(key) && !["true", "false"].includes(inline)) throw new Error(`--${key} must be true or false`);
      options[key] = booleanOptions.has(key) ? inline !== "false" : inline;
    } else if (booleanOptions.has(key)) {
      options[key] = true;
    } else {
      const next = args[index + 1];
      if (next === undefined || next === "--" || next.startsWith("--")) throw new Error(`--${key} requires a value`);
      options[key] = next;
      index += 1;
    }
  }
  return { options, positional, passthrough };
}

function canonicalOptionKey(key) {
  return {
    exitCode: "exit-code",
    exit: "exit-code",
    goalId: "goal-id",
    evidencePolicy: "evidence-policy",
  }[key] ?? key;
}

function allowedOptions(command) {
  const common = ["root", "quiet"];
  const byCommand = {
    start: ["goal", "plan", "tasks", "criteria", "requiredEvidence", "session", "evidencePolicy", "evidence-policy"],
    status: [],
    task: ["task", "status", "reason", "allow-inherited-effort", "allow-no-design-model", "allow-main-model", "allow-no-request-brief", "allow-triage-gap", "approve-gate"],
    gate: ["task", "on", "off", "reason"],
    retry: ["task"],
    replan: ["tasks", "steer", "reason", "drop-active"],
    steer: ["kind", "reason"],
    claim: ["session"],
    assign: ["task", "agent", "effort", "effort-source", "route", "allow-inherited-effort", "kind", "model", "model-source", "allow-no-design-model", "effective-model", "host"],
    receipt: ["task", "kind", "scope", "command", "exitCode", "exit-code", "exit", "timestamp", "goalId", "goal-id", "plan"],
    verify: ["task", "kind", "scope", "watch", "artifact", "timeout-ms"],
    finish: ["watch", "artifact", "timeout-ms", "allow-inherited-effort", "allow-main-model", "allow-no-request-brief", "allow-triage-gap"],
    stats: ["history", "limit"],
    ready: [],
    pause: [],
    resume: [],
    block: ["reason"],
    cancel: ["reason"],
    complete: ["allow-main-model"],
    help: [],
  };
  return new Set([...common, ...(byCommand[command] ?? [])]);
}

// The active planning task of a goal started on a plan that is already marked final.
function finalPlanTriageTask(root, state) {
  const task = state.tasks.find((item) => item.status === "active" && item.requiredEvidence.includes("triageDecision"));
  if (!task || !state.goal.planId) return null;
  const text = readPlanText(root, state.goal.planId);
  return typeof text === "string" && text.includes("decision-complete for implementation") && !text.includes("not implementation-ready") ? task : null;
}

function parseTasks(value) {
  if (Array.isArray(value)) return value;
  if (typeof value !== "string" || value.trim().length === 0) throw new Error("Provide tasks with --tasks JSON or positional task titles");
  try {
    const parsed = JSON.parse(value);
    if (!Array.isArray(parsed)) throw new Error("--tasks JSON must be an array");
    return parsed;
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
    const text = value.trim();
    if (text.startsWith("[") || text.startsWith("{")) throw new Error("--tasks JSON is not valid");
    if (!text.includes("|")) {
      const parts = text.split(",").map((item) => item.trim());
      if (parts.length >= 2 && parts.every((part) => /^[A-Za-z0-9._-]+$/.test(part))) {
        throw new Error('--tasks does not split on commas; pass a JSON array such as --tasks \'[{"id":"a","title":"A"}]\' or titles separated by |');
      }
    }
    return value.split("|").map((item) => item.trim()).filter(Boolean);
  }
}

function firstLine(error) {
  return String(error?.message ?? error).split(/\r?\n/)[0];
}

function splitValues(value) {
  if (!value) return [];
  return String(value).split("|").map((item) => item.trim()).filter(Boolean);
}

function numberOption(value) {
  if (value === undefined) return undefined;
  const result = Number(value);
  if (!Number.isInteger(result)) throw new Error("exitCode must be an integer");
  return result;
}

function positiveIntegerOption(value, label) {
  const result = Number(value);
  if (!Number.isSafeInteger(result) || result <= 0 || result > 3_600_000) {
    throw new Error(`${label} must be an integer between 1 and 3600000`);
  }
  return result;
}

function taskStatusFromAction(value) {
  return {
    start: "active",
    activate: "active",
    active: "active",
    complete: "completed",
    completed: "completed",
    block: "blocked",
    blocked: "blocked",
    pending: "pending",
  }[value] ?? null;
}

// Progress blocks make each task transition visible to the user even without the DAG panel: roadmap, what finished,
// its evidence (with attached files), and what comes next. The agent relays the block, so it carries the instruction too.
const PROGRESS_BLOCK_LIMIT = 1200;

function cleanText(value) {
  return String(value ?? "").replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, " ").replace(/\s+/g, " ").trim();
}

function clipText(text, max) {
  return text.length <= max ? text : `${text.slice(0, max - 1)}…`;
}

function progressTitle(value) {
  return clipText(cleanText(value), 40);
}

function doneCount(state) {
  return state.tasks.filter((task) => task.status === "completed").length;
}

function roadmapLine(state, focusId, nextId) {
  const tasks = state.tasks;
  const mark = (task) => ({ completed: "✓", active: "▶", blocked: "!" }[task.status] ?? "·");
  const label = (task) => `${mark(task)} ${clipText(cleanText(task.title), 24)}`;
  if (tasks.length <= 9) return `Roadmap: ${tasks.map(label).join(" → ")}`;
  const keep = new Set(tasks.flatMap((task, index) => (
    task.status === "active" || task.id === focusId || task.id === nextId ? [index] : []
  )));
  let lead = 0;
  while (lead < tasks.length && tasks[lead].status === "completed" && !keep.has(lead)) lead += 1;
  let tail = tasks.length;
  while (tail > lead && tasks[tail - 1].status === "pending" && !keep.has(tail - 1)) tail -= 1;
  const parts = [];
  if (lead > 0) parts.push(`✓ ×${lead}`);
  parts.push(...tasks.slice(lead, tail).map(label));
  if (tail < tasks.length) parts.push(`· +${tasks.length - tail}`);
  return `Roadmap: ${parts.join(" → ")}`;
}

// Tool receipts store the command with every argument quoted; the argv reads the way it was typed.
function evidenceCommand(receipt) {
  return Array.isArray(receipt.argv) && receipt.argv.length > 0 ? receipt.argv.join(" ") : receipt.command;
}

function evidenceLines(receipts) {
  const latest = new Map();
  for (const receipt of receipts) latest.set(receipt.kind, receipt);
  const evidence = latest.size === 0
    ? "Evidence: none recorded"
    : `Evidence: ${[...latest.values()].map((receipt) => `${cleanText(receipt.kind)} exit ${receipt.exitCode} — ${clipText(cleanText(evidenceCommand(receipt)), 80)}`).join("; ")}`;
  const files = [...new Set(receipts.flatMap((receipt) => (Array.isArray(receipt.artifacts) ? receipt.artifacts : [])).map(cleanText))].filter(Boolean);
  return files.length === 0 ? [evidence] : [evidence, `Evidence files: ${files.join("; ")}`];
}

// Evidence lines are clipped first when the block is too long; the closing instruction is never cut.
function assembleBlock(head, evidence, tail, instruction) {
  let lines = [...head, ...evidence, ...tail, instruction];
  let excess = lines.join("\n").length - PROGRESS_BLOCK_LIMIT;
  if (excess > 0) {
    const clipped = [...evidence];
    for (let index = clipped.length - 1; index >= 0 && excess > 0; index -= 1) {
      const target = Math.max(clipped[index].length - excess, 24);
      excess -= clipped[index].length - target;
      clipped[index] = clipText(clipped[index], target);
    }
    lines = [...head, ...clipped, ...tail, instruction];
  }
  return lines.join("\n");
}

export function taskProgressLine(state, taskId) {
  const task = state.tasks.find((item) => item.id === taskId);
  if (!task || (task.status !== "active" && task.status !== "completed")) return "";
  const head = `Pota progress: ${doneCount(state)}/${state.tasks.length} done`;
  const label = `${task.id} (${progressTitle(task.title)})`;
  if (task.status === "active") {
    return assembleBlock([head, roadmapLine(state, task.id), `Started: ${label}`], [], [], "Tell the user in one line where the work stands.");
  }
  const next = state.tasks.find((item) => item.status === "active" && item.id !== task.id)
    ?? currentTask({ ...state, tasks: state.tasks.filter((item) => item.status !== "completed") });
  const nextTask = next && next.status !== "completed" ? next : null;
  const nextLabel = nextTask ? `${nextTask.id} (${progressTitle(nextTask.title)})` : "none";
  const receipts = (state.receipts ?? []).filter((receipt) => receipt.scope === "task" && receipt.taskId === task.id);
  return assembleBlock(
    [head, roadmapLine(state, task.id, nextTask?.id), `Done: ${label}`],
    evidenceLines(receipts),
    [`Next: ${nextLabel}`],
    "Show the user this roadmap, what finished, its evidence, and what is next, in their language. Attach image evidence files to the message itself instead of only naming the path. If this task built or changed UI, show it before starting the next task.",
  );
}

export function finishProgressLine(state) {
  const total = state.tasks.length;
  const receipts = (state.receipts ?? []).filter((receipt) => receipt.scope === "goal");
  return assembleBlock(
    [`Pota progress: ${total}/${total} done`, roadmapLine(state, state.tasks.at(-1)?.id), `Goal completed: ${progressTitle(state.goal.title)}`],
    evidenceLines(receipts),
    [],
    "Show the user this roadmap, what was delivered, and its evidence, in their language. Attach image evidence files to the message itself, including any UI that was built. If the result leaves work the request still needs and your tools can do, do it before that report instead of listing it.",
  );
}
