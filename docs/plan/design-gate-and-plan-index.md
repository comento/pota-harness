# Plan: 설계 게이트 과잉 차단 수정과 끝난 계획의 색인 이동

## Plan Phase

- Finalized: decision-complete for implementation (2026-12-03).
- Codex UI synchronization: Claude Code 세션이라 unavailable.

## Goal

설계가 필요 없는 Heavy task는 우회 없이 완료되고, `plan index`가 끝난 계획을 Active에서 Completed로 옮긴다. 2.12.2로 릴리스한다.

- Goal ID: `goal-design-gate-and-plan-index`
- Plan ID: `plan-design-gate-and-plan-index`
- Completion criteria (advisory): `npm run check` 통과, 2.12.2 릴리스와 이 컴퓨터 설치본 업데이트.
- Required goal evidence: `finalReview`
- Terminal state: `completed`, `paused`, `blocked`, or `cancelled`.

## Request Brief

- Original request: 이제 더 깎을만한 부분은 없을까? → (제안한 두 가지 수정과 2.12.2 릴리스에 대해) 네, 릴리스까지
- Interpreted outcome: 직전 답변의 수정 두 가지를 구현하고 릴리스한다. (1) 설계 게이트가 `triage-plan`을 검사하지 않고 이전 계획의 설계를 근거로 인정한다. (2) `plan index`가 끝난 계획을 Completed로 옮기고 이 저장소의 `PLAN.md`를 정리한다.
- End state: 릴리스. 커밋, dev·main PR 병합, 태그 `v2.12.2`, 이 컴퓨터의 Claude Code·Antigravity 설치본 업데이트.
- Scope: `scripts/pota-goal-operations.mjs`, `scripts/pota-goal-history.mjs`, `scripts/pota-goal-steering.mjs`, `scripts/pota-index.mjs`, 두 `heavy-path.md`, `planning-rules.md`, README 8개의 색인 설명, 메모리 노트 2개, `PLAN.md`, 버전 표면, 테스트.
- Non-scope: effort·main 모델·Request Brief 게이트, 중복된 `delegation.md` 통합, 프롬프트 규칙 추가. API 명세나 커밋 되돌리기를 설계 근거로 자동 인정하는 것(기계로 확인할 기록이 없어 기존 우회를 쓴다).
- Prior records: `docs/plan/memory-plan-index-reuse.md`(색인 보존 불변식), `docs/memory/delegation-model-routing.md`(설계 게이트), `docs/memory/release-process.md`. `pota plan steering`: 해당 없음. 기능 계획 뒤에는 항상 릴리스와 계획 닫기가 따랐다.
- Real-world observations: 최근 45일 이 저장소 밖 세션에서 `--allow-no-design-model`이 세션 6개에 걸쳐 30회 쓰였다. 사유는 대부분 이전 계획·명세의 후속 구현, `triage-plan`, 설계 전 점검, 검증·리뷰, 되돌리기였다.
- Assumptions:
  - A1 (evidence): 게이트는 같은 goal 안의 완료된 design task만 인정한다(`ensureHeavyDesignRecorded`). 출처: `scripts/pota-goal-operations.mjs`.
  - A2 (evidence): 모두 완료 표시한 계획도 `plan index`가 Active에 남기고 `plan check`도 경고하지 않는다. 임시 저장소에서 재현했다.
  - A3 (inferred): 색인의 "기존 줄을 옮기지 않는다"는 규칙은 손으로 쓴 문구를 지키려는 것이므로, 원문 그대로 옮기는 것은 허용된다.
- Implicit requirements: 버전 표면 4개와 테스트 기대값, 두 `heavy-path.md`의 문구 일치, README 8개 구조, 메모리 노트 갱신.
- Open questions: none
- Steering log:
- Current request (as of S0): 두 가지를 고쳐 2.12.2로 릴리스하고 설치본을 올린다.

## Complexity Triage

- Selected path: Light Path.
- Selection rationale: 기존 게이트와 색인 함수의 조건을 고친다. 새 계층·외부 API 없음.
- Checkpoint ledger:
  - Request checkpoint: Light.
  - Planning checkpoint: Light.
  - Code checkpoint: 위 Scope.
