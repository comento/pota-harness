const contextLimits = {
  goalTitle: 64,
  roadmapTaskId: 24,
  taskTitle: 40,
  roadmapWindow: 3,
  parallelTitle: 16,
  parallelTasks: 4,
  memoryBlock: 640,
  planBlock: 320,
  memoryLines: 8,
  memoryLine: 84,
  indexName: 32,
  planNames: 3,
  mainModel: 40,
  modelCeilingValue: 40,
  activePromptCapsule: 700,
};

export function prependContext(result, notice) {
  const specific = result.hookOutput?.hookSpecificOutput;
  if (!specific) return { ...result, message: `${notice}\n${result.message}` };
  return {
    ...result,
    message: `${notice}\n${result.message}`,
    hookOutput: {
      ...result.hookOutput,
      hookSpecificOutput: {
        ...specific,
        additionalContext: `${notice}\n${specific.additionalContext}`,
      },
    },
  };
}

import { readyTasks } from "./pota-goal-operations-mutations.mjs";
import { currentTask } from "./pota-goal-policy.mjs";
import { MODEL_TIER_BY_HOST } from "./pota-model-tier.mjs";

export function contextResult({ ko, state, event, index = null, prompt = "unknown" }) {
  const base = kernelBase(ko);
  const memory = event === "session-start" ? memoryBlock(ko, index?.memory) : "";
  // Idle rules ride SessionStart once (hosts rerun it after compaction); every idle prompt carries one line only.
  // Measured in docs/plan/capsule-delivery-experiment-2.md: the line keeps plan entry and defect triage at a fifth of the per-prompt size.
  const idlePolicy = ko
    ? " 비단순 구현이나 계획된 작업 재개는 pota-plan과 plan/task를 복원·생성하세요. 저장 형식·스키마, 공개 CLI/API 계약, 약 3개를 넘는 파일을 바꾸는 작업은 비단순입니다. 대상이 확정된 Git/GitHub 상태·fetch·checkout·merge·push·PR 작업은 코드 수정·충돌 해결·파괴적 복구·릴리스/배포·설계가 필요하지 않으면 plan/goal 없이 실행하세요. 상담·설명·계획 전용도 goal 없이 처리하고, 목표·UX·검증 기준이 불명확하면 pota-consult를 먼저 로드하세요. 결함 리포트·사실 주장은 수정 전에 문서화된 규칙·테스트·로그·데이터로 확인하고, 어긋나거나 원인이 확인되지 않으면 바꾸지 말고 근거를 보고하세요. 재현되는 경로가 있어도 보고된 사례가 그 경로로 생겼다는 근거가 없으면 원인이 아닙니다. 요청이 끝 지점(병합·릴리스·배포)을 말하면 정확히 거기까지 진행하세요. CI 대기는 멈출 이유가 아니니 상태를 확인하고 이어가세요. 작업 중 발견한 이상은 지금 가진 수단으로 확인할 수 있으면 다음 단계나 턴 종료 전에 확인하고 결과를 보고하세요. 미확인으로 남기는 것은 수단이 없거나 사용자 결정·파괴적 작업이 필요할 때뿐이며 이유를 적으세요. 확인을 미루거나 할지 되묻지 마세요. 반복 처리(배치·페이지·행)에서 다른 항목과 다른 출력은 이상입니다. 그 항목의 원본을 읽고 항목과 원인을 보고에 적으며, 그 확인을 사용자에게 넘기지 마세요. 실행할 테스트가 없는 작업(데이터 옮기기·문서 편집)은 보고 전에 건수·합계를 원본과 대조하고 표본을 다시 읽어 확인하세요. 최종 보고 전에 요청에 아직 필요한 일 중 도구로 할 수 있는 것은 끝내세요. 남은 일로 적는 것은 사용자 결정이나 없는 접근 권한이 필요한 것뿐입니다. 그 전에 요청 항목 하나하나와 관련 문서, 영향받는 다른 화면(모바일·브라우저·호출부)을 확인하세요. 후속 수정도 같습니다. 다른 세션·커밋·배포가 어떤 상태인지는 이번 보고를 위해 읽은 출력으로만 말하세요. 알림이나 앞서 읽은 값은 근거가 아닙니다. 저장 형식, 공개 CLI/API, 한도·검증 규칙을 바꾸는 변경은 첫 수정 전에 요청이 말하지 않은 선택(저장 모양, 한도, 호환성, 오류 동작)과 기본안을 나열하고 진행 여부를 한 번 물으세요. 답 전에는 코드를 쓰지 마세요. 저장 형식이면 그 파일을 읽는 다른 프로그램과 그들이 그대로 요구하는 것을 직접 묻고 답을 기록하세요. 저장소는 알려 주지 않으므로 기본안이 답을 대신할 수 없습니다. 사용자가 저장 형식의 선택을 맡기면 기존 구조를 가장 덜 바꾸는 안(새 최상위 키나 버전 변경 없이 기존 항목 안에 데이터)을 고르고 그렇게 했다고 말하세요. 사용자가 대화에서 말한 규칙(결정·정정이며 한 번의 수정 요청은 아님, 코드가 이미 그렇게 동작해도)은 같은 변경 안에서 이유와 함께 한 줄로 기록하세요. 위치는 프로젝트 지침이 정한 노트 파일, 없으면 루트 MEMORY.md의 `## Decisions`입니다. 테스트나 기록된 결정이 고정한 동작을 없애거나 완화하라는 요청은 결정을 뒤집는 것이니 그 기록을 밝히고 먼저 물으세요. 고정한 테스트 자체가 기록이며, 사용자가 정한 대로 하라고 하면 고정된 동작을 유지하세요. 내 변경 이전부터 있던 환경 탓 실패(시간대, 환경 변수, 도구 버전)는 원인과 피하는 명령을 같은 파일의 `## Environment`에 기록하세요."
    : " For non-trivial implementation or planned-work continuation, load pota-plan and restore/create its plan and task. A change to a stored format or schema, a public CLI/API contract, or more than about 3 files is non-trivial. Known-target Git/GitHub operations stay plan/goal-free unless they need code edits, conflict resolution, destructive recovery, release/deploy, or design. Consultation, explanation, and plan-only requests are also goal-free (load pota-consult). Defect report or factual claim: check it against documented rules, tests, logs, or data before editing; contradicted or cause unconfirmed: change nothing, report the evidence; a path you can reproduce is not the cause until the reported case is tied to it. When the request names an end state (merge, release, deploy), carry the work exactly that far; waiting on CI is not a stop: check it and continue. An anomaly you notice while working: when your tools can, check it before the next step or the end of the turn and report the result; leave it unverified only for lack of means, a user decision, or a destructive action; say why. Never defer the check or ask whether to run it. In a repeated run, an item whose output differs from the rest is an anomaly: read its source, report the item and cause, never hand that check to the user. Work with no test: compare counts with the source and reread a sample. Before the final report, finish what the request still needs and your tools can do; name as remaining only what needs the user's decision or access you lack. First check each requested item, its docs and surfaces (mobile, browser, callers), follow-ups too. State what another session, a commit, or a deploy did only from output you read for this report; a notice or an earlier reading is not evidence. Before the first edit of a change to a stored format, a public CLI/API, or a limit or validation rule: list the choices the request does not state (storage shape, limits, compatibility, error behavior) with your defaults and ask once whether to proceed; write no code until the reply. For a stored format, also ask outright which other programs read the file and what they need unchanged, and record the answer: the repository cannot tell you, so no default stands in for it. When the user leaves a stored-format choice to you, take the one that changes the file's existing structure least (data inside existing entries, no new top-level key or version) and say so. A rule the user states (a decision or correction, not a one-time change request; even one the code already meets): record it with its reason in one line in the notes file project instructions name, else under `## Decisions` in root MEMORY.md, in the same change. A request to remove or loosen behavior that a test or a recorded decision pins reverses a decision: name the record and ask first; a pinning test is itself the record, and when the user defers to what was decided, keep the pinned behavior. An environment failure that predates your change: record the cause and the workaround under `## Environment` in the same file.";
  const idlePromptLine = ko
    ? "Pota: 비단순 구현·계획된 작업은 pota-plan을 먼저 로드하세요. 결함 리포트·사실 주장은 수정 전에 문서·테스트·로그로 확인하세요. 작업 중 발견한 이상은 미루지 말고 지금 확인하세요. 사용자가 말한 규칙·정정은 MEMORY.md에 기록하세요."
    : "Pota: non-trivial implementation or planned work: load pota-plan first. Defect report or factual claim: verify against docs, tests, logs before editing. Anomaly you notice mid-work: check it now, not later. User-stated rule or correction: record it in MEMORY.md.";
  const failClosed = ko
    ? " active state와 그 skill·plan·required task reference가 없거나 읽을 수 없거나 일치하지 않을 때만 중단하세요."
    : " Stop only if active state and its skill, plan, or required task ref is missing, unreadable, or inconsistent.";
  if (state && (state.goal.status === "paused" || state.goal.status === "blocked")) {
    return interruptedContextResult(event, ko, state, memory);
  }
  if (!state || state.goal.status !== "active") {
    // Plan names only reach idle sessions: an active capsule already names its exact plan.
    const plans = event === "session-start" ? planBlock(ko, index?.plans) : "";
    if (event === "user-prompt-submit") return contextHookResult({ event, message: idlePromptLine });
    return contextHookResult({ event, message: withBlocks(`${base}${idlePolicy}${failClosed}`, memory, plans) });
  }
  const task = currentTask(state);
  const planId = state.goal.planId;
  const phase = task ? "pota-work" : "pota-review";
  // Only gated ready tasks remain and nothing is active: none of them is work to continue until the user approves.
  const hasActive = state.tasks.some((item) => item.status === "active");
  const ready = !hasActive ? readyTasks(state) : [];
  const gatedReady = ready.length > 0 && ready.every((item) => item.approvalGate === true) ? ready : [];
  const showTask = Boolean(task) && gatedReady.length === 0;
  const activeHeader = ko
    ? `${base} ${phase}를 로드하고 정확한 plan ${planId}${showTask ? "과 아래 current task" : task ? "" : "의 완료 기준"}를 복원하세요. 압축·재시작·handoff 뒤 다시 읽으세요.${failClosed}`
    : `${base} Load ${phase}; restore exact plan ${planId}${showTask ? " and the current task below" : task ? "" : " completion criteria"}. Re-read after compaction/restart/handoff.${failClosed}`;
  if (!task) {
    return contextHookResult({
      event,
      message: withBlocks([activeHeader, taskRoadmap(ko, state), activeGoalCompletionMessage(ko, state)].join("\n"), memory),
    });
  }
  const taskId = task.id;
  const taskTitle = clipText(task.title, contextLimits.taskTitle);
  const continuation = taskId.length > 48
    ? (ko
      ? `정확한 current task: ${taskId}. 바인딩된 증거 뒤에만 완료하세요.`
      : `Exact task: ${taskId}. Complete after bound evidence.`)
    : (ko
      ? `현재: ${taskId} (${taskTitle}). 바인딩된 증거 뒤에만 완료하세요.`
      : `Current: ${taskId} (${taskTitle}). Complete only after bound evidence.`);
  const exact = taskId.length > 48;
  const resumeTask = exact
    ? (ko
      ? "곁가지 질문·조향 뒤 위의 정확한 task를 재개하고 최종 검토까지 진행하세요(일시정지·중단·전환 요청 제외)."
      : "After side questions or steers, resume that exact task; advance to final review unless paused, stopped, or switched.")
    : (ko
      ? `곁가지 질문·조향 뒤 ${taskId}를 재개하고 남은 task를 최종 검토까지 진행하세요(일시정지·중단·전환 요청 제외).`
      : `After a side question or steer, resume ${taskId}, then advance remaining tasks to final review unless asked to pause, stop, or switch.`);
  // A prompt the user typed may be a steer, and recording it comes before resuming: the longest form that fits the
  // capsule budget wins, down to the plain resume sentence. A host wrapper (task notification, hand-back, shell
  // command) is no steer and gets no sentence; a payload without prompt text keeps the plain form.
  const target = exact ? (ko ? "위의 정확한 task" : "that exact task") : taskId;
  const steerForms = ko
    ? [
      `조향(범위·가정·end state 변경)이면 먼저 plan의 Steering log S<n>에 적고 goal steer나 goal replan --steer로 기록하세요. 그 뒤나 곁가지 질문 뒤에는 ${target}를 재개해 최종 검토까지 진행하세요(일시정지·중단·전환 제외).`,
      `조향이면 먼저 goal steer나 goal replan --steer로 기록하세요. 그 뒤나 곁가지 질문 뒤에는 ${target}를 재개해 최종 검토까지 진행하세요(일시정지·중단·전환 제외).`,
    ]
    : [
      `If this steers scope, an assumption, or the end state, first log S<n> in the plan and run goal steer or goal replan --steer. After that or a side question, resume ${target} to final review unless paused, stopped, or switched.`,
      `A steer? Record it first: goal steer or goal replan --steer. After that or a side question, resume ${target} to final review unless paused, stopped, or switched.`,
    ];
  const body = [activeHeader, taskRoadmap(ko, state), showTask ? continuation : "", parallelLine(ko, state)].filter(Boolean).join("\n");
  const fits = (line) => body.length + 1 + line.length <= contextLimits.activePromptCapsule;
  const resume = event !== "user-prompt-submit" || prompt === "wrapper"
    ? ""
    : (prompt === "user" ? steerForms.find(fits) ?? resumeTask : resumeTask);
  const baseMessage = showTask && resume ? `${body}\n${resume}` : body;
  const gateNote = approvalGateLine(ko, gatedReady, baseMessage.length);
  const message = gateNote ? `${baseMessage}\n${gateNote}` : baseMessage;
  return contextHookResult({ event, message: withBlocks(message, memory) });
}

