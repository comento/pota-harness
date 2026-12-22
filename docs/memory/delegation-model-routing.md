# Domain: delegation-model-routing

Summary: 작업별 모델 4-tier·호스트별 값, effort 라우팅, dispatch 기록과 완료 게이트(effort·설계 모델). 위임 규칙이나 goal assign을 바꿀 때 읽는다.
Paths: scripts/pota-model-tier.mjs, scripts/pota-model-ceiling.mjs, skills/pota-plan/delegation.md, skills/pota-work/delegation.md

## Scope

위임 정책 정본 `skills/pota-plan/delegation.md`(work 쪽은 `skills/pota-work/delegation.md`)와 이를 강제하는 `scripts/pota-goal-operations.mjs`, `scripts/pota-goal-cli.mjs`, `scripts/pota-goal-policy.mjs`. 문구를 옮길 표면은 `policy-surfaces.md`.

## Facts

### 모델 tier와 effort

| tier | 용도 | Claude Code | Codex | Antigravity |
| --- | --- | --- | --- | --- |
| fast | 읽기 전용 탐색·요약 | `haiku` | `gpt-6-luna` | `flash_lite` |
| balanced | Light 구현·일상 검증 | `sonnet` | `gpt-6.1-terra` | `flash` |
| stronger | 계획·트리아지·Heavy 구현·리뷰·최종 검증 | `opus` | `gpt-6-sol` | `pro` |
| strongest | Heavy 설계만 | `opus`, 5.2보다 새로운 Fable부터 `fable` | `gpt-6-astra` | `pro` |

- Claude Code 설계 모델(2.19.0): 에이전트가 자기 시스템 프롬프트의 Fable 모델 ID를 보고 5.2보다 높으면 `fable`, 아니거나 없으면 `opus`로 보낸다. 한 tier 상향 재위임도 그때까지 `opus`에서 멈춘다. 코드 표의 strongest 값은 `fable` 그대로 둔다. `opus`로 바꾸면 `fable`이 미분류가 되고, 상한값 `opus`가 "상한 없음"이 되며, 자동 하향이 거부된 `opus`를 다시 고른다. 대신 `designTier(host, ceiling)`(`scripts/pota-model-tier.mjs`)이 설계 게이트의 호스트별 최저 tier를 정한다(`claude-code`는 `stronger`, 나머지는 `strongest`). CLI는 호스트의 Fable 버전을 볼 수 없어 두 값을 모두 받는다. 근거: `docs/plan/design-model-opus.md`. 고정: `test/token-efficiency.test.mjs` "Claude Code design uses opus until…", `test/goal-effort.test.mjs`.

출처: `skills/pota-plan/delegation.md` "Model and Reasoning Effort Routing". 코드 정본은 `scripts/pota-model-tier.mjs`의 `MODEL_TIER_BY_HOST`이고, `STRONGEST_MODEL_BY_HOST`는 그 strongest 열에서 파생돼 `scripts/pota-goal-state-validation.mjs`가 re-export한다. 두 `delegation.md`의 4-tier 전체는 `test/main-model-gate.test.mjs` "the code tier table matches both delegation.md routing sections"가, strongest 값은 `test/goal-effort.test.mjs` "the code strongest table matches…"가 검사한다.

