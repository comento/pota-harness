# Plan: state-sync-steer-triage-gates

## Plan Phase

- Initial(2026-12-14): decision-complete for `triage-plan`; not implementation-ready.
- Finalized(2026-12-14): decision-complete for implementation after planned triage.
- Codex UI synchronization: 해당 없음(Claude Code 세션, `update_plan`/`create_goal` 없음).

## Goal

실제 세션에서 관찰된 세 증상(goal 상태가 실제 작업보다 51분 늦음, 스티어링이 goal·계획에 기록되지 않음, Heavy 신호가 있는 작업이 Light로 판정됨)이 다시 일어나기 어렵게 CLI·hook·스킬을 고치고 릴리스한다.

- Plan ID: `docs/plan/state-sync-steer-triage-gates.md`
- Completion criteria (advisory): 네 항목이 테스트로 고정되고 `npm run check`가 통과하며, `main` 병합·태그·이 컴퓨터의 Claude 설치본 업데이트까지 끝난다.
- Required goal evidence: `finalReview`
- Terminal state: `completed`

## Request Brief

- Original request: "1~4 전부 구현하고 main PR·태그·로컬 업데이트까지 해줘"
- Interpreted outcome: 직전 진단 보고의 수정 후보 1~4를 구현한다. (1) 하위 명령별 `--help`와 Unknown option 오류의 허용 옵션 표시, `pota-plan` 8단계에 `goal verify` 문법. (2) 현재 task가 `triage-plan`인데 소스 수정·작업자 dispatch가 일어나면 권고, "백그라운드 대기" Stop 메시지에도 같은 경고. (3) 스티어 캡슐을 실제 사용자 프롬프트에만 붙이고 `goal steer`/`goal replan --steer` 기록을 지시. (4) `triage-plan` 완료 시 route 기록·로드맵 replan 확인, Heavy 신호를 "기존 함수 재사용" 같은 이유로 배제하지 못하게 스킬 문구 보강.
- End state: 기능 브랜치 → `dev` PR 병합 → `dev` → `main` PR 병합 → `v<version>` 태그 → 이 컴퓨터의 Claude 플러그인 업데이트 → `main`을 `dev`에 되돌려 합침.
- Scope: `scripts/pota-goal-cli.mjs`, `scripts/pota-state*.mjs`, goal 완료 게이트, `hooks/hooks.json`(필요 시 `hooks/codex.json`), `skills/pota-plan`·`skills/pota-work` 문구와 그 미러 표면, 테스트, 메모리 노트, 버전 표면 4곳.
- Non-scope: DAG 패널 렌더링, 6시간 자동 업데이트 정책, collabo 세션의 goal 상태 수정.
- Prior records: `docs/plan/github-issues-88-92.md`(#90 백그라운드 대기 Stop 예외, #88 훅 주입량), `docs/plan/session-goal-other-worktree.md`, `docs/memory/goal-state.md`, `docs/memory/hook-context.md`, `docs/memory/policy-surfaces.md`, `docs/memory/release-process.md`.
- Real-world observations: collabo 세션 `42634f39`(2026-12-14, Pota 2.14.0) 기록. 아래 "관찰".
- Verification split:
  - Machine-verifiable: `node --test` 단위 테스트, `npm run check`, CLI 실행 결과.
  - Human-judged: 없음.
- Assumptions:
  - A1 (evidence): `goal <sub> --help`는 공통 사용법만 출력한다(로컬 실행으로 확인).
  - A2 (evidence): Claude hook 배선에는 Edit/Write PostToolUse와 Agent PostToolUseFailure만 있고 dispatch 시점 hook은 없다(`hooks/hooks.json`).
- Implicit requirements: 캡슐 문자 예산과 SKILL.md 바이트 예산 유지, 호스트 3종(Claude·Codex·Antigravity) 문구 동기화, 기존 goal 상태 파일과의 호환.
- Open questions: 없음(D1·D2로 확인됨).
- Steering log:
- Current request (as of S0): 진단 보고의 수정 후보 1~4를 구현하고 `main` PR 병합·태그·로컬 업데이트까지 진행한다.

## 관찰 (collabo 세션 42634f39, UTC)

- 03:11:54 `goal start` → 04:03:25까지 `triage-plan [active]`. 그 사이 계획 확정(03:20), `pota:worker` 2건 dispatch(03:22), 구현, 독립 리뷰 dispatch(03:52).
- 03:20:45 `goal receipt --help`·`goal replan --help`가 공통 사용법만 출력 → 03:20:53 `goal receipt --evidence …`가 `Unknown option for receipt: --evidence`로 실패, 재시도 없음.
- Stop 03:34·03:52는 "waiting on N background agent tasks"로 통과, 04:03:12 첫 차단.
- `goal replan`·`goal assign`·`goal steer` 호출 0회. goal task는 기본 3개, route·effort·model `null`. 계획 파일에는 모듈 task 4개.
- 03:52:03 사용자 스티어("작업이 완료되면 develop pr 머지 후 main pr 머지까지 해줘")가 계획 End state·Steering log·goal에 반영되지 않음. UserPromptSubmit 캡슐 6회 중 5회는 task-notification·hand-back.
- 계획은 Light Path. 실제 변경은 접근 검사 라우트 2개 신설, 캐시·응답 뒤 기록, 새 모듈 3개, 57개 경로. `triageDecision` 증거는 `grep -c "decision-complete for implementation"`.

## Decisions (사용자 확인, 2026-12-14)

- D1: triage 완료 게이트는 차단하고 `--allow-triage-gap <reason>`으로 우회한다(Request Brief 게이트와 같은 방식). 경고만으로는 이번 세션처럼 무시된다.
- D2: 현재 task가 triage task인데 소스 수정이나 worker dispatch가 이미 일어난 채 백그라운드 에이전트를 기다리며 Stop하면 한 번 차단한다. "대기 중" `systemMessage`는 사용자 화면에만 보이고 모델에는 전달되지 않기 때문이다.

## Triage Findings

- `goal <sub> --help`는 `runGoalCli`가 옵션 해석 전에 `GOAL_USAGE`를 출력한다(`scripts/pota-goal-cli.mjs:34-40`). 하위 명령별 옵션은 `allowedOptions()`에만 있다.
- `goal verify` 문법은 `skills/pota-work/SKILL.md`에만 있고 `skills/pota-plan/SKILL.md` 8단계에는 없다. `pota-plan/SKILL.md`는 8998/9000바이트라 더하는 만큼 줄여야 한다.
- Claude hook 배선은 PostToolUse(Edit·Write 계열)와 PostToolUseFailure(Agent|Task)뿐이다. dispatch 시점을 보려면 PostToolUse matcher에 `Agent|Task`를 더해야 한다. Codex·Antigravity에는 dispatch hook 이벤트가 없어 수정 감지만 적용된다.
- Stop의 백그라운드 대기 예외는 `scripts/pota-state.mjs:165-173`. `continue: true` + `systemMessage`라 모델에 닿지 않는다.
- 스티어 문장은 `scripts/pota-state-context.mjs:87-95`의 `resume`. 활성 캡슐 예산은 700자(`test/token-efficiency.test.mjs`, `test/goal-state.test.mjs`). 호스트 래퍼 프롬프트(`<`로 시작, `!` 명령) 판별은 `scripts/pota-state.mjs`의 세션 기록 파서에 이미 있다.
- triage 완료 지점은 `setTaskStatus`(`scripts/pota-goal-operations.mjs:182-193`)이고 Request Brief 게이트(`requestBriefGateError`, `scripts/pota-goal-steering.mjs`)가 같은 자리에서 계획 파일을 읽는다. route는 `goal replan --tasks` JSON의 `route`나 `goal assign --route`로 기록된다.

## Design

1. **cli-help**: `goal <sub> --help`가 그 하위 명령의 옵션과 예시 한 줄을 출력한다. Unknown option 오류에 허용 옵션 목록을 붙인다. `goal --help`·`goal help`는 지금 출력에 "Run pota goal <command> --help" 한 줄만 더한다.
2. **triage-drift**: PostToolUse에서 현재 active task가 `triageDecision`을 요구하는데 (a) 계획·메모리 문서가 아닌 파일을 수정했거나 (b) `worker` 계열 서브에이전트를 dispatch하면, goal·task·세션당 한 번 권고를 내고 hook guard `drift`에 기록한다. Stop이 백그라운드 대기로 통과하려 할 때 guard가 현재 goal·task·세션과 일치하면 한 번 차단한다(기존 `stop_hook_active` 루프 가드가 반복을 허용).
3. **steer-capsule**: UserPromptSubmit의 `resume` 문장을 프롬프트 종류로 나눈다. 호스트 래퍼(`<…>`, `!…`, 다른 세션 메시지)는 문장을 싣지 않는다. 실제 사용자 프롬프트는 "범위·가정·end state를 바꾸면 먼저 Steering log와 `goal steer`/`goal replan --steer`로 기록"을 지시한다. 프롬프트가 없는 payload는 지금 문장을 유지한다.
4. **triage-gate**: `triageDecision` task를 완료할 때 계획 파일을 읽을 수 있으면 검사한다. (a) `## Complexity Triage`의 `Selected path:`가 Light 또는 Heavy, (b) 계획의 task ID(`- Task ID:` 줄과 `## Agent Assignments` 표 첫 칸)가 모두 goal 로드맵에 있음, (c) 완료되지 않은 다른 task마다 route가 있음, (d) Heavy면 `route: "heavy"` task가 하나 이상. 어긋나면 고칠 명령과 함께 거부하고 `--allow-triage-gap <reason>`으로 우회한다(`goal task`, `goal finish`). goal 상태 스키마는 바꾸지 않는다. 구현 중 확정: 계획에 `## Complexity Triage` 섹션이 없으면 검사하지 않는다(기존 계획과 다른 체계의 계획 보호). 또 2.14.0의 `goal replan`은 active triage task까지 교체해 triage 중에는 `depends on unknown task: triage-plan`으로 실패했으므로, replan이 active이면서 `triageDecision`을 요구하는 task를 receipt째 보존하게 바꿨다. 순서는 계획 확정 → `goal replan --steer none` → 증거 → 완료다.
5. **문구**: Heavy 신호는 "기존 함수를 재사용한다"는 이유로 지울 수 없고, 접근 검사를 수행하는 새 진입점·응답 뒤로 미룬 쓰기·캐시된 서명 URL 같은 예를 `skills/pota-plan/planning-rules.md`와 템플릿에 적는다. `SKILL.md`에는 한 구절과 8단계의 `goal verify` 문법만 넣는다.

## Complexity Triage

- Selected path: Light Path.
- Selection rationale: 기존 파일의 함수 추가와 문구 변경이다. 새 디렉터리·모듈·계층이 없고 goal 상태 스키마도 그대로다.
- Checkpoint ledger:
  - Request checkpoint: Light(잠정).
  - Planning checkpoint: Light. 완료 게이트 조건 추가는 검증 규칙 변경이라 사용자에게 D1·D2를 확인했다.
  - Code checkpoint: Light(2026-12-14, 첫 수정 직전). 수정 대상 함수와 호출부(`runGoalCli`, `parseArgs`, `setTaskStatus`, `finishGoal`, `runStateResult`, `contextResult`)를 읽었다.
- Heavy Path signals checked:
  - New directory/module/layer: 없음. 기존 `scripts/*.mjs`에 함수를 더한다.
  - New domain model/service/abstraction: 없음.
  - Security/auth/session: 없음. 세션 ID는 기존 guard 키로만 쓴다.
  - External API/message queue/payment: 없음.
  - DB schema/migration: 없음. goal 상태 스키마 불변, hook guard 파일 하나(`drift`) 추가.
  - Concurrency/transaction/cache invalidation: 없음. guard 쓰기는 기존 `writeHookGuard`.
  - Cross-domain refactor: 없음.
  - Explicit extra-care signal: 없음.
- Omitted delegation in Light Path: 네 구현 task가 `pota-goal-cli.mjs`·`pota-state.mjs`를 같이 고쳐 write scope가 겹치고, 진단 맥락이 메인 세션에 있어 메인 세션이 직접 구현한다. 최종 리뷰만 독립 에이전트에 맡긴다.

## Agent Assignments

| Task | Agent | Route | model | dispatch effort |
| --- | --- | --- | --- | --- |
| `cli-help` | 메인 세션 | light | 세션 모델 | not-applied: 직접 구현 |
| `triage-gate` | 메인 세션 | light | 세션 모델 | not-applied: 직접 구현 |
| `hook-drift-steer` | 메인 세션 | light | 세션 모델 | not-applied: 직접 구현 |
| `docs-version` | 메인 세션 | light | 세션 모델 | not-applied: 직접 구현 |
| `verify` | 메인 세션 + 독립 리뷰(`general-purpose`) | light | opus | xhigh |
| `deliver` | 메인 세션 | light | 세션 모델 | not-applied: 직접 실행 |

## Tool Readiness

- Detected stack: Node ESM 스크립트, `node --test`.
- Verification tools: `npm run check`.
- Missing tools: 없음.

## Module Tasks

### Task 1: CLI 도움말

- Task ID: `cli-help`
- Write scope: `scripts/pota-goal-cli.mjs`, `test/goal-cli-help.test.mjs`
- Module acceptance: `node --test test/goal-cli-help.test.mjs`
- Surface integration: `node scripts/pota.mjs goal verify --help`가 `--kind`와 `--watch`를 출력한다.

### Task 2: triage 완료 게이트

- Task ID: `triage-gate`
- Write scope: `scripts/pota-goal-steering.mjs`, `scripts/pota-goal-operations.mjs`, `scripts/pota-goal-operations-evidence.mjs`, `scripts/pota-goal-cli.mjs`, `test/triage-gate.test.mjs`
- Module acceptance: `node --test test/triage-gate.test.mjs`
- Surface integration: `npm test`(기존 goal 테스트가 새 게이트와 함께 통과).

### Task 3: 수정·dispatch 권고, Stop 차단, 스티어 캡슐

- Task ID: `hook-drift-steer`
- Write scope: `scripts/pota-state.mjs`, `scripts/pota-state-context.mjs`, `hooks/hooks.json`, `test/triage-drift.test.mjs`, `test/steer-capsule.test.mjs`
- Module acceptance: `node --test test/triage-drift.test.mjs test/steer-capsule.test.mjs`
- Surface integration: `npm test`(캡슐 예산 테스트 포함).

### Task 4: 스킬·템플릿·메모리 문구와 버전

- Task ID: `docs-version`
- Write scope: `skills`, `templates`, `docs/memory`, `MEMORY.md`, `README*.md`, `package.json`, `.claude-plugin/plugin.json`, `.codex-plugin/plugin.json`, `plugin.json`, `test`
- Module acceptance: `node --test test/token-efficiency.test.mjs test/contract-parity.test.mjs`
- Surface integration: `npm run check`

### Task 5: 검증과 리뷰

- Task ID: `verify`
- Module acceptance: `npm run check`
- Surface integration: 독립 리뷰 지적 반영 뒤 `npm run check` 재실행.

### Task 6: 전달

- Task ID: `deliver`
- 기능 브랜치 → `dev` PR 병합, `dev` → `main` PR 병합, `v2.15.0` 태그, Claude 설치본 업데이트, `main` → `dev` 되돌려 합침.
- Required evidence: `endState`(`claude plugin list --json`의 pota 버전이 2.15.0).

## Learnings

- 게이트를 완료 시점에 두려면 그 시점 전에 로드맵을 맞출 수 있어야 한다. `advanceGoal`이 다음 task를 자동 활성화하므로 "다음 task 활성화 시점" 게이트는 성립하지 않고, replan이 active 계획 task를 보존하는 쪽이 맞았다.
- 활성 캡슐은 task id가 40자 안팎이면 기존 문장만으로 700자를 넘는다(기존 동작). 스티어 문장은 예산에 맞는 가장 긴 형태를 고르고 안 맞으면 기존 문장으로 돌아가 그보다 길어지지 않는다.
- `skills/pota-plan/SKILL.md`는 9000바이트 상한에 붙어 있어 문장을 더할 때마다 같은 만큼 줄여야 했고, `Quick and Light Path never need heavy-path.md` 문구는 테스트가 고정한다.
- Rule candidates: 없음(게이트·hook 동작은 `docs/memory/goal-state.md`, `docs/memory/hook-context.md`에, 사용자 결정 2건은 `MEMORY.md` `## Decisions`에 기록).

## Evidence

- `cli-help`: `node --test test/goal-cli-help.test.mjs test/cli-contract-hardening.test.mjs` 26 pass.
- `triage-gate`: `node --test test/triage-gate.test.mjs` 6 pass, `npm test` 통과.
- `hook-drift-steer`: `test/triage-drift.test.mjs` 6, `test/steer-capsule.test.mjs` 4 pass, `npm test` 695 pass.
- `docs-version`: 버전 표면 4곳과 `test/contract-parity.test.mjs` 2.15.0, `npm test` 695 pass.
- `verify`: 독립 리뷰(읽기 전용) 지적 8건 반영 — `Selected path` 근거 문장 허용, 루프 가드로 통과된 Stop은 차단 횟수에서 제외, 저장소 밖 파일 제외와 plan id 경계, `--requiredEvidence` 도움말 표시, `goal task` 안내 문구, 스킬 예시의 `route`, 래퍼 판별을 하이픈 태그로 한정, replan 충돌 문구. `npm run check` 698 pass.
- `deliver`: comento/pota-harness#99(`dev`, CI 8개 통과, 병합 `031c620`), comento/pota-harness#100(`main`, CI 8개 통과, 병합 `6315823`), 태그 `v2.15.0` → `6315823`, `claude plugin list --json`의 `pota@pota-harness` 2.15.0, `doctor` 정상.

## Status

- [x] Planned
- [x] Delivered (dev·main PR, v2.15.0 태그, 로컬 플러그인 업데이트)