// 활성 task 없이 ready task들이 approvalGate 대기 중일 때 700자 캡슐 예산 안에서 대기 task ID와 사용자 승인 규칙을 안내한다.
// 해제 명령은 싣지 않는다: 게이트는 사용자가 DAG 패널에서 승인하거나 에이전트에게 요청할 때만 풀린다.
function approvalGateLine(ko, gatedTasks, usedLength) {
  if (gatedTasks.length === 0) return "";
  const budget = Math.max(0, contextLimits.activePromptCapsule - usedLength - 1);
  if (budget === 0) return "";
  const head = ko ? "사용자 승인 대기: " : "Awaiting user approval: ";
  const tails = ko
    ? [". 게이트를 직접 해제하지 말고 사용자가 DAG 패널에서 승인하거나 요청할 때까지 기다리세요.", ". 게이트를 직접 해제하지 말고 사용자를 기다리세요."]
    : [". Do not release the gate yourself; wait until the user approves in the DAG panel or asks you to.", ". Do not release the gate yourself; wait for the user."];
  const ids = gatedTasks.map((task) => plainText(task.id));
  const moreText = (remaining) => (remaining > 0 ? (ko ? ` 외 ${remaining}개` : ` +${remaining} more`) : "");
  for (const tail of tails) {
    let shown = "";
    let count = 0;
    for (const id of ids) {
      const candidate = count === 0 ? id : `${shown}, ${id}`;
      if (head.length + candidate.length + moreText(ids.length - count - 1).length + tail.length > budget) break;
      shown = candidate;
      count += 1;
    }
    if (count > 0) return `${head}${shown}${moreText(ids.length - count)}${tail}`;
  }
  const tail = tails.at(-1);
  const avail = Math.max(1, budget - head.length - tail.length);
  return clipText(`${head}${clipText(ids[0], avail)}${tail}`, budget);
}