- effort: Light 계획·구현·검증 `medium`, Heavy 계획·리뷰·구현 `high`, 최종 검증·리뷰 `xhigh`. 허용 값은 `low|medium|high|xhigh|max`와 `inherited`다. 출처: 같은 절, `pota-goal-state-validation.mjs:25-27`.
- 모든 새 dispatch는 effort와 model을 host 옵션으로 넘긴다. Claude Code는 Agent `effort`·`model`이다. `subagent_type: "fork"`는 둘 다 무시하므로 라우팅된 작업에 쓰지 않는다. Antigravity 기본 위임은 `invoke_subagent`(`Model` tier enum만 있고 effort 옵션이 없어 effort가 `inherited`)이며, `swarm` 도구가 있는 환경에서 구체 모델·effort 접미사(`-medium`, `-high`, `-xhigh`) 지정이 필요할 때는 선택적으로 `swarm(action: "models")` 확인 후 `swarm(action: "add", model: ...)`로 dispatch하고 `goal assign --model <value> --model-source host-option --host antigravity`로 기록할 수 있다.
- Effective 판정: 넘기고 거부되지 않았으면 요청값이다. 넘기지 않았으면 `not-applied: <reason>`이다. `inherited`는 호스트에 옵션이 없을 때만 쓴다.
- Effective model은 넘긴 값과 worker가 자기 시스템 프롬프트에서 보고한 정확한 모델 ID로 기록한다(예: `opus (claude-opus-5-5)`). ID가 없으면 `unreported`이고 추측하지 않는다.
- 모델이나 effort를 바꾸는 재위임(한 tier 상향, Light→Heavy 승격, 경로 변경)은 반드시 새 dispatch다. 기존 subagent를 `SendMessage`로 이어 쓰면 처음 값이 유지된다.
- 하위 tier worker가 gate에 실패하면 blocker 전에 한 tier 올려 다시 보낸다.
- host task-list 도구(`update_plan`, `create_goal`, `wrap_up`)는 main만 호출한다. subagent는 건너뛰고 최종 보고에 적는다.
- 라우팅은 dispatch 단위다. 전역·사용자 설정 파일은 바꾸지 않는다. `MEMORY.md`나 계획에 `Model routing: inherited`가 있으면 작업별 선택을 끈다.

### 기록 명령과 게이트(코드가 강제)

- 기록: `goal assign --task <id> --agent <id> --effort <v> --effort-source host-option|inherited|not-applied [--route heavy]`. 설계 task는 `--kind design --model <v> --model-source host-option --host claude-code|codex|antigravity`, 실제 ID는 `--effective-model <id|unreported>`로 기록한다. 생략한 옵션은 기존 값을 유지한다. 출처: `pota-goal-cli.mjs:273`, `pota-goal-operations.mjs:236-280`.
- Heavy effort 게이트: 배정된 Heavy task가 effort 없음, `not-applied`, `inherited`이면 `goal task --status completed`와 `goal finish`를 거부한다. 우회는 두 명령 모두 `--allow-inherited-effort <reason>`이다. Light와 미배정(main 직접) task는 검사하지 않는다. 출처: `pota-goal-operations.mjs:207-214`, `pota-goal-operations-evidence.mjs`, `test/goal-effort.test.mjs` 77·101·127행.
- 설계 게이트:
  - `kind: "design"` task는 `--model-source host-option`으로 기록된 호스트별 설계 값(`claude-code`는 `opus`·`fable`, `codex`는 `gpt-6-astra`, `antigravity`는 `pro`)이어야 완료된다. `--host`를 주면 그 호스트의 값만, 생략하면 모든 호스트의 값을 허용한다. Antigravity(`--host antigravity` 또는 `--host` 생략 시 Antigravity 분류)에서는 `pro`뿐 아니라 `classifyModel(model, "antigravity")?.tier`가 요구 floor(상한 없으면 `strongest`=`gemini-4-carbon*`·`gemini-4-argon*`, 상한 `stronger`이면 `stronger` 이상)에 도달한 Antigravity 모델도 통과한다(`--host claude-code`와 `--host codex`는 기존 정확 일치 유지).
  - 배정된 Heavy task는 goal 안에 완료된 design task가 있어야 완료된다. 2.12.2부터 두 경우를 더 인정한다. 출처: `precedesDesign`, `designSourcePlan`, `planHasCompletedDesign`, `test/goal-effort.test.mjs`.
    - 설계보다 먼저 끝나야 하는 task(`triageDecision`이 필요한 task, 끝나지 않은 design task가 의존하는 task)는 검사하지 않는다.
    - 계획의 `Design source: docs/plan/<이전 계획>.md`가 이 저장소의 goal 이력에서 design task와 함께 완료된 계획이면 통과한다. 다른 저장소의 설계, API 명세, 커밋 되돌리기는 기록이 없어 우회를 쓴다.
    - 근거: 45일 동안 다른 저장소 세션 6개에서 우회가 30회 쓰였고 사유 대부분이 이 두 경우와 검증·되돌리기였다.
  - 둘 다 `--allow-no-design-model <reason>`으로 우회한다.
  - 출처: `pota-goal-operations.mjs:216-233`, `test/goal-effort.test.mjs` 248·279·450·474행.
