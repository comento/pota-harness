#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { realpathSync } from "node:fs";
import { readdir, readFile, stat } from "node:fs/promises";
import { basename, dirname, isAbsolute, join, relative, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  appendNotice, contextResult, foreignSessionContextResult, goalRootLine, mainModelLine, mainModelNotice,
  modelCeilingInvalidNotice, modelCeilingLine, prependContext,
} from "./pota-state-context.mjs";
import { continuationReason, detectCompletionClaim, detectUnverifiedLeftover, stopAllowedMessage, stopHookOutput } from "./pota-state-hook.mjs";
import { assertCanBeActive } from "./pota-goal-state-validation.mjs";
import { initializeProject } from "./pota-state-init.mjs";
import { evaluateStop, inFlightAgentTasks, isGoalOwnedBySession, reconcileWorktreeState } from "./pota-goal.mjs";
import {
  mainModelGateEnabled, readGoalState, readHookGuard, readSessionGuard, readStopGuard, syncMainModelRecord, writeHookGuard,
  writeSessionGuard, writeStopGuard,
} from "./pota-goal-state.mjs";
import { NO_MODEL_CEILING, resolveModelCeiling } from "./pota-model-ceiling.mjs";
import { classifyModel, effectiveTier, isBelowTier, MODEL_TIER_BY_HOST } from "./pota-model-tier.mjs";
import { isModelUnavailableError, recordModelFallback } from "./pota-model-fallback.mjs";
import { agyDispatchBlock } from "./pota-agy-delegation.mjs";
import { hookIndexSnapshot, notesForPath } from "./pota-index.mjs";
import {
  discoverRepositoryRoot, potaHome, repositoryId, repositoryWorktreeRoots, resolvePluginRoot,
  resolveRepoRoot, worktreeId,
} from "./pota-paths.mjs";
import { recordActiveWorkspace } from "./pota-dag-workspaces.mjs";
import { migrationNoticeLine, sessionStartMigration } from "./pota-legacy-migration.mjs";
import { checkPostToolUse, extractCheckRequests } from "./pota-comment-checker.mjs";
import { sessionStartPluginAutoUpdate, updateNoticeLine } from "./pota-plugin-auto-update.mjs";

const recoverableGoalStatuses = new Set(["active", "paused", "blocked"]);
const HOOK_HOSTS = new Set(["claude", "codex"]);
// Declared above the CLI block: that block awaits during module evaluation, so a later const would still be in its TDZ.
const MEMORY_PATHS_GUARD_MAX = 64;
// Quick Path covers about 3 files (skills/pota-plan/SKILL.md); the guard stops counting one past the limit.
const QUICK_PATH_FILE_LIMIT = 3;
const QUICK_PATH_GIT_TIMEOUT_MS = 1500;
const QUICK_PATH_GIT_ENTRIES = 512;
// A host task list is usually finer than the goal roadmap, so one step without a goal change is normal.
const LIST_SYNC_NOTICE_AT = new Set([2, 4]);
const DISPATCH_SYNC_GUARD_MAX = 64;
const SIBLING_SCAN = 5;
const SIBLING_MAX_BYTES = 8 * 1024 * 1024;
const SIBLING_REQUEST_CHARS = 300;
const SIBLING_UNFINISHED_WINDOW_MS = 24 * 60 * 60 * 1000;

// Host hooks call `pota-state.mjs <event> <host>`. A run without a known host (a manual run, an older hook file) still
// gets its capsule but never starts the legacy migration or the comment-checker download.
if (isCliEntry()) {
  const event = process.argv[2] ?? "manual";
  const host = HOOK_HOSTS.has(process.argv[3]) ? process.argv[3] : "unknown";
  const payload = await readHookInput();
  // Only SessionStart (the capsule line) and a prompt that carries a model (the main-model floor) read the setting.
  const readsCeiling = event === "session-start" || (event === "user-prompt-submit" && payload?.model !== undefined);
  const options = {
    payload,
    host,
    commentChecker: { autoFetch: host !== "unknown" },
    autoUpdate: { enabled: host !== "unknown" },
  };
  if (readsCeiling) options.modelCeiling = resolveModelCeiling();
  const receiptOff = process.env.POTA_CLAIM_RECEIPT;
  if (typeof receiptOff === "string" && ["0", "false", "off", "no"].includes(receiptOff.trim().toLowerCase())) {
    options.claimReceipt = { enabled: false };
  }
  const result = isHookEvent(event)
    ? await runStateResult(event, options).catch((error) => hookFailureResult(event, error))
    : await runStateResult(event, options);
  if (isHookEvent(event)) {
    console.log(JSON.stringify(result.hookOutput ?? {}));
  } else {
    console.log(result.message);
  }
  if (result.status !== 0) process.exitCode = result.status;
}

export async function runState(event = "manual", options = {}) {
  return (await runStateResult(event, options)).message;
}