// Only when several tasks run at once: their ids and clipped titles, never the dependency graph.
function parallelLine(ko, state) {
  const active = state.tasks.filter((task) => task.status === "active");
  if (active.length < 2) return "";
  const rest = active.length - contextLimits.parallelTasks;
  const list = active.slice(0, contextLimits.parallelTasks).map((task) => `${clipText(task.id, contextLimits.roadmapTaskId)} (${clipText(task.title, contextLimits.parallelTitle)})`).join(", ") + (rest > 0 ? `, +${rest}` : "");
  return `${ko ? "병렬 active" : "Parallel active"}: ${list}`;
}

function kernelBase(ko) {
  return ko ? "Pota kernel: 루트 MEMORY.md는 선택 사항이며, 있으면 읽으세요." : "Pota kernel: root MEMORY.md is optional; read it when present.";
}

function interruptedContextResult(event, ko, state, memory) {
  const task = state.tasks.find((item) => item.status === "active")
    ?? state.tasks.find((item) => item.status === "pending")
    ?? state.tasks.find((item) => item.status === "blocked");
  const taskContext = task
    ? (ko
      ? `현재 task: ${task.id} (${clipText(task.title, contextLimits.taskTitle)}), 상태 ${task.status}.`
      : `Current task: ${task.id} (${clipText(task.title, contextLimits.taskTitle)}), status ${task.status}.`)
    : (ko ? "현재 task: 없음." : "Current task: none.");
  const blocker = state.goal.blocker ?? task?.blocker ?? (ko ? "없음" : "none");
  const recovery = ko
    ? "goal 상태를 자동으로 바꾸지 마세요. 정확한 context를 복원하고 원인을 처리한 뒤 goal resume을 명시적으로 실행하고 현재 task를 이어가세요."
    : "Do not change goal status automatically. Restore this exact context, address the interruption, then run goal resume explicitly and continue the current task.";
  const message = ko
    ? `${kernelBase(ko)} 정확한 plan: ${state.goal.planId}. ${taskContext} Goal 상태: ${state.goal.status}. Blocker: ${blocker}. ${recovery}`
    : `${kernelBase(ko)} Exact plan: ${state.goal.planId}. ${taskContext} Goal status: ${state.goal.status}. Blocker: ${blocker}. ${recovery}`;
  return contextHookResult({ event, message: withBlocks(message, memory) });
}