- 경고(차단 아님):
  - Heavy task를 effort 없이 assign하면 stderr 경고를 낸다.
  - `effectiveModel`이 넘긴 model 이름을 포함하지 않으면 불일치 경고를 낸다(`unreported`는 제외).
  - Stop·SubagentStop은 배정됐는데 `effortSource`가 비어 있으면 문장을 덧붙인다.
  - 출처: `pota-goal-cli.mjs:118-125`, `scripts/pota-goal-policy.mjs:53-57`.
- `ESCALATE:` 반환(2.4.0): worker가 자기 tier로 끝낼 수 없으면 final report 첫 줄을 `ESCALATE: <reason>`으로 시작하고, orchestrator는 실패한 게이트와 같게 한 tier 위로 새 dispatch하며(모델 상한에서 멈춤) Evidence에 `Escalation:` 줄을 남긴다. 출처: `skills/pota-work/delegation.md`, `test/policy-additions.test.mjs`.
- Heavy `planReview`(2.4.0): `heavy-design` task는 `designRecord`와 함께 `planReview` 증거가 필요하다. stronger tier의 별도 읽기 전용 리뷰어가 기본적으로 승인하고 저장소 근거로 확인한 blocker만 반려하며 재검토는 한 번이다. 출처: `skills/pota-plan/heavy-path.md`, `test/policy-additions.test.mjs`.
- `goal replan`은 바뀐 task의 effort·model 기록을 초기화한다. `goal stats`는 route·effort를 보이고, model 필드는 설정됐을 때만 보인다. 출처: `test/goal-effort.test.mjs` 203·359·367·538행.

### 자동 하향(2.12.1)

- 위임한 모델이 사용 한도나 접근 권한 문제로 거부되면 `<POTA_HOME>/model-fallback.json`에 `{ ceiling, unavailableModel, reason, recordedAt, until }`을 기록한다. strongest 모델은 stronger로, stronger 모델은 balanced로 낮추고, balanced·fast 모델은 기록하지 않는다(상한으로 fast를 받지 않는 기존 규칙). 이미 더 낮은 기록이 유효하면 그대로 둔다. 출처: `scripts/pota-model-fallback.mjs`, `test/model-fallback.test.mjs`.
- 오류 판정은 `isModelUnavailableError`(usage·rate·weekly·account limit, quota, billing, not available, does not have access, 한국어 "사용 한도" 등)다. 과부하(`529`, `overloaded`)와 timeout은 하향하지 않는다. 실제 모델별 한도 오류 문구는 확인하지 못해(Claude Code 2.1.327 바이너리에서 찾지 못함) 넓게 잡았다.
- `resolveModelCeiling({ purpose })`이 사용자 설정과 기록 중 낮은 쪽을 고른다(`source: "fallback"`, `fallback` 필드). `purpose: "dispatch"`(hook의 SessionStart 줄)는 `until`(기본 5시간, `--hours` 최대 168)까지, `"gate"`(goal CLI의 설계·main 모델 게이트)는 `recordedAt` 뒤 7일까지 센다. 위임 중 기록이 만료돼 이미 받아들인 낮은 모델이 게이트에서 거부되는 일을 막기 위해서다. 사용자 설정 파일은 건드리지 않는다.
- 기록 경로: Claude Code는 `hooks/hooks.json`의 `PostToolUseFailure`(matcher `^(Agent|Task)$`) → `pota-state.mjs post-tool-use-failure claude`가 `tool_input.model`과 `error`를 보고 기록한 뒤 `hookSpecificOutput.additionalContext`로 다시 위임할 모델을 알린다. `hooks/codex.json`에는 넣지 않았다(Codex hook 승인이 선언에 묶여 재승인이 필요하고, Codex에 같은 이벤트가 있는지 확인하지 않았다). Codex·Antigravity와 수동 기록은 `pota model unavailable <model> [--hours n] [--host h] [--reason text]`, 확인·해제는 `pota model status|clear`.
- 표시: SessionStart 상한 줄 끝에 임시 상한과 만료 시각(UTC)을 붙이고(이 경우 380자 예산을 넘어 최대 약 520자), `pota doctor`가 `model-fallback:` 줄을 `plugin-auto-update:` 앞에 보인다.
- 실제 한도 거부로 hook이 발동하는 것은 확인하지 못했다(이 컴퓨터의 Fable 한도가 100%가 아니었다). hook 진입점은 payload를 stdin으로 넣어 실행해 확인했다.