export async function runStateResult(event = "manual", {
  root,
  locale = localeValue(),
  payload,
  // claude | codex | antigravity selects the legacy-migration host; the default never starts a migration.
  host = "unknown",
  migration = {},
  commentChecker = {},
  autoUpdate = {},
  mainModel = {},
  // The library default never reads the environment, so a developer's ceiling cannot leak into in-process callers.
  modelCeiling = NO_MODEL_CEILING,
  // Same principle: the library default never reads POTA_CLAIM_RECEIPT; the CLI entry passes it in.
  claimReceipt = {},
} = {}) {
  let resolvedRoot = resolveRoot(root, payload);
  const ko = locale.toLowerCase().startsWith("ko");

  if (event === "manual" || event === "init") {
    await initializeProject(resolvedRoot, ko);
    return {
      status: 0,
      message: ko
        ? "Pota가 MEMORY.md, PLAN.md, docs/memory, docs/plan을 초기화했습니다."
        : "Pota initialized MEMORY.md, PLAN.md, docs/memory, and docs/plan.",
    };
  }

  if (event === "session-start" || event === "user-prompt-submit") {
    if (host === "codex") {
      // Codex 훅도 공용 워크스페이스 레지스트리에 활성 저장소를 비간섭 기록한다(process.cwd() 폴백 금지).
      const workspaceCandidate = typeof root === "string" && root.trim().length > 0
        ? root
        : (typeof payload?.cwd === "string" && payload.cwd.trim().length > 0 ? payload.cwd : null);
      if (workspaceCandidate) {
        await recordActiveWorkspace({
          workspacePath: workspaceCandidate,
          conversationId: payload?.session_id ?? null,
          env: migration?.env ?? commentChecker?.env ?? process.env,
          now: migration?.now ?? new Date(),
        }).catch(() => {});
      }
    }
    const goalRoot = await sessionGoalRoot(resolvedRoot, payload, !root);
    const context = await promptContextResult(event, { ko, resolvedRoot: goalRoot, payload, discovered: !root });
    const rooted = goalRoot === resolvedRoot ? context : appendContext(context, goalRootLine({ ko, root: goalRoot }));
    // Files changed through shell commands never reach PostToolUse, so the next prompt counts them from git.
    const quickPath = event === "user-prompt-submit"
      ? await quickPathNotice({ ko, resolvedRoot, goalRoot, payload, edited: false }).catch(() => null)
      : null;
    const sibling = await siblingNotice({ ko, event, resolvedRoot, goalRoot, payload, now: mainModel.now }).catch(() => null);
    const located = [quickPath, sibling].reduce((result, line) => (line ? appendContext(result, line) : result), rooted);
    const ceilinged = event === "session-start" ? withModelCeiling(located, { ko, setting: modelCeiling }) : located;
    const result = await withObservedMainModel(ceilinged, {
      ko, event, resolvedRoot: goalRoot, payload, now: mainModel.now, env: mainModel.env,
      floor: effectiveTier("stronger", modelCeiling?.ceiling ?? null),
    });
    if (event !== "session-start") return result;
    const withNotice = withMigrationNotice(result, ko, { ...migration, host });
    return withPluginAutoUpdateNotice(withNotice, ko, pluginAutoUpdateOptions(migration, autoUpdate, host));
  }

  // Claude Code only: the one place that can stop a dispatch before anything reaches Gemini. A failure here never blocks.
  if (event === "pre-tool-use") {
    let reason = null;
    try { reason = agyDispatchBlock(payload, { env: mainModel.env ?? process.env, cwd: resolvedRoot }); } catch {}
    return {
      status: 0,
      message: reason ?? "",
      hookOutput: reason
        ? { hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: reason } }
        : {},
    };
  }

  if (event === "post-tool-use-failure") return modelFallbackResult({ ko, payload, host, now: mainModel.now, env: mainModel.env });

  if (event === "post-tool-use") {
    // A subagent dispatch is not an edit: it only feeds the checks that the goal shows what was dispatched.
    if (isDispatchTool(payload)) {
      const dispatchRoot = await sessionGoalRoot(resolvedRoot, payload, !root);
      const drift = await triageDriftNotice({ ko, goalRoot: dispatchRoot, payload }).catch(() => null);
      const behind = drift ?? await dispatchSyncNotice({ ko, goalRoot: dispatchRoot, payload }).catch(() => null);
      return withMemoryNotice({ status: 0, message: "", hookOutput: {} }, behind);
    }
    // A host task-list update is not an edit either: it shows that work moved on, which the goal should show too.
    if (isTaskListTool(payload)) {
      const listRoot = await sessionGoalRoot(resolvedRoot, payload, !root);
      const lag = await listSyncNotice({ ko, goalRoot: listRoot, payload }).catch(() => null);
      return withMemoryNotice({ status: 0, message: "", hookOutput: {} }, lag);
    }
    const comments = await checkPostToolUse(payload, commentCheckerOptions(migration, commentChecker)).catch(() => null);
    // Unreadable goal state keeps its failure result, except that findings for the edit still reach the model.
    const goalRoot = await sessionGoalRoot(resolvedRoot, payload, !root);
    const reminder = await postToolUseReminder({ ko, resolvedRoot: goalRoot, payload }).catch((error) => {
      if (comments?.reason) return { status: 0, message: "", hookOutput: {} };
      throw error;
    });
    const notice = await memoryPathsNotice({ ko, resolvedRoot, payload }).catch(() => null);
    const quickPath = await quickPathNotice({ ko, resolvedRoot, goalRoot, payload }).catch(() => null);
    const sibling = await siblingNotice({ ko, event, resolvedRoot, goalRoot, payload }).catch(() => null);
    const drift = await triageDriftNotice({ ko, goalRoot, payload }).catch(() => null);
    return withCommentFindings(withMemoryNotice(withMemoryNotice(withMemoryNotice(withMemoryNotice(reminder, notice), quickPath), sibling), drift), comments);
  }

  if (event === "stop" || event === "subagent-stop") {
    const cwdRoot = resolvedRoot;
    resolvedRoot = await sessionGoalRoot(cwdRoot, payload, !root);
    const { state } = await reconcileWorktreeState({ root: resolvedRoot });
    if (!isGoalOwnedBySession(state, payload?.session_id)) return { status: 0, message: "", hookOutput: {} };
    const gate = evaluateStop(state, {
      subagent: event === "subagent-stop",
      agentId: payload?.agent_id,
    });
    // The completion notice of a background agent arrives only after the turn ends, so blocking here would make the
    // session poll or spin. Nothing is written: the next stop without background work is judged as before.
    const waiting = gate.block && event === "stop" ? inFlightAgentTasks(payload) : 0;
    // Implementation that began while the planning task is still open leaves the roadmap behind the work, and the
    // waiting notice below reaches only the user. Block once so the model closes triage before it waits.
    const drift = waiting > 0 ? await pendingTriageDrift(resolvedRoot, state, payload) : null;
    if (drift) gate.reason = triageDriftStopReason(state, drift.task, waiting);
    if (waiting > 0 && !drift) {
      const message = ko
        ? `Pota 종료 게이트: 백그라운드 에이전트 작업 ${waiting}개를 기다리는 중입니다. 목표 "${state.goal.title}"는 아직 active이며 결과가 돌아오면 이어집니다.`
        : `Pota stop gate: waiting on ${waiting} background agent task${waiting === 1 ? "" : "s"}; goal "${state.goal.title}" is still active and resumes when it reports back.`;
      return { status: 0, message, hookOutput: { continue: true, systemMessage: message } };
    }
    // A goal nobody owns blocks each session once per revision; the repeat is allowed so an unrelated session can end.
    const unownedSession = gate.block && event === "stop" ? unownedStopSession(state, payload) : null;
    if (unownedSession && await alreadyBlockedUnowned(resolvedRoot, state, unownedSession)) {
      return {
        status: 0,
        message: ko
          ? "Pota 종료 게이트: 소유자가 없는 목표를 이 세션에 이미 안내했으므로 종료를 허용합니다."
          : "Pota stop gate: this session was already told about the ownerless goal; allowing stop.",
        hookOutput: { continue: true },
      };
    }
    if (gate.block && resolvedRoot !== cwdRoot) gate.reason = `${gate.reason} ${goalRootLine({ ko: false, root: resolvedRoot })}`;
    const progressed = gate.block ? await recordStopProgress(resolvedRoot, state, event, payload) : false;
    if (unownedSession) {
      await recordUnownedBlock(resolvedRoot, state, unownedSession);
      gate.reason = `${gate.reason}${unownedClaimSentence(unownedSession)}`;
    }
    const claim = gate.block && claimReceipt.enabled !== false && typeof payload?.last_assistant_message === "string"
      ? detectCompletionClaim(payload.last_assistant_message)
      : null;
    const unverified = gate.block && claimReceipt.enabled !== false && typeof payload?.last_assistant_message === "string"
      ? detectUnverifiedLeftover(payload.last_assistant_message)
      : null;
    const hookOutput = stopHookOutput(gate, payload, { progressed, claim, unverified });
    // The one drift block is spent only when it reached the model; a no-progress repeat that was let through keeps it.
    if (drift && hookOutput.decision === "block") await writeHookGuard(resolvedRoot, "drift", { ...drift.guard, stopBlocked: true });
    return {
      status: 0,
      message: gate.block ? continuationReason(gate.reason, payload, { progressed, claim, unverified }) : stopAllowedMessage({ ko, state, event }),
      hookOutput,
    };
  }

  return {
    status: 0,
    message: ko ? "Pota: 지원하지 않는 상태 이벤트를 건너뛰었습니다." : "Pota: skipped an unsupported state event.",
  };
}

