# Plan: github-issues-88-92

## Plan Phase

- Initial: decision-complete for `triage-plan`; not implementation-ready.
- Finalized: decision-complete for implementation (2026-12-11, triage와 사용자 답변 4건 반영).
- Codex UI synchronization: Claude Code 세션이라 `update_plan`/`create_goal`(Codex)은 없다. 데스크톱 앱의 작업 목록(`mcp__ccd_turn__update_plan`)에 같은 순서로 반영했다.

## Goal

열린 GitHub 이슈 5건(comento/pota-harness #88~#92)을 각각 근거로 확인하고, 확인된 것은 고치고 테스트로 고정하며, 확인되지 않은 것은 근거와 함께 이슈에 답한다.

- Goal ID: `goal-github-issues-88-92`
- Plan ID: `plan-github-issues-88-92`
- Runtime resources: `pota://` resources resolved by the installed Pota version; do not record a user-specific absolute plugin path.
- Completion criteria (advisory text; Pota does not enforce it — completion is gated only by required evidence): 이슈마다 완료 기준이 충족됐거나, 충족하지 못한 이유가 근거와 함께 기록돼 있다. `npm run check`가 통과한다.
- Required goal evidence: `finalReview`
- Terminal state: `completed`, `paused`, `blocked`, or `cancelled` (an `active` goal is never complete).

## Request Brief

- Original request: 깃헙 이슈를 확인하고 모두 수정해줘.
- Interpreted outcome: 열린 이슈 #88, #89, #90, #91, #92 각각에 대해 (a) 보고된 현상을 코드·테스트·세션 기록으로 확인하고 (b) 확인된 결함·개선은 구현과 테스트로 반영하며 (c) 원인이 확인되지 않거나 측정이 요구된 항목은 측정값·근거를 기록한다.
- End state: 2.13.1로 dev PR 병합 → main PR 병합 → `v2.13.1` 태그 푸시 → 이 맥의 로컬 설치본 갱신과 확인(사용자 답변 Q1).
- Scope: `scripts/pota-state.mjs`, `scripts/pota-goal-policy.mjs`, `scripts/pota-state-hook.mjs`, `scripts/pota-comment-checker.mjs`와 그 테스트, `docs/memory/hook-context.md`, 필요한 skill·agent 문구. triage에서 확정한다.
- Non-scope: #88 제안 3(같은 작업을 포타 없이 한 세션과 압축 횟수 비교)은 통제된 실험이 필요해 하지 않는다. #88의 UserPromptSubmit·SessionStart 캡슐 축소는 하지 않는다(측정상 세션 기록의 약 0.3%이고 예산 테스트가 고정한 계약이다). Codex·Antigravity의 백그라운드 대기 판정(필드 없음). SubagentStop 차단 자체의 제거(사용자 답변 Q2).
- Prior records: `docs/memory/hook-context.md`(Stop/SubagentStop 게이트, comment-checker 물러남, 형제 세션 알림), `docs/plan/sibling-session-awareness.md`, `docs/plan/comment-checker-defer.md`. `pota plan steering`은 triage에서 조회한다. 사용자 기억: 릴리스 범위(dev PR·main PR·태그·로컬 설치본)는 요청 시점에 한 번 확인한다.
- Real-world observations: 이슈 5건은 다른 사용자(Kim-Munbeom)의 한 환경에서 나온 관찰이다. #88은 상관관계만, #92는 원인 미확인이라고 이슈가 스스로 밝힌다.
- Verification split:
  - Machine-verifiable (How open to AI): `node --test`의 이슈별 신규 테스트, `npm run check`, #88의 주입량 측정 스크립트 결과.
  - Human-judged (observation aid + approvalGate): none
- Assumptions:
  - A1 (inferred): "모두 수정"은 열린 이슈 5건 전부를 뜻한다(닫힌 이슈는 대상이 아니다). 근거: `gh issue list --state open` 결과가 5건이다.
  - A2 (inferred): 원인이 확인되지 않는 이슈(#92)는 추측으로 고치지 않고 근거를 보고한다. 근거: 세션 kernel의 결함 보고 규칙.
- Implicit requirements: 훅 문구를 바꾸면 `docs/memory/hook-context.md`와 `docs/memory/policy-surfaces.md`가 가리키는 표면을 함께 고친다. 테스트가 고정한 문구·동작을 바꾸는 경우 그 기록을 이름 붙여 사용자에게 먼저 묻는다. 릴리스를 한다면 버전 표면 4개(`docs/memory/release-process.md`).
  - A3 (confirmed): 끝 상태는 태그와 로컬 설치본 갱신까지다(Q1 답 "태그 + 로컬 설치본 갱신").
  - A4 (confirmed): #89는 SubagentStop 차단을 유지하고 문구만 바꾼다(Q2 답 "문구만 변경"). `test/goal-state.test.mjs` "SubagentStop only blocks the current task assigned to the stopping agent"의 `/evidence record/i` 단언이 바뀌는 계약 변경이다.
  - A5 (confirmed): #90은 `background_tasks` 중 type이 `subagent`·`workflow`·`teammate`인 항목만 대기로 인정한다(Q3 답 "서브에이전트류만"). 끝나지 않는 백그라운드 셸이 게이트를 열어 두지 않게 하기 위해서다.
  - A6 (confirmed): #92는 `<bash-input>` 제외를 테스트로 고정하고 `!`로 시작하는 입력도 요청 후보에서 제외한다(Q4 답). 보고된 사례의 원인은 미확인으로 이슈에 밝힌다.
  - A7 (evidence): Claude Code Stop 입력에는 `background_tasks`가 있다. 설치된 Claude Code 2.1.327 바이너리의 스키마 설명("In-flight background work (running/pending + backgrounded) registered in this session. Lets hooks distinguish \"session is done\" from \"session is paused waiting for background work to wake it\". Empty array when nothing is in flight.")과 hooks 문서(https://code.claude.com/docs/en/hooks.md) 요약에서 확인했다. 항목은 `id`, `type`, `status`, `description`과 type별 선택 필드를 가진다.
- Open questions: none (Q1~Q4에 2026-12-11 답을 받았다).
- Steering log:
  - S1 (correction): 플랜을 세워서 해야해 -> 탐색을 멈추고 계획 문서와 goal을 먼저 만든 뒤 triage부터 다시 진행한다.
- Current request (as of S1): 열린 GitHub 이슈 5건(#88~#92)을 계획(`docs/plan/github-issues-88-92.md`)과 goal을 세워 진행하며, 각각 확인한 뒤 모두 수정한다.

## Triage Findings

- #89 (확인됨): `evaluateStop`의 서브에이전트 분기(`scripts/pota-goal-policy.mjs`)가 "record a successful evidence record, then hand off"를 낸다. `skills/pota-work/delegation.md`·`skills/pota-plan/delegation.md`는 증거 기록을 오케스트레이터 몫으로 정하므로 문구가 정책과 어긋난다.
- #90 (확인됨): Stop 분기(`scripts/pota-state.mjs`)는 `background_tasks`를 보지 않고 active goal이면 차단한다. 필드는 A7로 확인했다. `WAITING` 문장(`test/policy-additions.test.mjs`가 고정)은 필드가 없는 호스트와 CI 같은 외부 작업에 여전히 맞으므로 그대로 둔다.
- #91 (확인됨): `checkPostToolUse`(`scripts/pota-comment-checker.mjs`)는 편집 파일이 저장소 안인지 보지 않는다.
- #92 (원인 미확인): 이 맥의 세션 기록 1,275개에서 `!` 셸 명령 77건은 모두 `message.content`가 `<bash-input>`으로 시작하는 문자열이고, `readSessionRecord`는 `<`로 시작하는 입력을 건너뛴다. 첫 요청이 `!`로 시작하는 세션은 0개였다. 보고된 인용(`! node … --color`)은 `!`가 셸 모드로 처리되지 않고 일반 프롬프트로 전송된 경우에만 나온다. 보고자의 호스트·버전은 모른다.
- #88 (측정): 이 저장소의 Claude Code 세션 기록 중 Pota 훅 문구가 있는 25개(입력 459회, 압축 17회)에서 모델에 주입된 Pota 문구는 합계 552,249자, 세션당 22,089자, 입력당 1,203자였다. 내역은 UserPromptSubmit 57.7%(552회, 평균 577자), Stop 계속 안내(`systemMessage`) 17.1%(197회, 평균 479자), SessionStart 14.6%(60회, 평균 1,343자), Stop 차단 사유 9.9%(213회, 평균 257자), PostToolUse 0.6%. 세션 기록 파일 크기 대비 중앙값은 0.32%다. 과거 버전의 문구가 섞인 값이다. 해석: 훅 주입은 컨텍스트의 작은 부분이라 압축 빈도 차이의 주된 원인으로 보기 어렵다. 줄일 수 있는 항목은 Stop 쪽이며, #90(대기 중 차단 제거)이 그 반복을 줄인다.

## Whole Work

- Outcome: 이슈 5건이 각각 수정되거나, 근거와 함께 답이 달린다.
- Affected surfaces: Stop/SubagentStop 게이트 문구와 판정, PostToolUse comment-checker 대상 선정, 형제 세션 알림의 요청 추출, 훅 주입량 측정과 축소, 관련 메모리 노트.
- Task classification: 이슈별 독립 작업 5개(#88 측정·축소, #89 서브에이전트 Stop, #90 백그라운드 대기, #91 저장소 밖 편집, #92 `!` 명령)와 계획·검증.
- Sub-tasks, if needed: `implement`(#89~#92 코드와 테스트), `docs-release`(#88 측정 도구와 기록, 메모리 노트, 2.13.1 버전 표면), `deliver`(PR·병합·태그·로컬 설치본·이슈 답변).

## Memory Inputs

- `MEMORY.md`
- `docs/memory/hook-context.md`
- `docs/memory/policy-surfaces.md` (문구를 바꿀 때)
- `docs/memory/goal-state.md` (Stop 게이트·증거 규칙)
- Related completed plans: `docs/plan/sibling-session-awareness.md`, `docs/plan/comment-checker-defer.md`
- Design source: none

## Model Guidance

- Applied model family: Claude.
- Referenced guidance:
  - `pota://docs/model-guidance/README.md`
  - `pota://docs/model-guidance/claude.md`
- Rationale: 테스트 계약을 먼저 쓰고 최소 구현을 한다.
- Role-specific adjustment: 없음(위임하지 않는다).
- User-visible response and artifact locale: OS locale(한국어).

## Reasoning Effort Profile

- Light Path: planning=`medium`, implementation=`medium`, verification=`medium`. (경로는 triage에서 확정한다.)

## Complexity Triage

- Selected path: Light Path.
- Selection rationale: 기존 훅 스크립트 안의 판정·문구 변경으로 보인다. 새 계층·모델은 예상하지 않는다.
- Checkpoint ledger:
  - Request checkpoint: 잠정 Light. 이슈 본문과 `docs/memory/hook-context.md` 기준. 불확실: #90이 백그라운드 작업 실행 여부를 판정하려면 새 상태 기록이 필요할 수 있다(Heavy 신호 후보).
  - Planning checkpoint: Light 유지. #90은 payload 필드만 읽으므로 새 상태 파일·저장 형식이 필요 없다. 변경은 기존 스크립트 3개와 테스트 안에 머문다.
  - Code checkpoint: Light 유지. `evaluateStop`, stop 분기, `checkPostToolUse`, `readSessionRecord`와 호출 테스트를 확인했고 새 Heavy 신호는 없다.
- Heavy Path signals checked:
  - New directory/module/layer: `tools/hook-injection/` 측정 스크립트 1개(런타임 계층 아님, `tools/behavior-eval`과 같은 개발 도구) — Heavy 아님.
  - New domain model/service/abstraction: 없음.
  - Security/auth/session: 없음.
  - External API/message queue/payment: 없음.
  - DB schema/migration: 없음(goal 상태·guard 형식 변경 없음).
  - Concurrency/transaction/cache invalidation: 없음.
  - Cross-domain refactor: 없음.
  - Explicit extra-care signal: 없음.
- Omitted delegation in Light Path, if applicable: `worker` 위임을 생략한다. 변경이 함수 몇 개의 수십 줄이고 triage 맥락을 메인 세션이 모두 갖고 있어, 위임 브리핑 비용이 구현보다 크다.
- Pre-implementation decisions: A3~A6(사용자 답변).

## Agent Assignments

| Task | Agent | Route | model | dispatch effort |
| --- | --- | --- | --- | --- |
| `triage-plan`, `implement`, `docs-release`, `deliver` | 메인 세션 | `light` | 세션 모델(inherited) | inherited |

## Tool Readiness

- Detected stack: javascript, typescript
- Toolcheck command: `pota toolcheck` (2026-12-11: node, npm, typescript-language-server, tsc 모두 OK)
- Missing tools: 없음
- Install approval: not needed

## Execution Guardrails

- Test contract first: 이슈별로 실패하는 테스트를 먼저 쓴다.
- Verification ladder: 이슈별 focused test, 마지막에 `npm run check` 한 번.
- Dry-run or check mode before external-state mutation: GitHub 쓰기(이슈 댓글·PR)는 끝 상태가 정해진 범위에서만 한다.

## Module Tasks

### Task 0: planned triage and plan finalization

- Task ID: `triage-plan`
- Initial status: `active`
- Requested model: 메인 세션(위임 없음)
- Requested reasoning effort: `medium`
- Contract: 아래 조사 범위를 수행하고 이 파일을 구현용 결정 완료 상태로 갱신한다.
  - #89: `evaluateStop`의 서브에이전트 분기와 이를 고정한 테스트·문서, `agents/worker.md`와 위임 문서가 증거 기록을 누구 몫으로 정하는지.
  - #90: Stop 훅 payload로 백그라운드 작업 실행 여부를 알 수 있는지(공식 문서, 실제 세션 기록), `WAITING` 문구를 고정한 테스트와 결정 기록.
  - #91: `checkPostToolUse`·`extractCheckRequests`가 저장소 밖 경로를 어떻게 다루는지.
  - #92: `!` 셸 명령이 세션 기록에 어떤 모양으로 남는지와 `readSessionRecord`가 그것을 요청으로 읽는지.
  - #88: 훅별 주입 문자 수를 재는 방법과 현재 값, 반복 주입 항목.
  - `toolcheck`, `pota plan steering`, 모델 가이드.
- Heavy 기준: 새 상태 파일·저장 형식, 새 모듈, 동시성 규칙 변경이 필요하면 Heavy로 올린다.
- Required evidence records:
  - `planArtifact`
  - `triageDecision`

### Task 1: #89~#92 코드와 테스트

- Task ID: `implement`
- Initial status: `pending`
- Requested model / effort: 세션 모델, inherited (위임 없음)
- Contract (테스트를 먼저 쓴다):
  - #89: SubagentStop 차단 사유에 증거 기록 요구가 없다. 새 문구: `Pota task <id> (<title>) is assigned to this subagent and is <status>. Finish only this assigned task, then hand off with a final report; the orchestrator records the evidence.` 차단 여부, loop guard, effort 경고는 그대로다. `test/goal-state.test.mjs`의 `/evidence record/i` 단언을 `doesNotMatch(/record a successful evidence/i)`와 `/orchestrator records the evidence/`로 바꾼다(계약 변경, A4).
  - #90: `stop` 이벤트에서 gate가 차단인데 `payload.background_tasks`에 type이 `subagent`·`workflow`·`teammate`(대소문자·공백 무시)이고 status가 끝난 상태(`completed`·`failed`·`killed`·`cancelled`·`canceled`·`stopped`·`done`·`error`)가 아닌 항목이 있으면 차단하지 않고 `{ continue: true, systemMessage }`를 돌려준다. 문구(en/ko)는 대기 중인 항목 수와 goal이 아직 active임을 말한다. stop guard·unowned 기록은 쓰지 않는다. 필드가 없거나 빈 배열, 셸·모니터만 있으면 기존과 같다. `subagent-stop`은 영향받지 않는다.
  - #91: `checkPostToolUse`는 `discoverRepositoryRoot(payload.cwd) ?? payload.cwd` 아래에 있지 않은 파일을 검사기에 넘기지 않고 다운로드도 시작하지 않는다. 경로 비교는 원본 경로와 `realpath` 양쪽으로 한다(`/tmp`와 `/private/tmp`).
  - #92: `readSessionRecord`는 `!`로 시작하는 입력을 요청으로 삼지 않고 다음 입력을 본다. `<bash-input>` 입력이 요청으로 읽히지 않는다는 테스트를 더한다.
- Files: `scripts/pota-goal-policy.mjs`, `scripts/pota-state.mjs`, `scripts/pota-comment-checker.mjs`, `test/goal-state.test.mjs`, `test/comment-checker.test.mjs`, `test/sibling-session.test.mjs`, 새 `test/stop-background-wait.test.mjs`
- Depends on (task ids): `triage-plan`
- Write scope: `scripts/`, `test/`
- Module acceptance verification: `node --test test/stop-background-wait.test.mjs test/goal-state.test.mjs test/comment-checker.test.mjs test/sibling-session.test.mjs`
- Surface integration verification: `node --test test/goal-dag.test.mjs test/goal-effort.test.mjs test/unowned-goal.test.mjs test/claim-receipt.test.mjs test/policy-additions.test.mjs test/antigravity-hooks.test.mjs test/memory-paths.test.mjs test/quick-path-notice.test.mjs`
- Required evidence records: `moduleAcceptance`, `surfaceIntegration`

### Task 2: #88 측정 기록, 메모리 노트, 2.13.1

- Task ID: `docs-release`
- Initial status: `pending`
- Contract:
  - `tools/hook-injection/measure.mjs`: Claude Code 세션 기록 디렉터리를 받아 Pota 훅 주입 문자 수를 이벤트별·세션별·입력별로 출력한다(읽기 전용). 같은 측정을 다시 할 수 있게 한다.
  - `docs/memory/hook-context.md`: #88 측정값과 해석, #89 문구와 이유, #90 `background_tasks` 판정과 호스트 한계, #91 저장소 밖 제외, #92 `!`·`<bash-input>` 제외를 각 결정의 이유와 함께 적는다.
  - 버전 표면 4개와 `test/contract-parity.test.mjs` 기대값을 2.13.1로 올린다.
- Files: `tools/hook-injection/measure.mjs`, `docs/memory/hook-context.md`, `package.json`, `.claude-plugin/plugin.json`, `.codex-plugin/plugin.json`, `plugin.json`, `test/contract-parity.test.mjs`
- Depends on (task ids): `implement`
- Write scope: `tools/`, `docs/memory/`, 버전 표면
- Module acceptance verification: `node tools/hook-injection/measure.mjs <세션 기록 디렉터리>`가 0으로 끝나고 표를 낸다.
- Surface integration verification: `npm run check`
- Required evidence records: `moduleAcceptance`, `surfaceIntegration`

### Task 3: 전달

- Task ID: `deliver`
- Initial status: `pending`
- Contract: 커밋·푸시 → 기능 브랜치→`dev` PR(검사 통과 뒤 head SHA 고정 병합) → `dev`→`main` PR 병합 → `v2.13.1` 태그 푸시 → `main`을 `dev`에 되합침 → 로컬 설치본 갱신(`claude plugin marketplace update pota-harness && claude plugin update pota@pota-harness`, `pota doctor`) → 이슈 5건에 결과 댓글(#88·#92는 근거와 남은 한계 포함). 절차는 `docs/memory/release-process.md`.
- Depends on (task ids): `docs-release`
- Dry-run or check command: 푸시 전 `npm run check`, 병합 전 `gh pr checks`.
- Required evidence records: `endState` (`git merge-base --is-ancestor`와 `claude plugin list --json`의 버전)

## Learnings

## Evidence

- Tool readiness: `pota toolcheck` 모두 OK(2026-12-11).
- Tests: 새 테스트 `test/stop-background-wait.test.mjs`(4개), `test/comment-checker.test.mjs` "files outside the repository of the hook's cwd are not checked and start no download", `test/sibling-session.test.mjs` "a shell command typed with the ! prefix is never quoted as the other session's request". 계약 변경: `test/goal-state.test.mjs`의 SubagentStop 문구 단언(A4).
- Module acceptance: `implement` — focused 4개 파일 64개 통과. `docs-release` — `node tools/hook-injection/measure.mjs` exit 0.
- Surface integration: `implement` — Stop·hook 관련 9개 파일 통과. `docs-release` — `npm run check` 668개 통과.
- `deliver`: comento/pota-harness#93(기능 브랜치→`dev`, head `5489563`, 검사 8개 성공 뒤 병합), comento/pota-harness#94(`dev`→`main`, head `c1bfed7`, 검사 8개 성공 뒤 병합, 병합 커밋 `f0c4cda`), 태그 `v2.13.1`(`f0c4cda`) 푸시. 로컬 설치본: Claude Code `claude plugin update pota@pota-harness`로 2.13.0→2.13.1, Antigravity `agy plugin install`로 2.13.0→2.13.1, 두 사본의 `pota doctor` 버전 표면 2.13.1. 이 Mac에 Codex는 설치돼 있지 않다. `main`은 이 마감 PR로 `dev`에 되합쳤다.
- 이슈 답변: 초안을 준비했고 게시와 이슈 닫기는 사용자 확인 뒤에 한다(사용자 계정으로 나가는 글이다).
- Memory promotion: `docs/memory/hook-context.md`(#88 측정, #89 문구, #90 대기 판정과 호스트 한계, #91 대상 범위, #92 요청 추출).
- Rule candidates: none
- Verification pass count: task마다 1회.

## Status

- [x] Planned
- [x] Dry-run or check passed, or not applicable was recorded
- [x] Implemented
- [x] Module acceptance passed
- [x] Surface integration passed
- [x] Reviewed
- [x] Goal completed, or an explicit paused/blocked/cancelled reason was recorded