export function foreignSessionContextResult({ ko, event, sessionId, index = null }) {
  const claim = typeof sessionId === "string" && sessionId.length > 0
    ? (ko
      ? ` 이 session이 같은 작업을 이어받는 경우(재개·압축·handoff·fork)에만 pota goal claim --session ${JSON.stringify(sessionId)} --root <repoRoot>로 소유권을 넘겨받고 이어가세요.`
      : ` Only if this session continues that same work (resume, compaction, handoff, fork), take ownership with pota goal claim --session ${JSON.stringify(sessionId)} --root <repoRoot>, then continue.`)
    : "";
  const message = ko
    ? `Pota kernel: 루트 MEMORY.md는 선택 사항이며, 있으면 읽으세요. 저장소 goal을 다른 session이 소유합니다. pota goal status로 상태를 확인하고 소유권이 해결될 때까지 Pota 작업을 시작·수정·위임·완료하지 마세요. 그 goal과 무관한 새 요청은 goal을 건드리지 않고 Quick Path로 처리할 수 있습니다.${claim} 이 capsule은 goal, plan, task 상세를 노출하지 않습니다.`
    : `Pota kernel: root MEMORY.md is optional; read it when present. A repository goal is owned by another session. Inspect pota goal status; until ownership is resolved, do not start, edit, delegate, or complete Pota work. A new request unrelated to that goal may proceed on Quick Path without touching it.${claim} This capsule does not expose goal, plan, or task details.`;
  // Repository notes are shared knowledge; plan names would reveal the owner's work, so they never appear here.
  const memory = event === "session-start" ? memoryBlock(ko, index?.memory) : "";
  return contextHookResult({ event, message: withBlocks(message, memory) });
}