- Heavy Path signals checked: 모두 없음.

## Memory Inputs

- `docs/memory/delegation-model-routing.md`, `docs/memory/hook-context.md`, `docs/memory/release-process.md`
- Related completed plans: `docs/plan/memory-plan-index-reuse.md`, `docs/plan/model-fallback.md`

## Design

- 설계 게이트에서 제외하는 task: `triageDecision` 증거가 필요한 task, 아직 끝나지 않은 design task가 (간접 포함) 의존하는 task. 둘 다 설계보다 먼저 끝나야 한다.
- 이전 설계 인정: 계획에 `Design source: docs/plan/<이전 계획>.md` 줄이 있고, 이 저장소의 goal 이력에 그 계획으로 완료됐고 design task가 있는 goal이 있으면 통과한다. 줄만 있고 기록이 없으면 거부한다.
- 색인 이동: Active의 최상위 목록 항목이 계획 하나만 가리키고 그 계획의 체크박스가 모두 체크됐으면 원문 그대로 Completed 맨 위로 옮긴다. 보고에 `moved`를 싣는다. `plan check`는 같은 조건을 `completed-active` 경고로 알린다.

## Agent Assignments

- 두 함수와 그 테스트가 묶여 있어 main이 직접 고친다(main takeover 기록).

## Tool Readiness

- Detected stack: javascript, typescript. `pota toolcheck` 결과는 Evidence에 적는다.

## Module Tasks

### Task 0: `triage-plan`

- Required evidence records: `planArtifact`, `triageDecision`

### Task 1: `design-gate`

- Module acceptance verification: `node --test test/goal-effort.test.mjs`
- Surface integration verification: `node --test test/main-model-gate.test.mjs test/model-ceiling.test.mjs test/goal-history.test.mjs`

### Task 2: `plan-index`

- Module acceptance verification: `node --test test/index.test.mjs`
- Surface integration verification: `node --test test/index-context.test.mjs test/repo-index.test.mjs`

### Task 3: `docs-version`

- Module acceptance verification: `npm run check`
- Surface integration verification: `claude plugin validate .`

### Task 4: `deliver`

- Required evidence records: `endState`

## Learnings

- 우회 플래그의 사유를 모아 읽으면 게이트가 어디서 잘못 걸리는지 바로 드러난다. 횟수는 세션 fork 때문에 두 배로 세어졌으므로 `tool_use` id로 중복을 없앤 뒤 판단했다.
- GitHub 이벤트 구독(`gh event listen`)은 이 계정에서 403이고, 이 저장소는 자동 병합이 꺼져 있다(관리자 권한 없음). CI 통과를 확인하고 head를 고정해 직접 병합한다.
- Memory promotion: `docs/memory/delegation-model-routing.md`(설계 게이트), `docs/memory/hook-context.md`(`plan index` 이동), `docs/memory/release-process.md`(병합 제약).

## Evidence

- `design-gate`, `plan-index`, `docs-version`: goal 영수증. `npm run check` 643개 통과, `claude plugin validate .` 통과. 새 색인 테스트는 수정 전 코드에서 실패했다.
- 실제 CLI: 설계 task가 있는 goal을 끝낸 뒤 후속 goal에서 `Design source` 없이는 거부(exit 1), 있으면 우회 없이 통과(exit 0).
- 다른 저장소 9곳에서 `plan index --dry-run`: 옮길 계획 6개, 모두 goal 이력에서 completed.
- 병합: dev PR comento/pota-harness#72(`df016da`), main PR comento/pota-harness#73(`751a4f9`, 태그 `v2.12.2`). 두 PR 모두 CI 8개 통과.
- 설치본: Claude Code(user) 2.12.1→2.12.2, Antigravity 2.12.2. 두 설치본 `pota doctor` 실패 없음.

## Status

- [x] Planned
- [x] Implemented
- [x] Goal completed, or an explicit paused/blocked/cancelled reason was recorded