### main 모델 게이트

- 적용 범위(2.6.0): goal에 `route: "heavy"` task가 하나도 없으면 G-plan·G-review 모두 통과한다. Quick·Light Path는 main 모델로 진행한다. 이유: balanced·fast main이 한 줄 수정에도 stronger 위임을 강제받아 시간과 비용만 늘었다(`docs/plan/defect-triage-exits.md`). 캡슐 줄과 알림도 "Heavy Path에서만"이라고 말한다. 출처: `pota-goal-operations.mjs` `ensureMainModelPlanning`·`ensureMainModelReview`.
- 분류: `classifyModel(value, host)`(`scripts/pota-model-tier.mjs`)가 ID를 tier로 바꾼다. Claude Code는 family 토큰(`haiku|sonnet|opus|fable`)이 영숫자 경계로 정확히 1개일 때, Codex는 slug가 `[a-z0-9.]` 밖 경계로 정확히 1개일 때, Antigravity는 enum(`flash_lite`·`flash`·`pro`, `pro`는 strongest)과 실제 Antigravity 세션/swarm 모델 ID(`fast`: `gemini-*-flash-lite`, `balanced`: `gemini-4-hydrogen*`·`gemini-*-flash`·`gpt-oss-*`, `stronger`: `gemini-4-neon*`·`gemini-pro-orchestrator*`, `strongest`: `gemini-4-carbon*`·`gemini-4-argon*`, `--host antigravity`일 때 `claude-sonnet-*`→`balanced`·`claude-opus-*`→`stronger`)를 분류한다. `gemini-3-pro`·`opusplan`·`default`·두 토큰·표에 없는 값은 `null`이며 `parseModelCeiling("pro")`도 계속 무효다. 출처: `test/main-model-gate.test.mjs` "model tiers classify…".
- 기록: SessionStart(Codex는 UPS도) payload `model`이 fast·balanced면 hook이 payload `session_id` 키로 세션별 파일 `main-model-<sha256 앞 16자>.json`에 남긴다. stronger 이상·미지의 값은 그 세션 파일을 지우고, `model` 필드가 없으면 아무것도 하지 않는다. `agent_id`가 있는 payload는 무시한다. 출처: `scripts/pota-state.mjs` `observeMainModel`.
- G-plan: 그 기록이 있는 세션에서 `requiredEvidence`에 `triageDecision`이 있는 task를 완료(`goal task --status completed`, `goal finish`의 active task 완료)하려면 그 task에 `--model-source host-option`이고 `--host` 기준 stronger 이상인 model 기록이 있어야 한다.
- G-review: 같은 세션에서 `goal finish`·`goal complete`는 `kind: "review"` task 중 같은 조건의 기록이 하나 있어야 한다. `goal finish`는 검증 명령 실행 전에 먼저 검사하고, "tasks remain" 오류가 게이트보다 먼저다. 기록 명령은 `goal assign <task> --kind review --agent <id> --model <v> --model-source host-option --host <h>`다.
- 우회: `--allow-main-model <reason>`(`goal task`·`finish`·`complete`만). 상태에 저장하지 않고 성공 뒤 stderr `Pota warning: main-model gate bypassed for goal <command>: <reason>`를 낸다. 완료가 아닌 전이에 주면 오용 오류다.
- 세션 키: CLI는 `CLAUDE_CODE_SESSION_ID` → `goal.ownerSessionId` → 없음(게이트 없음). hook은 payload `session_id`만 쓴다. Codex는 `goal start --session`이 있어야 게이트가 걸린다.
- fail-open: 기록 파일 없음·손상·symlink·디렉터리·저장 `sessionKey` 불일치·다른 세션·키 없음·저장 model이 stronger 이상이면 통과한다. 저장된 `tier`는 믿지 않고 다시 분류한다. 출처: `pota-goal-operations.mjs` `ensureMainModelPlanning`·`ensureMainModelReview`, `test/main-model-gate.test.mjs` "planning and goal completion pass without a record, with an unrelated session, or with no session key", "a below-stronger main model blocks completing a triageDecision task until a stronger dispatch or a waiver", "goal finish refuses before running verification, and goal complete refuses, without a stronger review dispatch", "the gate keys on CLAUDE_CODE_SESSION_ID, then the goal owner, else nothing".
- 전역 끄기: `POTA_MAIN_MODEL_GATE`가 `0|false|off|no`(trim, 대소문자 무시, `POTA_LEGACY_MIGRATION`·`POTA_COMMENT_CHECKER`와 같은 규칙)면 hook은 관찰·기록·캡슐 줄·알림을 하지 않고, CLI 두 게이트는 기록을 읽지 않고 통과한다. stronger tier를 쓸 수 없는 계정이나 세션 모델을 그대로 쓰기로 한 사용자용이다. hook은 `process.env`, CLI는 `runGoalCli`의 `env`를 본다. 출처: `pota-goal-state.mjs` `mainModelGateEnabled`, `test/main-model-gate.test.mjs` "POTA_MAIN_MODEL_GATE off lets triage completion, goal finish, and goal complete pass despite a below-stronger record".