// Only when this session's goal lives in another checkout than the hook's cwd: goal commands resolve the root from
// the cwd, so without the path they would act on the wrong checkout. Outside the standing budgets, like the lines below.
export function goalRootLine({ ko, root }) {
  const path = JSON.stringify(plainText(root));
  return ko
    ? `Pota goal root: ${path} (이 저장소의 다른 worktree). 모든 goal 명령에 --root ${path}를 붙이세요.`
    : `Pota goal root: ${path} (another worktree of this repository). Pass --root ${path} to every goal command.`;
}

// A conditional SessionStart line outside the standing budgets (340 characters); the prefix stays English in both
// locales because delegation.md names the line by it. threshold is the capped stronger tier under a model ceiling.
export function mainModelLine({ ko, model, tier, host, threshold = "stronger" }) {
  const name = clipText(plainText(model), contextLimits.mainModel);
  const stronger = strongerModel(host, threshold);
  return ko
    ? `Pota main model: ${name} (${tier} tier, ${threshold} 미만). Heavy Path에서만 계획·트리아지와 최종 리뷰를 ${stronger} 이상 subagent에 위임하고 goal assign --model로 기록하세요. 기록이 없으면 triage-plan 완료와 goal finish가 거부됩니다(우회: --allow-main-model <reason>). Quick·Light Path는 이 모델로 진행합니다. 상세: delegation.md "Main Model Gate".`
    : `Pota main model: ${name} (${tier} tier, below ${threshold}). Heavy Path only: dispatch planning/triage and final review to a subagent on ${stronger}+ and record goal assign --model, or triage-plan/goal finish fail (bypass: --allow-main-model <reason>). Quick/Light run here. See delegation.md "Main Model Gate".`;
}