// A session can run its goal in another checkout of the repository than the one its hooks fire in (goal start
// --root <worktree> from the main checkout). Without this the capsule, the reminder, and the stop gate all read the
// hook's own checkout, find nothing, and the goal stops advancing unnoticed. Only a goal this session owns counts,
// and one in the hook's own checkout wins. Goal-free repositories stop at the missing state directory.
async function sessionGoalRoot(resolvedRoot, payload, discovered) {
  const sessionId = payload?.session_id;
  if (!discovered || typeof sessionId !== "string" || sessionId.length === 0) return resolvedRoot;
  try {
    const recorded = new Set(await readdir(join(potaHome(), "projects", repositoryId(resolvedRoot), "worktrees")));
    const owned = (state, id) => recoverableGoalStatuses.has(state?.goal?.status)
      && state.goal.ownerSessionId === sessionId && state.goal.worktreeId === id;
    const here = worktreeId(resolvedRoot);
    if (recorded.has(here) && owned(await readGoalState({ root: resolvedRoot }), here)) return resolvedRoot;
    let found = null;
    for (const candidate of repositoryWorktreeRoots(resolvedRoot)) {
      const id = worktreeId(candidate);
      if (id === here || !recorded.has(id)) continue;
      const state = await readGoalState({ root: candidate }).catch(() => null);
      if (!owned(state, id)) continue;
      const updatedAt = String(state.goal.updatedAt ?? "");
      if (found === null || updatedAt > found.updatedAt) found = { root: candidate, updatedAt };
    }
    return found?.root ?? resolvedRoot;
  } catch {
    // Unreadable state in the hook's own checkout is reported by the caller's normal read.
    return resolvedRoot;
  }
}


function plainText(value, max) {
  return String(value ?? "").replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, " ").slice(0, max);
}

function plainName(value) {
  return plainText(value, 80);
}

function isDispatchTool(payload) {
  return typeof payload?.tool_name === "string" && /^(agent|task)$/i.test(payload.tool_name);
}

function isTaskListTool(payload) {
  return typeof payload?.tool_name === "string" && /^(mcp__ccd_turn__update_plan|TodoWrite|TaskUpdate)$/.test(payload.tool_name);
}

// How many steps are finished after this task-list call, given how many were before. A call that resends the whole
// list states the total, so rewording it or restoring it after compaction is not progress.
function finishedSteps(payload, before) {
  const input = payload?.tool_input;
  if (input === null || typeof input !== "object") return before;
  const items = input.items ?? input.todos;
  if (Array.isArray(items)) return items.filter((item) => item?.status === "completed").length;
  if (Array.isArray(input.done) && input.done.length > 0) return before + input.done.length;
  return input.advance === true || input.status === "completed" ? before + 1 : before;
}

// The active task that still requires triageDecision evidence, when this session owns an active goal.
function openTriageTask(state, payload) {
  if (state?.goal?.status !== "active" || !isGoalOwnedBySession(state, payload?.session_id)) return null;
  return state.tasks.find((task) => task.status === "active" && task.requiredEvidence.includes("triageDecision")) ?? null;
}

// Plan and memory documents of this repository, plus anything outside it (scratch files, host memory, plan-mode
// notes): none of that is implementation.
function isPlanningPath(filePath, planId, goalRoot) {
  const rel = relative(goalRoot, filePath);
  if (rel === "" || rel.startsWith("..") || isAbsolute(rel)) return true;
  const path = rel.split(sep).join("/");
  const plan = typeof planId === "string" ? planId.split(sep).join("/") : "";
  return /(^|\/)docs\/(plan|memory)\//.test(path) || /(^|\/)(PLAN|MEMORY)\.md$/.test(path)
    || (plan.length > 0 && (path === plan || path.endsWith(`/${plan}`)));
}

// The agent types that implement a task; general-purpose agents also review and look things up.
function implementerType(payload) {
  const type = payload?.tool_input?.subagent_type;
  return typeof type === "string" ? type.trim().match(/(?:^|:)(worker|(?:ui-)?designer)$/i)?.[1].toLowerCase() ?? null : null;
}

// What in this tool call is implementation rather than planning: an implementer dispatch or an edit outside plan and
// memory documents. Explorer dispatches and plan edits belong to triage.
function implementationSignal(payload, planId, goalRoot) {
  if (isDispatchTool(payload)) {
    const type = implementerType(payload);
    return type ? { kind: "dispatch", type } : null;
  }
  const edited = extractCheckRequests(payload).map((request) => request.filePath).find((path) => !isPlanningPath(path, planId, goalRoot));
  return edited ? { kind: "edit", file: edited.split(sep).pop() } : null;
}

// Implementation started while the planning task is still the current one: the goal roadmap (and the DAG panel that
// draws it) falls behind the work until the next blocked Stop. Say so once per goal, task, and session.
async function triageDriftNotice({ ko, goalRoot, payload, signalOf = implementationSignal }) {
  if (payload?.agent_id) return null;
  const { state } = await reconcileWorktreeState({ root: goalRoot });
  const task = openTriageTask(state, payload);
  if (!task) return null;
  const signal = await signalOf(payload, state.goal.planId, goalRoot, state);
  if (!signal) return null;
  const guard = { goalId: state.goal.id, taskId: task.id, sessionId: payload?.session_id ?? null };
  const previous = await readHookGuard(goalRoot, "drift");
  if (previous?.goalId === guard.goalId && previous?.taskId === guard.taskId && previous?.sessionId === guard.sessionId) return null;
  await writeHookGuard(goalRoot, "drift", guard);
  const id = plainName(task.id);
  const what = signal.kind === "dispatch"
    ? (ko ? `${signal.type}를 dispatch했습니다` : `a ${signal.type} was dispatched`)
    : (ko ? `${plainName(signal.file)}을(를) 수정했습니다` : `${plainName(signal.file)} was edited`);
  return ko
    ? `Pota: 현재 task는 아직 ${id}(계획)인데 ${what}. 계획이 확정됐다면 지금 goal replan --steer none --reason <text> --tasks '[...]'로 로드맵을 계획과 맞추고, goal verify --task ${id} --kind "planArtifact|triageDecision" -- <check>로 증거를 기록한 뒤 goal task --task ${id} --status completed로 닫으세요. triage가 끝나지 않았다면 구현 전에 끝내세요.`
    : `Pota: the current task is still ${id} (planning), but ${what}. If the plan is final, do this now: goal replan --steer none --reason <text> --tasks '[...]' so the roadmap matches the plan, goal verify --task ${id} --kind "planArtifact|triageDecision" -- <check>, then goal task --task ${id} --status completed. If triage is not done, finish it before implementing.`;
}