### 모델 상한

- 출처: `POTA_MODEL_CEILING`(env)과 `<POTA_HOME>/config.json`의 `"modelCeiling"`. env가 비어 있지 않으면 env가 결정하고(무효여도 config로 내려가지 않는다), 아니면 config 키를 본다. 읽을 수 없는 `config.json`(없음·symlink·디렉터리·깨진 JSON·배열)은 조용히 상한 없음이다. 설정 CLI는 없고 사용자가 손으로 적는다. 에이전트는 env 접두나 `config.json` 편집으로 상한을 설정하지 않는다(정책으로만 금지). 출처: `scripts/pota-model-ceiling.mjs` `resolveModelCeiling`.
- 파싱(`parseModelCeiling`, `scripts/pota-model-tier.mjs`): trim·소문자 뒤 tier 이름이면 그 tier, 아니면 `classifyModel`(host 미지정)의 tier. `balanced`·`stronger`는 상한, `strongest`(`fable`·`gpt-6-astra`)는 상한 없음(알림 없음), `fast`·`pro`·분류 실패·비문자열은 무효다. `pro`(대소문자 무관)는 Antigravity strongest로 분류되지만 구독 요금제 "Pro"와 혼동되므로 상한 값으로서만 무효다(설계 기록과 다른 점이다. `classifyModel`과 게이트의 `pro` 취급은 그대로다). 무효는 상한 없음(지금과 같은 엄격한 동작)에 알림만 낸다: hook은 SessionStart마다 `systemMessage`, CLI는 게이트 명령에서 stderr `Pota warning: ignoring invalid model ceiling …` 1줄.
- 유효 tier = `min(tier, 상한)`(`effectiveTier`). 설계 게이트는 `modelsAtOrAbove(host, designTier(host, ceiling))` 목록과 완전 일치를 본다(`--host claude-code`면 상한이 없거나 `stronger`일 때 `opus | fable`, `--host` 생략·상한 없음이면 `opus | fable | gpt-6-astra | pro`). main 모델 게이트의 floor는 `effectiveTier("stronger", ceiling)`이고, 기록을 다시 분류하므로 상한 없이 기록된 `sonnet` 세션도 상한 `balanced`의 CLI에서는 통과한다. 상한 `balanced`면 fast main 세션만 게이트가 걸리고 balanced dispatch가 통과한다.
- CLI는 `goal task`의 상태 변경, `goal finish`, `goal complete`에서만 상한을 1회 읽는다(`status`·`assign`·`verify`·`pause` 등은 읽지 않는다). 라이브러리(`setTaskStatus`·`transitionGoal`·`finishGoal`)는 `modelCeiling` 옵션만 보고 env를 읽지 않는다. 상한은 goal 상태·이력에 저장하지 않는다.
- 게이트 에러: 상한이 있으면 ` (model ceiling <tier>)`가 붙고, 끝에 상한 설정 힌트(`POTA_MODEL_CEILING=<options>`, 설계 게이트는 `stronger|balanced`, 대상 호스트의 설계 tier가 모두 `stronger`면 `balanced`, main 게이트 2종은 `balanced`)가 붙는다. 상한이 `balanced`면 힌트를 생략한다. 설계 게이트 에러 2종("has no recorded design model" 포함)의 dispatch 대상은 호스트별 설계 tier 모델(상한이 있으면 상한 tier 모델)이다. `--host`가 없으면 세 호스트 값을 `opus | gpt-6-astra | pro` 꼴로 나열한다. "no completed design task" 에러는 바뀌지 않는다.
- `goal assign`의 불일치 경고는 `--effective-model`의 tier가 넘긴 model보다 낮을 때만 호스트 대체 문장을 덧붙이고, 상한 안내("if this account cannot use <model>…")는 넘긴 model이 stronger 이상일 때만 붙인다.
- 정책: 상한 줄이 있으면 상한보다 높은 tier는 상한 tier의 모델로 dispatch·기록하고 `Requested model`에 `(ceiling <tier>)`를 적는다. 상한 줄이 없을 때 모델 사유로 dispatch가 거부되면 같은 모델을 재시도하지 않고 한 tier 낮춰 새 dispatch한 뒤 해당 waiver로 닫는다. worker가 낮은 tier ID를 보고하면 결과를 유지하고 `--effective-model`과 계획 Evidence의 `Model substitution:` 줄로 남긴다. 두 경우 모두 사용자에게 한 번 알리고 상한 설정을 안내한다. `resolvedModel` 관측은 하지 않는다(known limit: 게이트는 요청값만 본다).
- 출처: `skills/pota-plan/delegation.md` `## Model Ceiling`, `test/model-ceiling.test.mjs`, 설계 기록 `docs/plan/available-model-ceiling.md` `## Heavy Design`.

## Policy

- 계획의 Agent Assignments에 task별 Requested/Effective model과 effort를 적고, dispatch 직후 `goal assign`으로 같은 값을 남긴다. 기록만 하고 넘기지 않는 것은 결함이다.
- main이 inline으로 Heavy 작업을 하면 effort를 host 옵션으로 줄 수 없다. 이때는 waiver 사유를 기록한다.
- 경로를 바꾸면 계획, `goal replan` roadmap, host UI plan, effort profile을 함께 다시 계산한다. 완료 task의 기록은 감사 이력으로 둔다.

## References

- `node --test test/goal-effort.test.mjs test/contract-parity.test.mjs`
- 출처 계획: `docs/plan/per-task-model-routing.md`, `docs/plan/dispatch-effort-enforcement.md`, `docs/plan/heavy-design-model-routing.md`, `docs/plan/delegation-model-identity-rules.md`