// The user-facing systemMessage (240 characters), shown when the record is written or the model changes.
export function mainModelNotice({ ko, model, host, threshold = "stronger" }) {
  const name = clipText(plainText(model), contextLimits.mainModel);
  const stronger = strongerModel(host, threshold);
  return ko
    ? `Pota: 이 세션의 main 모델(${name})은 ${threshold} tier 미만입니다. Heavy Path의 계획·트리아지·리뷰는 ${stronger} 이상 subagent에 위임됩니다. 모델을 바꾸면 늦어도 다음 세션 시작 때 반영됩니다.`
    : `Pota: this session runs on ${name}, below the ${threshold} tier. On Heavy Path, planning, triage, and review go to subagents on ${stronger} or higher. A model switch is picked up by the next session start.`;
}

function strongerModel(host, threshold = "stronger") {
  return Object.hasOwn(MODEL_TIER_BY_HOST, host ?? "") ? MODEL_TIER_BY_HOST[host][threshold] : `the ${threshold} tier`;
}

// A conditional SessionStart line (380 characters) while a model ceiling is set. The hook does not know the host, so
// the line names all three hosts' values; the prefix stays English in both locales.
export function modelCeilingLine({ ko, ceiling, fallback = null }) {
  if (!Object.hasOwn(MODEL_CEILING_WORK, ceiling ?? "")) return null;
  const [cc, cx, ag] = ["claude-code", "codex", "antigravity"].map((host) => MODEL_TIER_BY_HOST[host][ceiling]);
  const head = `Pota model ceiling: ${ceiling} (Claude Code ${cc}, Codex ${cx}, Antigravity ${ag}).`;
  const work = MODEL_CEILING_WORK[ceiling][ko ? "ko" : "en"];
  const temporary = fallbackSuffix({ ko, fallback });
  return ko
    ? `${head}${temporary} 이보다 높은 모델로 dispatch하지 마세요. ${work}도 이 모델로 실행하고, 넘긴 값을 goal assign --model로 기록하면 게이트를 통과합니다. skill 문구의 tier 값보다 이 줄이 우선합니다. 상세: delegation.md "Model Ceiling".`
    : `${head}${temporary} Never dispatch above it: ${work} runs on that model; pass and record that value (goal assign --model) and the gates accept it. This overrides tier values in skill text. See delegation.md "Model Ceiling".`;
}

// Set by Pota after a rejected dispatch, not by the user: name the model and when the ceiling lifts by itself.
function fallbackSuffix({ ko, fallback }) {
  if (!fallback?.until) return "";
  const model = JSON.stringify(clipText(plainText(fallback.unavailableModel ?? "?"), 24));
  const until = fallback.until.slice(0, 16).replace("T", " ");
  return ko
    ? ` 임시 상한: ${model} 위임이 한도·접근 문제로 거부되어 Pota가 ${until} UTC까지 낮췄습니다.`
    : ` Temporary: a ${model} dispatch was rejected (usage limit or access), so Pota lowered it until ${until} UTC.`;
}

const MODEL_CEILING_WORK = {
  stronger: { en: "strongest-tier work (Heavy design)", ko: "strongest tier 작업(Heavy 설계)" },
  balanced: {
    en: "stronger- and strongest-tier work (planning, triage, review, Heavy work)",
    ko: "stronger·strongest tier 작업(계획·트리아지·리뷰·Heavy 작업)",
  },
};

