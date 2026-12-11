# Plan: release-2.14.0

## Plan Phase

- Initial: decision-complete for `triage-plan`; not implementation-ready.
- Finalized: decision-complete for implementation (2026-12-11).
- Codex UI synchronization: Claude Code 세션이라 Codex `update_plan`/`create_goal`은 없다. 데스크톱 앱 작업 목록에 같은 순서로 반영했다.

## Goal

열린 dev PR(comento/pota-harness#87, DAG 터미널 압축 카드)을 `dev`에 병합하고 2.14.0으로 다시 릴리스한다.

- Goal ID: `goal-release-2.14.0`
- Plan ID: `plan-release-2.14.0`
- Runtime resources: `pota://` resources resolved by the installed Pota version; do not record a user-specific absolute plugin path.
- Completion criteria (advisory text; Pota does not enforce it — completion is gated only by required evidence): #87이 `dev`에, 2.14.0이 `main`에 병합되고 `v2.14.0` 태그와 로컬 설치본이 2.14.0이다.
- Required goal evidence: `finalReview`
- Terminal state: `completed`, `paused`, `blocked`, or `cancelled` (an `active` goal is never complete).

## Request Brief

- Original request: dev pr도 합쳐서 다시 릴리즈 해줘
- Interpreted outcome: 열린 dev 대상 PR #87을 병합하고, 그 내용을 담은 새 버전을 `main`에 배포한다.
- End state: #87 `dev` 병합 → 2.14.0 버전 표면 → `dev`→`main` PR 병합 → `v2.14.0` 태그 푸시 → 이 맥의 로컬 설치본(Claude Code, Antigravity) 갱신과 확인 → `main`을 `dev`에 되합침.
- Scope: #87 브랜치에 `dev`를 합쳐 `PLAN.md` 충돌을 해결한다(다른 사람의 브랜치에 병합 커밋 1개를 더한다). 버전 표면 4개와 `test/contract-parity.test.mjs`.
- Non-scope: #87의 코드(`hooks/dag-term.mjs`와 테스트)는 고치지 않는다.
- Prior records: `docs/memory/release-process.md` 절차(2.x), `docs/plan/github-issues-88-92.md`(직전 2.13.1 릴리스, 로컬 설치본 갱신까지가 끝 상태였다).
- Real-world observations: none: repo-only task
- Verification split:
  - Machine-verifiable (How open to AI): `npm run check`, PR 검사 8개, `git merge-base --is-ancestor`, `claude plugin list --json`.
  - Human-judged (observation aid + approvalGate): none
- Assumptions:
  - A1 (evidence): 열린 dev 대상 PR은 #87 하나다(`gh pr list --state open`).
  - A2 (evidence): #87은 `PLAN.md`에서만 `dev`와 충돌한다(`git merge-tree`). 두 완료 항목을 모두 남기고 넘치는 항목을 `ARCHIVE.md`로 옮겨 해결했다.
  - A3 (inferred): 기능 추가(`feat:`)이므로 버전은 2.14.0이다.
  - A4 (inferred): "다시 릴리즈"는 직전과 같은 범위(태그와 로컬 설치본 갱신까지)다. 근거: 같은 대화의 Q1 답 "태그 + 로컬 설치본 갱신".
- Implicit requirements: 버전 표면 4개를 같이 올린다. `hooks/codex.json` 선언은 바뀌지 않아 Codex 재승인 안내는 필요 없다(#87은 `hooks/dag-term.mjs`만 바꾼다).
- Open questions: none
- Steering log:
- Current request (as of S0): 열린 dev PR #87을 병합하고 2.14.0으로 릴리스한다.

## Whole Work

- Outcome: 2.14.0 배포.
- Affected surfaces: `PLAN.md`·`docs/plan/ARCHIVE.md`(충돌 해결), 버전 표면.
- Task classification: 릴리스 절차.
- Sub-tasks, if needed: `release-prep`, `deliver`.

## Memory Inputs

- `MEMORY.md`
- `docs/memory/release-process.md`
- Related completed plans: `docs/plan/github-issues-88-92.md`
- Design source: none

## Model Guidance

- Applied model family: Claude.
- Referenced guidance:
  - `pota://docs/model-guidance/README.md`
  - `pota://docs/model-guidance/claude.md`
- Rationale: 정해진 절차의 실행이다.
- Role-specific adjustment: 없음.
- User-visible response and artifact locale: OS locale(한국어).

## Reasoning Effort Profile

- Light Path: planning=`medium`, implementation=`medium`, verification=`medium`. 위임하지 않는다(inherited).

## Complexity Triage

- Selected path: Light Path.
- Selection rationale: 색인 파일 충돌 해결과 버전 문자열 변경뿐이다.
- Checkpoint ledger:
  - Request checkpoint: Light.
  - Planning checkpoint: Light. 충돌은 `PLAN.md` 하나다.
  - Code checkpoint: Light. 버전 표면 4개와 `test/contract-parity.test.mjs`의 기대값만 바꾼다.
- Heavy Path signals checked: 새 계층·모델·보안·외부 API·스키마·동시성·교차 도메인 리팩터링 모두 없음. 추가 주의 요청 없음.
- Omitted delegation in Light Path, if applicable: 문자열 5곳의 변경이라 위임하지 않는다.

## Agent Assignments

| Task | Agent | Route | model | dispatch effort |
| --- | --- | --- | --- | --- |
| 전체 | 메인 세션 | `light` | inherited | inherited |

## Tool Readiness

- Detected stack: javascript, typescript
- Toolcheck command: `pota toolcheck` (2026-12-11 모두 OK)
- Missing tools: 없음
- Install approval: not needed

## Execution Guardrails

- Verification ladder: `npm run check`, 병합 전 PR 검사 8개를 읽는다.
- Dry-run or check mode before external-state mutation: 병합은 `--match-head-commit`으로 검사한 head에 고정한다.

## Module Tasks

### Task 0: planned triage and plan finalization

- Task ID: `triage-plan`
- Contract: 열린 PR과 충돌 범위를 확인하고 이 계획을 확정한다.
- Required evidence records: `planArtifact`, `triageDecision`

### Task 1: 버전 2.14.0

- Task ID: `release-prep`
- Contract: 버전 표면 4개와 `test/contract-parity.test.mjs` 기대값을 2.14.0으로 올린다.
- Files: `package.json`, `.claude-plugin/plugin.json`, `.codex-plugin/plugin.json`, `plugin.json`, `test/contract-parity.test.mjs`
- Depends on (task ids): `triage-plan`
- Module acceptance verification: `node --test test/contract-parity.test.mjs test/plugin-manifests.test.mjs`
- Surface integration verification: `npm run check`
- Required evidence records: `moduleAcceptance`, `surfaceIntegration`

### Task 2: 전달

- Task ID: `deliver`
- Contract: #87 병합 → 릴리스 브랜치→`dev` PR 병합 → `dev`→`main` PR 병합 → `v2.14.0` 태그 → 로컬 설치본 갱신 → `main`을 `dev`에 되합침.
- Depends on (task ids): `release-prep`
- Required evidence records: `endState`

## Learnings

## Evidence

- Tests: `npm run check` 675개 통과(충돌 해결 뒤와 버전 변경 뒤 각각).
- Module acceptance / Surface integration: `release-prep` — `node --test test/contract-parity.test.mjs test/plugin-manifests.test.mjs`, `npm run check`.
- `deliver`: comento/pota-harness#87(head `9f6a02b`, `dev`를 합쳐 `PLAN.md` 충돌 해결, 검사 8개 성공 뒤 `dev` 병합), comento/pota-harness#96(버전 2.14.0, head `278bccc`, 검사 8개 성공 뒤 `dev` 병합), comento/pota-harness#97(`dev`→`main`, head `3f1ef34`, 검사 8개 성공 뒤 병합, 병합 커밋 `6cca3fb`), 태그 `v2.14.0`(`6cca3fb`). 로컬 설치본: Claude Code 2.13.1→2.14.0, Antigravity 2.13.1→2.14.0, 두 사본의 `pota doctor` 버전 2.14.0. `main`은 이 마감 PR로 `dev`에 되합쳤다.
- Memory promotion: none: 절차는 `docs/memory/release-process.md`와 같고 새 사실이 없다.
- Rule candidates: none
- Verification pass count: 1

## Status

- [x] Planned
- [x] Dry-run or check passed, or not applicable was recorded
- [x] Implemented
- [x] Module acceptance passed
- [x] Surface integration passed
- [x] Reviewed
- [x] Goal completed, or an explicit paused/blocked/cancelled reason was recorded