// An agent was dispatched for a task the goal does not show as under way, or shows with nobody on it. Name the
// commands, and why the goal would refuse them now: a refused activation is otherwise easy to leave behind. Said once
// per task and recorded state; while the planning task is open, the triage notice above covers it.
async function dispatchSyncNotice({ ko, goalRoot, payload }) {
  if (payload?.agent_id) return null;
  const { state } = await reconcileWorktreeState({ root: goalRoot });
  if (state?.goal?.status !== "active" || !isGoalOwnedBySession(state, payload?.session_id) || openTriageTask(state, payload)) return null;
  // Loaded here only: every other hook event runs without the panel's modules.
  const { dispatchedTask, extractTaskMentions } = await import("../hooks/dag-events.mjs");
  const input = payload?.tool_input ?? {};
  const text = (value) => (typeof value === "string" ? value : "");
  const agent = { name: text(input.name) || null, type: text(input.subagent_type) || null, description: text(input.description) };
  const isImplementer = implementerType(payload) !== null;
  const mentions = isImplementer ? extractTaskMentions(`${text(input.prompt)}\n${agent.description}`, state.tasks.map((item) => item.id)) : [];
  const named = dispatchedTask(agent, state.tasks);
  const taskId = named?.sure ? named.taskId : mentions.length === 1 ? mentions[0] : undefined;
  const task = state.tasks.find((item) => item.id === taskId);
  if (!task || task.status === "completed" || (task.status === "active" && task.assignedAgentId)) return null;
  // A review or a lookup of the task main works on is not its assignee, unless the task itself is a review or a design.
  const assignable = isImplementer || task.kind === "review" || task.kind === "design";
  if (task.status === "active" && !assignable) return null;
  const key = { goalId: state.goal.id, sessionId: payload?.session_id ?? null };
  const previous = await readHookGuard(goalRoot, "dispatch-sync");
  const told = previous?.goalId === key.goalId && previous?.sessionId === key.sessionId && Array.isArray(previous.told) ? previous.told : [];
  const entry = `${task.id}:${task.status}`;
  if (told.includes(entry)) return null;
  await writeHookGuard(goalRoot, "dispatch-sync", { ...key, told: [...told, entry].slice(-DISPATCH_SYNC_GUARD_MAX) });
  const id = plainName(task.id);
  const started = [payload?.tool_response?.agentId, agent.name].find((value) => typeof value === "string" && /^[\w.-]{1,64}$/.test(value));
  const assign = `goal assign --task ${id} --agent ${started ?? "<agent-id>"}`;
  if (task.status === "active") {
    return ko
      ? `Pota: ${id}의 에이전트를 dispatch했지만 goal에 담당자가 없습니다. ${assign}로 기록하세요(effort·model 기록도 함께).`
      : `Pota: an agent was dispatched for ${id}, but the goal has nobody assigned to it. Record it: ${assign} (with its effort and model).`;
  }
  let refusal = null;
  try {
    if (task.approvalGate === true) throw new Error(`Task ${id} has a manual approval gate`);
    assertCanBeActive(state.tasks, task, state.tasks.filter((item) => item.status === "active"));
  } catch (error) {
    refusal = plainText(error instanceof Error ? error.message : error, 400);
  }
  const activate = `goal task --task ${id} --status active`;
  if (ko) {
    return `Pota: ${id}의 에이전트를 dispatch했지만 goal에서는 아직 ${task.status}입니다. ${refusal
      ? `지금은 활성화가 거부됩니다(${refusal}). 그 원인을 먼저 해결한 뒤`
      : "지금"} ${activate}${assignable ? `와 ${assign}를` : "를"} 실행하세요.`;
  }
  return `Pota: an agent was dispatched for ${id}, but the goal still has it ${task.status}. ${refusal
    ? `Activation would be refused now (${refusal}); clear that first, then run`
    : "Run"} ${activate}${assignable ? ` and ${assign}` : ""}.`;
}

// Files written through shell commands never reach PostToolUse, so a task-list step looks them up in git: a changed
// file outside plan and memory documents whose last write is after the goal began.
async function shellEditSignal(_payload, planId, goalRoot, state) {
  const since = Date.parse(state.goal.createdAt);
  if (!Number.isFinite(since)) return null;
  const changed = await filesChangedSince(goalRoot, since);
  const edited = changed.find((path) => !isPlanningPath(join(goalRoot, path), planId, goalRoot));
  return edited ? { kind: "edit", file: edited.split("/").pop() } : null;
}

// The agent moved its host task list on while the goal stayed where it was. In a long turn no Stop or prompt says so,
// and a session that edits only through the shell never reaches the edit hooks. Counted per goal revision: any goal
// command that changes state starts the count again.
async function listSyncNotice({ ko, goalRoot, payload }) {
  if (payload?.agent_id) return null;
  const { state } = await reconcileWorktreeState({ root: goalRoot });
  if (state?.goal?.status !== "active" || !isGoalOwnedBySession(state, payload?.session_id)) return null;
  const task = state.tasks.find((item) => item.status === "active");
  if (!task) return null;
  const key = { goalId: state.goal.id, revision: state.revision, sessionId: payload?.session_id ?? null };
  const previous = await readHookGuard(goalRoot, "list-sync");
  const sameList = previous?.goalId === key.goalId && previous?.sessionId === key.sessionId;
  const before = sameList && Number.isInteger(previous.done) ? previous.done : 0;
  const done = finishedSteps(payload, before);
  if (done === before) return null;
  const counted = sameList && previous.revision === key.revision && Number.isInteger(previous.count) ? previous.count : 0;
  const count = done > before ? counted + 1 : counted;
  await writeHookGuard(goalRoot, "list-sync", { ...key, count, done });
  if (done < before) return null;
  const drift = await triageDriftNotice({ ko, goalRoot, payload, signalOf: shellEditSignal });
  if (drift) return drift;
  if (!LIST_SYNC_NOTICE_AT.has(count)) return null;
  const id = plainName(task.id);
  const title = plainName(task.title);
  return ko
    ? `Pota: 작업 목록은 ${count}번 진행됐지만 goal은 그대로 ${id} (${title})입니다. 사용자가 보는 DAG는 goal만 그립니다. 이 task가 끝났다면 지금 goal verify --task ${id} --kind "<kind>" -- <check>로 증거를 기록하고 goal task --task ${id} --status completed로 닫으세요. 아직 진행 중이면 계속하세요.`
    : `Pota: the task list moved on ${count} times while the goal stayed at ${id} (${title}). The DAG the user watches draws only the goal. If this task is done, record its evidence now (goal verify --task ${id} --kind "<kind>" -- <check>) and close it (goal task --task ${id} --status completed). If it is still in progress, carry on.`;
}

// The drift this session was told about and has not acted on: the same goal and planning task are still open and
// no Stop was blocked for it yet.
async function pendingTriageDrift(goalRoot, state, payload) {
  const task = openTriageTask(state, payload);
  if (!task) return null;
  const guard = await readHookGuard(goalRoot, "drift");
  if (guard?.goalId !== state.goal.id || guard?.taskId !== task.id || guard?.sessionId !== (payload?.session_id ?? null) || guard.stopBlocked === true) return null;
  return { task, guard };
}

function triageDriftStopReason(state, task, waiting) {
  const id = plainName(task.id);
  return `Pota goal "${state.goal.title}": implementation has started, but the current task is still ${id} (planning), so the goal roadmap is behind the work. Before waiting on the ${waiting} background agent task${waiting === 1 ? "" : "s"}: make the roadmap match the plan (goal replan --steer none --reason <text> --tasks '[...]'), record ${id}'s evidence (goal verify --task ${id} --kind "planArtifact|triageDecision" -- <check>), and complete it (goal task --task ${id} --status completed). Then end the turn; the agents report back on their own.`;
}