// The user-facing systemMessage (240 characters) on every SessionStart while the setting is invalid.
export function modelCeilingInvalidNotice({ ko, source, value }) {
  // An unpaired surrogate becomes U+FFFD so JSON.stringify cannot expand it to a six-character escape.
  const shown = JSON.stringify(clipText(plainText(value).replace(LONE_SURROGATE, "\uFFFD"), contextLimits.modelCeilingValue));
  const where = source === "config" ? "config.json \"modelCeiling\"" : "POTA_MODEL_CEILING";
  return ko
    ? `Pota: 모델 상한 값 ${shown}(${where})이 올바르지 않습니다. balanced 또는 stronger(또는 sonnet·opus 같은 모델 이름)를 쓰세요. 상한은 적용되지 않습니다.`
    : `Pota: model ceiling ${shown} (${where}) is not valid; use balanced or stronger (or a model name such as sonnet or opus). No ceiling is applied.`;
}

// Appends a context line and joins a user message onto any systemMessage already present, so several notices keep
// their order instead of replacing each other.
export function appendNotice(result, line, userMessage = null) {
  let next = result;
  if (line) {
    const specific = result.hookOutput?.hookSpecificOutput;
    next = {
      ...result,
      message: `${result.message}\n${line}`,
      hookOutput: specific
        ? { ...result.hookOutput, hookSpecificOutput: { ...specific, additionalContext: `${specific.additionalContext}\n${line}` } }
        : result.hookOutput,
    };
  }
  if (userMessage) {
    const systemMessage = [next.hookOutput?.systemMessage, userMessage].filter(Boolean).join("\n");
    next = { ...next, hookOutput: { ...next.hookOutput, systemMessage } };
  }
  return next;
}

function withBlocks(message, ...blocks) {
  return [message, ...blocks].filter(Boolean).join("\n");
}

// Lists repository notes as "- name: summary" while they fit; past the line or character limit it falls back to
// one names-only line so every note stays discoverable, counting whatever does not fit.
function memoryBlock(ko, memory) {
  if (!(memory?.count > 0)) return "";
  const entries = Array.isArray(memory.entries) ? memory.entries : [];
  const header = ko
    ? "저장소 메모리 — docs/memory/<name>.md (색인: MEMORY.md), 작업에 필요한 것만 읽으세요:"
    : "Repo memory — docs/memory/<name>.md (index: MEMORY.md); read only what the task needs:";
  const drift = memory.drift ? (ko ? "(색인이 오래됨: pota memory index 실행)" : "(index out of date: run pota memory index)") : "";
  const name = (entry) => clipText(plainText(entry.name), contextLimits.indexName);
  if (entries.length >= memory.count && entries.length <= contextLimits.memoryLines) {
    const lines = entries.map((entry) => clipText(entry.summary ? `- ${name(entry)}: ${plainText(entry.summary)}` : `- ${name(entry)}`, contextLimits.memoryLine));
    const block = withBlocks(header, ...lines, drift);
    if (block.length <= contextLimits.memoryBlock) return block;
  }
  const more = (count) => (count > 0 ? (ko ? ` 외 ${count}개(MEMORY.md 참조)` : ` +${count} more in MEMORY.md`) : "");
  const budget = contextLimits.memoryBlock - header.length - 1 - (drift ? drift.length + 1 : 0);
  let names = "";
  let shown = 0;
  for (const entry of entries) {
    const candidate = shown === 0 ? name(entry) : `${names}, ${name(entry)}`;
    if (candidate.length + more(memory.count - shown - 1).length > budget) break;
    names = candidate;
    shown += 1;
  }
  return withBlocks(header, `${names}${more(memory.count - shown)}`.trim(), drift);
}