async function postToolUseReminder({ ko, resolvedRoot, payload }) {
  // Only remind while an owned goal is active: an unconditional reminder after every edit accumulates in the
  // conversation prefix, raising cached-read cost and bringing compaction (a full cache reset) sooner.
  const { state } = await reconcileWorktreeState({ root: resolvedRoot });
  if (state?.goal?.status !== "active" || !isGoalOwnedBySession(state, payload?.session_id)) {
    return { status: 0, message: "", hookOutput: {} };
  }
  // Remind once per goal, task, and session; repeating it after every edit only grows the cached prefix.
  const reminderKey = {
    goalId: state.goal.id,
    taskId: state.tasks.find((task) => task.status === "active")?.id ?? null,
    sessionId: payload?.session_id ?? null,
  };
  const previousReminder = await readHookGuard(resolvedRoot, "reminder");
  if (previousReminder?.goalId === reminderKey.goalId
    && previousReminder?.taskId === reminderKey.taskId
    && previousReminder?.sessionId === reminderKey.sessionId) {
    return { status: 0, message: "", hookOutput: {} };
  }
  await writeHookGuard(resolvedRoot, "reminder", reminderKey);
  const message = ko
    ? "Pota 점검: 외부 상태 변경에는 dry-run/check 증거 기록이 필요합니다. 활성 목표가 있다면 현재 task에 성공 증거를 기록하세요."
    : "Pota check: external-state changes need dry-run/check evidence. When a goal is active, record successful evidence for its current task.";
  return {
    status: 0,
    message,
    hookOutput: {
      hookSpecificOutput: {
        hookEventName: "PostToolUse",
        additionalContext: message,
      },
    },
  };
}

async function memoryPathsNotice({ ko, resolvedRoot, payload }) {
  const relPaths = [...new Set(extractCheckRequests(payload).map((request) => request.filePath))]
    .map((path) => relative(resolvedRoot, path).split(sep).join("/"))
    .filter((relPath) => relPath && relPath !== ".." && !relPath.startsWith("../") && !relPath.startsWith("docs/memory/") && !isAbsolute(relPath));
  if (relPaths.length === 0) return null;
  const sessionId = payload?.session_id ?? null;
  const previous = await readSessionGuard(resolvedRoot, "memory-paths", sessionId);
  const seen = Array.isArray(previous?.notes) ? previous.notes : [];
  const fresh = [];
  let relPath = null;
  for (const candidate of relPaths) {
    if (fresh.length >= 3) break;
    const names = await notesForPath(resolvedRoot, candidate, { exclude: [...seen, ...fresh] });
    if (names.length === 0) continue;
    relPath ??= candidate;
    fresh.push(...names.slice(0, 3 - fresh.length));
  }
  if (fresh.length === 0) return null;
  await writeSessionGuard(resolvedRoot, "memory-paths", { sessionId, notes: [...seen, ...fresh].slice(-MEMORY_PATHS_GUARD_MAX) });
  const shown = Array.from(relPath.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, "")).slice(0, 200).join("");
  const files = fresh.map((name) => `docs/memory/${name}.md`);
  if (ko) return `Pota 메모리: ${files.join(", ")}가 ${shown} 영역을 다룹니다. 아직 읽지 않았다면 이 영역을 바꾸기 전에 읽으세요.`;
  return files.length === 1
    ? `Pota memory: ${files[0]} covers ${shown}; read it before changing this area if you have not.`
    : `Pota memory: ${files.join(", ")} cover ${shown}; read them before changing this area if you have not.`;
}

// A goal-less session that changes more files than Quick Path covers gets one line, once: plan it or say why not.
// PostToolUse counts the edit tool's paths; both events add the files git reports as changed since the session began,
// which is how files written through shell commands are seen.
async function quickPathNotice({ ko, resolvedRoot, goalRoot, payload, edited = true }) {
  const sessionId = payload?.session_id;
  if (typeof sessionId !== "string" || sessionId.length === 0 || payload?.agent_id) return null;
  if (!discoverRepositoryRoot(resolvedRoot)) return null;
  const previous = await readSessionGuard(resolvedRoot, "quick-path", sessionId);
  if (previous?.notified === true) return null;
  const toolPaths = edited
    ? [...new Set(extractCheckRequests(payload).map((request) => request.filePath))].map((path) => relative(resolvedRoot, path).split(sep).join("/"))
    : [];
  const changed = await sessionChangedFiles(resolvedRoot, payload).catch(() => []);
  const candidates = [...toolPaths, ...changed]
    .filter((relPath) => relPath && relPath !== ".." && !relPath.startsWith("../") && !isAbsolute(relPath)
      && !relPath.startsWith("docs/memory/") && !relPath.startsWith("docs/plan/") && relPath !== "MEMORY.md" && relPath !== "PLAN.md");
  if (candidates.length === 0) return null;
  const state = await readGoalState({ root: goalRoot });
  if (recoverableGoalStatuses.has(state?.goal?.status)) return null;
  const files = [...new Set([...(Array.isArray(previous?.files) ? previous.files : []), ...candidates])].slice(0, QUICK_PATH_FILE_LIMIT + 1);
  const notified = files.length > QUICK_PATH_FILE_LIMIT;
  // A prompt only reads: it writes the guard when it has something to say, never to keep a count.
  if (!edited && !notified) return null;
  await writeSessionGuard(resolvedRoot, "quick-path", { sessionId, files, notified });
  if (!notified) return null;
  return ko
    ? `Pota: 이 세션은 계획 없이 파일 ${files.length}개를 고쳤습니다. Quick Path는 약 ${QUICK_PATH_FILE_LIMIT}개까지입니다. 더 고치기 전에 pota-plan을 로드해 plan과 goal을 만들거나, Quick Path로 남는 이유를 사용자에게 말하세요.`
    : `Pota: ${files.length} files edited in this session with no plan. Quick Path covers about ${QUICK_PATH_FILE_LIMIT}: load pota-plan and create the plan and goal before further edits, or tell the user why this stays on Quick Path.`;
}

// Paths git reports as changed whose last write is not older than the session, taken as the birth time of its
// transcript file. Without a transcript path, a birth time, or a working git, nothing is reported.
async function sessionChangedFiles(resolvedRoot, payload) {
  const transcript = payload?.transcript_path;
  if (typeof transcript !== "string" || transcript.length === 0) return [];
  const started = (await stat(transcript)).birthtimeMs;
  return started > 0 ? filesChangedSince(resolvedRoot, started) : [];
}

async function filesChangedSince(resolvedRoot, started) {
  const status = gitStatus(resolvedRoot);
  if (status === null) return [];
  const tokens = status.split("\0");
  const paths = [];
  for (let index = 0; index < tokens.length && paths.length < QUICK_PATH_GIT_ENTRIES; index += 1) {
    const entry = tokens[index];
    if (entry.length < 4) continue;
    // A rename or copy entry is followed by its source path as a separate token.
    if (entry[0] === "R" || entry[0] === "C") index += 1;
    paths.push(entry.slice(3).replace(/\/$/, ""));
  }
  const fresh = [];
  for (const relPath of paths) {
    const info = await stat(join(resolvedRoot, relPath)).catch(() => null);
    if (info && info.mtimeMs >= started) fresh.push(relPath);
  }
  return fresh;
}

function gitStatus(resolvedRoot) {
  const run = spawnSync("git", ["--no-optional-locks", "-C", resolvedRoot, "status", "--porcelain", "-z", "--untracked-files=all"], {
    encoding: "utf8", timeout: QUICK_PATH_GIT_TIMEOUT_MS, stdio: ["ignore", "pipe", "ignore"],
  });
  return run.status === 0 && typeof run.stdout === "string" ? run.stdout : null;
}