// One line for idle sessions. Over budget it drops latest names from the end, then reduces active names to a count.
function planBlock(ko, plans) {
  if (!plans) return "";
  const archive = plans.archive ? (ko ? ", 이전 항목: docs/plan/ARCHIVE.md" : ", older: docs/plan/ARCHIVE.md") : "";
  const head = ko
    ? `계획 — docs/plan/<name>.md (색인: PLAN.md${archive}): 파일 ${plans.files}개`
    : `Plans — docs/plan/<name>.md (index: PLAN.md${archive}): ${plans.files} files`;
  const close = ko ? " 비슷한 작업을 계획하기 전에 관련 계획을 확인하세요." : " Check related plans before planning similar work.";
  const names = (list) => (Array.isArray(list) ? list : []).slice(0, contextLimits.planNames).map((item) => clipText(plainText(item), contextLimits.indexName));
  const active = names(plans.active);
  const latest = names(plans.latest);
  const activeLabel = ko ? "진행 중" : "active";
  const latestLabel = ko ? "최근 완료" : "latest completed";
  const render = (activePart, latestNames) => {
    const parts = [head, activePart, latestNames.length > 0 ? `${latestLabel}: ${latestNames.join(", ")}` : ""];
    return `${parts.filter(Boolean).join("; ")}.${close}`;
  };
  const activeNames = active.length > 0 ? `${activeLabel}: ${active.join(", ")}` : "";
  const activeCount = active.length > 0 ? `${activeLabel}: ${plans.active.length}` : "";
  const candidates = [
    ...Array.from({ length: latest.length + 1 }, (_, dropped) => render(activeNames, latest.slice(0, latest.length - dropped))),
    render(activeCount, []),
  ];
  return candidates.find((line) => line.length <= contextLimits.planBlock) ?? render("", []);
}

function taskRoadmap(ko, state) {
  const formatTask = (task, index) => `${index + 1}. ${clipText(task.id, contextLimits.roadmapTaskId)} [${task.status}] ${clipText(task.title, contextLimits.taskTitle)}`;
  if (state.tasks.length <= contextLimits.roadmapWindow) {
    return `${ko ? "작업 단계" : "Work steps"}:\n${state.tasks.map(formatTask).join("\n")}`;
  }

  const currentIndex = Math.max(0, state.tasks.findIndex((task) => task.status === "active" || task.status === "pending"));
  const counts = Object.fromEntries([...TASK_STATUS_NAMES].map((status) => [status, state.tasks.filter((task) => task.status === status).length]));
  const countSummary = Object.entries(counts).filter(([, count]) => count > 0).map(([status, count]) => `${status} ${count}`).join(", ");
  const omitted = state.tasks.length - 1;
  const header = ko
    ? `작업 단계 (${state.tasks.length}개; ${countSummary})`
    : `Work steps (${state.tasks.length}; ${countSummary})`;
  const omission = ko ? `… ${omitted}개 단계 생략` : `… ${omitted} steps omitted`;
  const currentPosition = currentIndex + 1;
  const upcoming = state.tasks.slice(currentIndex + 1).filter((task) => task.status === "pending").slice(0, 2)
    .map((task) => clipText(task.id, contextLimits.roadmapTaskId));
  const next = upcoming.length > 0 ? `; ${ko ? "다음" : "next"} ${upcoming.join(", ")}` : "";
  return `${header}. ${ko ? `현재 위치 ${currentPosition}` : `Current position ${currentPosition}`}; ${omission}${next}`;
}

function contextHookResult({ event, message }) {
  return {
    status: 0,
    message,
    hookOutput: {
      hookSpecificOutput: {
        hookEventName: event === "session-start" ? "SessionStart" : "UserPromptSubmit",
        additionalContext: message,
      },
    },
  };
}

function activeGoalCompletionMessage(ko, state) {
  const goalTitle = clipText(state.goal.title, contextLimits.goalTitle);
  return ko
    ? `활성 목표 "${goalTitle}"의 모든 task가 완료되었습니다. 완료 기준을 확인하고 명시적으로 complete 상태로 전이하세요.`
    : `All tasks for active goal "${goalTitle}" are complete. Verify criteria and explicitly transition the goal to completed.`;
}

const TASK_STATUS_NAMES = ["active", "pending", "blocked", "completed"];

// Clips by UTF-16 length, the unit of the character budgets, without splitting a surrogate pair.
function clipText(value, maxLength) {
  const text = String(value ?? "");
  if (text.length <= maxLength) return text;
  let end = maxLength - 1;
  if (/[\uD800-\uDBFF]/.test(text[end - 1] ?? "")) end -= 1;
  return `${text.slice(0, end)}…`;
}

// Note names, summaries, and plan names are repository text: control characters and line separators become spaces
// so they cannot start a new line in the capsule or hide text from the reader.
const UNSAFE_TEXT = /[\u0000-\u001f\u007f-\u009f\u{2028}\u{2029}]/gu;
const LONE_SURROGATE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g;

function plainText(value) {
  return String(value ?? "").replace(UNSAFE_TEXT, " ");
}