// Other sessions of the same checkout keep their transcripts beside this one (Claude Code). Two cases get one line
// carrying that session's request, which this session cannot otherwise know:
// - at session start, the newest one stopped mid-turn with changes left in the tree and no goal to restore from;
// - at any hook, one took a turn after this session began: still in that turn, so two sessions are editing one checkout,
//   or done with it, so its result is in git. Each once per session.
// Any other transcript layout, or no transcript path, reports nothing.
async function siblingNotice({ ko, event, resolvedRoot, goalRoot, payload, now = new Date() }) {
  const sessionId = payload?.session_id;
  if (typeof sessionId !== "string" || sessionId.length === 0 || payload?.agent_id) return null;
  if (!discoverRepositoryRoot(resolvedRoot)) return null;
  const siblings = await siblingSessions(payload);
  if (siblings.length === 0) return null;
  const started = await stat(payload.transcript_path).then((info) => info.birthtimeMs, () => null);
  const peers = started > 0 ? siblings.filter((sibling) => sibling.lastTurnMs > started && sibling.request) : [];
  if (peers.length > 0) {
    const previous = await readSessionGuard(resolvedRoot, "peer-session", sessionId);
    const told = Array.isArray(previous?.told) ? previous.told : [];
    const peer = peers.find((sibling) => !sibling.finished) ?? peers[0];
    const kind = peer.finished ? "ended" : "working";
    if (told.includes(kind)) return null;
    await writeSessionGuard(resolvedRoot, "peer-session", { sessionId, told: [...told, kind] });
    if (peer.finished) {
      return ko
        ? `Pota: 이 체크아웃의 다른 세션이 이 세션이 시작된 뒤에 턴을 끝냈습니다. 그 요청: "${peer.request}" 그 변경은 이미 커밋되거나 배포됐을 수 있습니다. 그 작업에 대해 말하기 전에 git log와 git status를 읽고, 최종 보고 전에 의존하는 코드를 다시 읽고 전체 테스트를 다시 실행하세요. 그 세션의 변경은 되돌리지 마세요.`
        : `Pota: another session in this checkout ended its turn after this session began. Its request: "${peer.request}" Its changes may already be committed or deployed: read git log and git status before you say anything about them, re-read what your change depends on, and run the full tests again before the final report; do not undo its changes.`;
    }
    return ko
      ? `Pota: 다른 세션이 지금 이 체크아웃에서 일합니다. 그 요청: "${peer.request}" git log에 이미 있는 커밋이 그 세션의 결과일 수 있으니, 그 세션이 무엇을 했는지 말하기 전에 읽으세요. 그 편집이 이 작업이 부르는 코드를 바꿀 수 있습니다. 최종 보고 전에 의존하는 코드를 다시 읽고 전체 테스트를 다시 실행하세요. 그 세션의 변경은 되돌리지 마세요.`
      : `Pota: another session is working in this checkout now. Its request: "${peer.request}" A commit already in git log may be its work: read it before you say what that session has or has not done. Its edits can change code yours calls: before the final report, re-read what your change depends on and run the full tests again; do not undo its changes.`;
  }
  if (event !== "session-start") return null;
  const [newest] = siblings;
  const current = (now instanceof Date ? now : new Date()).getTime();
  if (newest.finished || !newest.request || current - newest.lastTurnMs > SIBLING_UNFINISHED_WINDOW_MS) return null;
  const state = await readGoalState({ root: goalRoot });
  if (recoverableGoalStatuses.has(state?.goal?.status)) return null;
  if (!gitStatus(resolvedRoot)) return null;
  return ko
    ? `Pota: 이 체크아웃의 직전 세션이 계획 없이 턴 중간에 멈췄고 변경이 남아 있습니다. 그 요청: "${newest.request}" 이어서 하거나 끝내 달라는 요청이면 이것이 그 작업입니다. 남은 변경을 이 요청과 항목별로 대조해 끝내고 검증하세요. 그 세션이 아직 실행 중이면 그 편집이 이 작업이 부르는 코드를 바꿀 수 있으니 최종 보고 전에 다시 읽고 전체 테스트를 다시 실행하세요.`
    : `Pota: the previous session in this checkout stopped mid-turn with no plan and left changes. Its request: "${newest.request}" If you are asked to continue or finish earlier work, this is that work: compare the changes with this request point by point, then finish and verify it. If that session is still running, its edits can change code yours calls: re-read it and run the full tests again before the final report.`;
}

async function siblingSessions(payload) {
  const own = payload?.transcript_path;
  if (typeof own !== "string" || !own.endsWith(".jsonl")) return [];
  const directory = dirname(own);
  const names = (await readdir(directory).catch(() => [])).filter((name) => name.endsWith(".jsonl") && name !== basename(own));
  const files = [];
  for (const name of names) {
    const info = await stat(join(directory, name)).catch(() => null);
    if (info?.isFile() && info.size <= SIBLING_MAX_BYTES) files.push({ path: join(directory, name), mtimeMs: info.mtimeMs });
  }
  files.sort((left, right) => right.mtimeMs - left.mtimeMs);
  const sessions = [];
  for (const file of files.slice(0, SIBLING_SCAN)) {
    const text = await readFile(file.path, "utf8").catch(() => null);
    if (text === null) continue;
    const { lastAt, ...record } = readSessionRecord(text);
    // The host rewrites a transcript's metadata after the conversation ended, so the file time only stands in for a missing entry time.
    sessions.push({ lastTurnMs: lastAt ?? file.mtimeMs, ...record });
  }
  return sessions;
}

// The first request the user typed, when the conversation last moved, and whether the last turn ended on its own.
function readSessionRecord(text) {
  let request = null;
  let last = null;
  for (const line of text.split("\n")) {
    if (line.length === 0) continue;
    let entry;
    try { entry = JSON.parse(line); } catch { continue; }
    if (entry?.isSidechain || (entry?.type !== "user" && entry?.type !== "assistant")) continue;
    last = entry;
    if (request !== null || entry.type !== "user" || entry.isMeta) continue;
    const content = entry.message?.content;
    const typed = typeof content === "string" ? content : Array.isArray(content) ? content.find((block) => block?.type === "text")?.text : null;
    // "<" opens a host wrapper (slash command, bash-mode input and output); "!" is a shell command sent as a prompt.
    if (typeof typed === "string" && typed.trim().length > 0 && !/^[<!]/.test(typed.trimStart())) {
      request = typed.replace(/\s+/g, " ").trim().slice(0, SIBLING_REQUEST_CHARS);
    }
  }
  const lastAt = Date.parse(last?.timestamp);
  return { request, lastAt: Number.isNaN(lastAt) ? null : lastAt, finished: last?.type === "assistant" && last.message?.stop_reason === "end_turn" };
}

function withMemoryNotice(result, notice) {
  if (!notice) return result;
  const context = result.hookOutput?.hookSpecificOutput?.additionalContext;
  const message = context ? `${context}\n${notice}` : notice;
  return {
    status: 0,
    message,
    hookOutput: { ...result.hookOutput, hookSpecificOutput: { hookEventName: "PostToolUse", additionalContext: message } },
  };
}

// Findings block the edit's turn with a reason the model must address; a goal reminder from the same call rides along
// as additional context. Without findings the reminder result is returned unchanged.
function withCommentFindings(result, comments) {
  if (!comments?.reason) return result;
  const context = result.hookOutput?.hookSpecificOutput?.additionalContext;
  return {
    status: 0,
    message: context ? `${comments.reason}\n${context}` : comments.reason,
    hookOutput: {
      decision: "block",
      reason: comments.reason,
      ...(context ? { hookSpecificOutput: { hookEventName: "PostToolUse", additionalContext: context } } : {}),
    },
  };
}

// The comment checker shares the migration step's env, clock, and plugin root; its spawn is separate so tests can
// observe each detached process on its own.
function commentCheckerOptions(migration, commentChecker) {
  const options = { ...commentChecker };
  for (const key of ["env", "now", "pluginRoot"]) if (options[key] === undefined && migration[key] !== undefined) options[key] = migration[key];
  return options;
}

// 플러그인 자동 업데이트는 migration의 env·시각·pluginRoot를 공유하되, spawn과 enabled 제어는 분리한다.
function pluginAutoUpdateOptions(migration, autoUpdate, host) {
  const options = { ...autoUpdate, host };
  for (const key of ["env", "now", "pluginRoot"]) {
    if (options[key] === undefined && migration[key] !== undefined) options[key] = migration[key];
  }
  return options;
}

// Who wrote the prompt, as far as its text shows: a host wrapper (a hyphenated tag such as <task-notification>,
// <agent-message> or <command-name>; another session's message has a fixed first line) is not the user steering the
// work. Pasted markup such as <div> is the user's. A payload without prompt text stays unknown.
function promptKind(event, payload) {
  if (event !== "user-prompt-submit" || typeof payload?.prompt !== "string" || payload.prompt.trim().length === 0) return "unknown";
  const text = payload.prompt.trimStart();
  return /^<[a-z]+(?:-[a-z]+)+[\s>]/.test(text) || /^Another Claude session sent a message/.test(text) ? "wrapper" : "user";
}

async function promptContextResult(event, { ko, resolvedRoot, payload, discovered = false }) {
  const reconciled = await reconcileWorktreeState({ root: resolvedRoot });
  const state = reconciled.state;
  const recoverable = recoverableGoalStatuses.has(state?.goal?.status);
  const index = await readHookIndex(resolvedRoot, event, recoverable);
  if (recoverable && !isGoalOwnedBySession(state, payload?.session_id)) {
    return foreignSessionContextResult({ ko, event, sessionId: payload?.session_id, root: resolvedRoot, index });
  }
  // Outside a repository (a home or scratch folder) an idle prompt carries nothing; SessionStart still gave the rules.
  // A root the caller named is a repository by that choice; only a root found from the hook's cwd is looked up.
  if (discovered && event === "user-prompt-submit" && !recoverable && discoverRepositoryRoot(resolvedRoot) === null) {
    return { status: 0, message: "", hookOutput: {} };
  }
  const context = contextResult({ ko, state, event, index, prompt: promptKind(event, payload) });
  // SessionStart (also after compaction) carries a literal CLI prefix so agents do not rebuild or store it in a
  // shell variable, which does not survive between tool calls.
  const result = event === "session-start" ? appendContext(context, cliPrefixLine()) : context;
  if (!reconciled.removed) return result;
  const notice = ko
    ? "Pota worktree 점검: 현재 worktree에 속하지 않는 stale Pota 상태를 제거했습니다."
    : "Pota worktree check: removed stale Pota state that did not belong to this worktree.";
  return prependContext(result, notice);
}

function unownedStopSession(state, payload) {
  if (state?.goal?.ownerSessionId) return null;
  const id = payload?.session_id;
  if (typeof id !== "string" || id.length === 0) return null;
  const clean = Array.from(id.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, " ")).slice(0, 128).join("");
  return clean.trim().length > 0 ? clean : null;
}

function unownedClaimSentence(sessionId) {
  return ` No session owns this goal. If this session is working on it, run goal claim --session ${sessionId}; if this turn's request is unrelated, leave the goal as it is and end the turn.`;
}

async function readGuardScopes(root, state) {
  const previous = await readStopGuard(root);
  return previous?.goalId === state.goal.id && previous?.scopes && typeof previous.scopes === "object" ? previous.scopes : {};
}

async function alreadyBlockedUnowned(root, state, sessionId) {
  return (await readGuardScopes(root, state))[`unowned:${sessionId}`] === state.revision;
}

async function recordUnownedBlock(root, state, sessionId) {
  // Read again after recordStopProgress wrote, so the two records stay in one scopes object.
  const scopes = await readGuardScopes(root, state);
  const entries = Object.entries({ ...scopes, [`unowned:${sessionId}`]: state.revision }).slice(-16);
  await writeStopGuard(root, { goalId: state.goal.id, scopes: Object.fromEntries(entries) });
}

async function recordStopProgress(root, state, event, payload) {
  const scope = event === "subagent-stop" ? `subagent:${payload?.agent_id ?? ""}` : "turn";
  // Parallel workers share this guard: keep one entry per scope, and measure a worker's progress by its own task
  // so sibling writes (which bump the goal revision) do not look like progress.
  const assigned = event === "subagent-stop"
    ? state.tasks.find((task) => task.status === "active" && task.assignedAgentId === payload?.agent_id)
    : null;
  const marker = assigned ? `${assigned.id}:${assigned.status}:${assigned.updatedAt}` : state.revision;
  const previous = await readStopGuard(root);
  const scopes = previous?.goalId === state.goal.id && previous?.scopes && typeof previous.scopes === "object" ? previous.scopes : {};
  const progressed = scopes[scope] !== marker;
  if (progressed) {
    const entries = Object.entries({ ...scopes, [scope]: marker }).slice(-16);
    await writeStopGuard(root, { goalId: state.goal.id, scopes: Object.fromEntries(entries) });
  }
  return progressed;
}

// SessionStart lists repository notes (and the plan index while idle). Prompts read nothing: the idle prompt is one
// fixed line, and an active, paused, blocked, or foreign capsule has no budget left.
async function readHookIndex(root, event, recoverable) {
  if (event === "session-start") return hookIndexSnapshot({ root, memory: "list", plans: !recoverable });
  return null;
}

// Only the CLI path: goal commands resolve the repository root themselves, and a second absolute path would let
// long plugin or checkout paths push the SessionStart capsule past its budget. The path is this plugin copy's own
// pota.mjs, computed on every run and stored nowhere, so a host update that moves the copy is picked up next session.
function cliPrefixLine() {
  return `Pota CLI: node ${JSON.stringify(fileURLToPath(new URL("./pota.mjs", import.meta.url)))} goal <command>`;
}

function appendContext(result, line) {
  const specific = result.hookOutput?.hookSpecificOutput;
  return {
    ...result,
    message: `${result.message}\n${line}`,
    hookOutput: specific
      ? { ...result.hookOutput, hookSpecificOutput: { ...specific, additionalContext: `${specific.additionalContext}\n${line}` } }
      : result.hookOutput,
  };
}

// Legacy npm install detection runs after the capsule is built and every error in it is swallowed, so it never changes
// the capsule, the exit code, or the "could not read goal state" failure. A notice goes last (after the CLI line),
// keeping the kernel-first prefix, and is mirrored in systemMessage for the user.
function withMigrationNotice(result, ko, { env = process.env, now = new Date(), spawn, pluginRoot = resolvePluginRoot(import.meta.url), host } = {}) {
  let line = "";
  try {
    const { notice } = sessionStartMigration({ env, now, spawn, pluginRoot, host });
    line = notice ? migrationNoticeLine({ ko, notice }) : "";
  } catch {
    line = "";
  }
  if (!line) return result;
  return appendNotice(result, line, line);
}

// SessionStart 전용: enabled === true && host !== "unknown"일 때만 백그라운드 업데이트와 1회성 알림을 처리하며,
// 모든 오류를 삼켜 캡슐·종료 코드를 바꾸지 않는다(fail-open).
function withPluginAutoUpdateNotice(result, ko, { enabled = false, host = "unknown", env, now, spawn, pluginRoot } = {}) {
  if (enabled !== true || host === "unknown") return result;
  let line = "";
  try {
    const outcome = sessionStartPluginAutoUpdate({
      host,
      pluginRoot: pluginRoot === undefined ? resolvePluginRoot(import.meta.url) : pluginRoot,
      env: env === undefined ? process.env : env,
      now: now === undefined ? new Date() : now,
      spawn,
    });
    line = outcome?.notice ? updateNoticeLine({ ko, notice: outcome.notice }) : "";
  } catch {
    line = "";
  }
  if (!line) return result;
  return appendNotice(result, line, line);
}

// SessionStart only: one capsule line while a ceiling is set, and a user notice while the setting is invalid. Without
// either the result is returned unchanged; errors are swallowed.
function withModelCeiling(result, { ko, setting }) {
  try {
    const line = setting?.ceiling ? modelCeilingLine({ ko, ceiling: setting.ceiling, fallback: setting.fallback }) : null;
    const notice = setting?.invalid ? modelCeilingInvalidNotice({ ko, ...setting.invalid }) : null;
    return line || notice ? appendNotice(result, line, notice) : result;
  } catch {
    return result;
  }
}

// Every error here is swallowed: an unrecognized or unreadable main model leaves the capsule unchanged (fail-open).
// POTA_MAIN_MODEL_GATE off skips the observation entirely, so the result is the same as a payload without a model.
async function withObservedMainModel(result, { ko, event, resolvedRoot, payload, now, env = process.env, floor = "stronger" }) {
  if (!mainModelGateEnabled(env)) return result;
  try {
    const observed = await observeMainModel(resolvedRoot, payload, { now, floor });
    if (!observed) return result;
    const line = event === "session-start" ? mainModelLine({ ko, ...observed, threshold: floor }) : null;
    const notice = observed.notify ? mainModelNotice({ ko, model: observed.model, host: observed.host, threshold: floor }) : null;
    return appendNotice(result, line, notice);
  } catch {
    return result;
  }
}

// Reads the host's main-session model field. Only a model below the floor (stronger, or the capped tier) is recorded (per payload session id, never
// the environment, so a subagent or another process cannot write for this session); a stronger or unrecognized model
// clears that session's record, and a payload without the field changes nothing.
async function observeMainModel(root, payload, { now, floor = "stronger" } = {}) {
  const raw = typeof payload?.model === "string" ? payload.model
    : typeof payload?.model?.id === "string" ? payload.model.id : null;
  if (raw === null) return null;
  if (typeof payload.agent_id === "string" && payload.agent_id.length > 0) return null;
  const model = raw.trim();
  if (!/^[\x21-\x7e][\x20-\x7e]{0,127}$/.test(model)) return null;
  const classified = classifyModel(model);
  const low = Boolean(classified && isBelowTier(classified.tier, floor));
  const sessionId = payload.session_id;
  const key = typeof sessionId === "string" && sessionId.length >= 1 && sessionId.length <= 128 ? sessionId : null;
  const change = key
    ? await syncMainModelRecord(root, key, low ? { model, ...classified } : null, now ? { now } : {})
    : (low ? "recorded" : "unchanged");
  return low ? { model, ...classified, notify: change === "recorded" } : null;
}

function hookFailureResult(event, error) {
  const detail = String(error?.message ?? error).split("\n")[0].slice(0, 300);
  const message = `Pota ${event} hook could not read goal state: ${detail}. Run pota goal status to inspect it; do not treat an active goal as finished.`;
  return { status: 0, message, hookOutput: { systemMessage: message } };
}

function resolveRoot(root, payload) {
  return resolveRepoRoot({
    explicitRoot: root ?? null,
    hookCwd: payload?.cwd ?? null,
  });
}

async function readHookInput() {
  if (process.stdin.isTTY) return undefined;
  let input = "";
  for await (const chunk of process.stdin) input += chunk;
  if (input.trim().length === 0) return undefined;
  try {
    const value = JSON.parse(input);
    return value && typeof value === "object" ? value : undefined;
  } catch {
    return undefined;
  }
}

// PostToolUseFailure of a subagent dispatch: a model the host rejected for a usage limit or access lowers the delegation
// ceiling for a while (pota-model-fallback.mjs) and tells the agent which model to dispatch now. Anything else, and every
// error here, leaves the result empty.
function modelFallbackResult({ ko, payload, host, now = new Date(), env = process.env }) {
  const empty = { status: 0, message: "", hookOutput: {} };
  try {
    const model = payload?.tool_input?.model;
    if (typeof model !== "string" || payload?.is_interrupt === true) return empty;
    const error = typeof payload?.error === "string" ? payload.error : JSON.stringify(payload?.error ?? "");
    if (!isModelUnavailableError(error)) return empty;
    const hostKey = host === "codex" ? "codex" : "claude-code";
    const outcome = recordModelFallback({ model, host: hostKey, reason: error, now, env });
    if (outcome.status === "unsupported") return empty;
    const next = MODEL_TIER_BY_HOST[hostKey][outcome.ceiling];
    const until = outcome.until.slice(0, 16).replace("T", " ");
    const message = ko
      ? `Pota: ${JSON.stringify(model.slice(0, 40))} 위임이 사용 한도나 접근 문제로 거부됐습니다. Pota가 ${until} UTC까지 위임 상한을 ${outcome.ceiling}(${next})로 낮췄습니다. 같은 모델로 재시도하지 말고 이 작업을 model "${next}"로 새로 dispatch한 뒤 goal assign --model ${next}로 기록하세요. 설계·main 모델 게이트는 waiver 없이 이 값을 받아들입니다. 사용자에게 한 번 알리세요.`
      : `Pota: the ${JSON.stringify(model.slice(0, 40))} dispatch was rejected for a usage limit or access. Pota lowered the delegation ceiling to ${outcome.ceiling} (${next}) until ${until} UTC. Do not retry that model: dispatch this work again as a new dispatch with model "${next}" and record it with goal assign --model ${next}; the design and main-model gates accept it without a waiver. Tell the user once.`;
    return { status: 0, message, hookOutput: { hookSpecificOutput: { hookEventName: "PostToolUseFailure", additionalContext: message } } };
  } catch {
    return empty;
  }
}

function isHookEvent(event) {
  return ["session-start", "user-prompt-submit", "pre-tool-use", "post-tool-use", "post-tool-use-failure", "stop", "subagent-stop"].includes(event);
}

function localeValue() {
  return [process.env.LC_ALL, process.env.LC_MESSAGES, process.env.LANG]
    .find((value) => typeof value === "string" && value.length > 0) ?? Intl.DateTimeFormat().resolvedOptions().locale;
}

function isCliEntry() {
  if (!process.argv[1]) return false;
  try {
    return realpathSync(fileURLToPath(import.meta.url)) === realpathSync(process.argv[1]);
  } catch {
    return import.meta.url === pathToFileURL(process.argv[1]).href;
  }
}
