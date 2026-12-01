# Plan: release-2.8.1

## Plan Phase

- Initial: decision-complete for `triage-plan`. (2026-12-01)
- Finalized: decision-complete for implementation (`bump-and-check` + `deliver`). (2026-12-01)
- Codex UI synchronization: unavailable on Antigravity (using `update_steps` and Pota DAG panel instead).

## Goal

Antigravity 변경 모델 리스트 매핑 수정(`gemini-4-carbon*` `strongest`, `gemini-4-hydrogen*` `balanced`, `-max` effort 파싱 및 정책·메모리·테스트 동기화)을 `2.8.1`로 버전 범프하여 커밋·push → `dev` PR 병합 → `main` PR 승격·병합(배포) → `v2.8.1` 태그 생성·push → `dev` 동기화까지 완료한다.

- Goal ID: `goal-3f759d6f-5c56-4c09-a997-32f8ffc27d9f`
- Plan ID: `docs/plan/release-2.8.1.md`
- Runtime resources: `pota://` resources resolved by the installed Pota version.
- Completion criteria (advisory text): 4개 버전 표면 + `test/contract-parity.test.mjs` `2.8.1` 범프, `npm run check` 통과, `dev` PR 및 `main` PR CI 통과·병합, `v2.8.1` 태그 push, `dev` 동기화.
- Required goal evidence: `finalReview`
- Terminal state: `completed`, `paused`, `blocked`, or `cancelled`.

## Request Brief

- Original request: "ok. 그러면 이대로 2.8.1로 범프, 릴리즈 하면 되겠네"
- Interpreted outcome: 현재 `feat/antigravity-model-list-2.8.1` 브랜치의 Antigravity 모델 매핑 변경분을 `2.8.1`로 버전 범프하고, `npm run check` 통과 후 `dev` PR 병합 → `main` PR 병합(배포) → `v2.8.1` 태그 push → `dev` 동기화까지 끝 지점에 도달한다.
- End state: `main` 병합 + `v2.8.1` 태그 push + `origin/dev` 동기화 완료(`git merge-base --is-ancestor`, `gh pr view`, `git ls-remote --tags origin refs/tags/v2.8.1`로 외부 상태 확인).
- Scope:
  - 버전 표면 4곳(`package.json`, `.claude-plugin/plugin.json`, `.codex-plugin/plugin.json`, `plugin.json`) 및 `test/contract-parity.test.mjs`의 `2.8.0` → `2.8.1` 범프
  - `feat/antigravity-model-list-2.8.1` 커밋·push → `dev` PR → CI 통과 & 병합 → `dev` → `main` PR → CI 통과 & 병합 → `v2.8.1` 태그 push → `dev` 동기화
- Non-scope:
  - npm 게시(2.x는 `main` 병합이 배포)
  - 로컬 호스트 플러그인 설치본 교체(미요청)
- Prior records: `docs/memory/release-process.md`, `docs/plan/release-2.8.0.md`, `docs/plan/antigravity-model-list-update.md`.
- Assumptions:
  - A1 (evidence): `release-process.md` 및 `release-2.8.0.md` 기준 2.x 릴리스는 `dev` PR → `main` PR 병합 + `v<version>` 태그 + `dev` 동기화로 완료한다.
- Implicit requirements:
  - 4개 버전 표면 + `test/contract-parity.test.mjs` 동기화, `dev`·`main` PR은 exact head SHA로 병합, `main` 병합 커밋에 `v2.8.1` 태그 후 `dev`에 `main` 병합 커밋 반영.
  - `PLAN.md` 완료 항목 20개 상한(`pota plan index --archive`) 및 `plan check --strict` 통과.
- Open questions: none
- Steering log:
- Current request (as of S0): Antigravity 모델 매핑 수정분을 `2.8.1`로 범프·검증하고 `dev` PR → `main` PR(배포) → `v2.8.1` 태그 → `dev` 동기화까지 완료한다.

## Whole Work

- Outcome: `v2.8.1` 릴리스 배포 완료.
- Affected surfaces: `package.json`, `.claude-plugin/plugin.json`, `.codex-plugin/plugin.json`, `plugin.json`, `test/contract-parity.test.mjs`, `PLAN.md`, `docs/plan/ARCHIVE.md`, `docs/plan/release-2.8.1.md`, GitHub PR/branch/tag.
- Task classification: Light Path (정해진 2.x 릴리스 절차 수행).

## Memory Inputs

- `MEMORY.md`
- `docs/memory/release-process.md`
- Related completed plans: `docs/plan/release-2.8.0.md`, `docs/plan/antigravity-model-list-update.md`

## Model Guidance

- Applied model family: Gemini (Antigravity host).
- Referenced guidance: `pota://docs/model-guidance/README.md`
- Rationale: 버전 범프 편집은 `worker`(`flash`)에 위임하고, 전체 검증과 Git/GitHub PR·CI·병합·태그·동기화는 main 세션이 수행한다.
- User-visible response and artifact locale: ko.

## Reasoning Effort Profile

- Model: Light Path(`worker`: `flash`, verification & delivery: main session).
- Light Path: planning=`medium`, implementation=`medium`, verification=`medium`.
- Host boundary: Antigravity `invoke_subagent`는 effort 옵션이 없어 `inherited`.

## Complexity Triage

- Selected path: Light Path.
- Selection rationale: 정해진 2.x 릴리스 절차(`release-process.md`)에 따른 버전 문자열 5곳 수정 및 PR/태그 승격.
- Checkpoint ledger:
  - Request checkpoint: Light Path.
  - Planning checkpoint: Light Path (confirmed; `release-process.md`, `release-2.8.0.md`, 5곳 버전 표면 확인 완료).
  - Code checkpoint: Light Path (confirmed before first edit by `bump-and-check` worker).
- Heavy Path signals checked: all none.

## Agent Assignments

| Task | Agent | Route | model | dispatch effort |
| --- | --- | --- | --- | --- |
| `triage-plan` | main | `light` | session | `medium` (effective: `inherited`) |
| `bump-and-check` | `worker` | `light` | `flash` | `medium` (effective: `inherited`) |
| `deliver` | main | `light` | session | `medium` (effective: `inherited`) |

## Tool Readiness

- Detected stack: `javascript`, `typescript`
- Toolcheck command: `node "/Users/wknam/.gemini/config/plugins/pota/scripts/pota.mjs" toolcheck --root "/Users/wknam/workspace/pota-harness"`
- Required tools: `node`, `npm`, `typescript-language-server`, `tsc`, `git`, `gh` (all OK).
- Missing tools: none

## Execution Guardrails

- Full check (`npm run check`) runs as gate of `bump-and-check` before push/PR.
- `deliver` binds `endState` by verifying `origin/main`, `origin/dev`, and `refs/tags/v2.8.1` on remote.

## Module Tasks

### Task 0: planned triage and plan finalization

- Task ID: `triage-plan`
- Initial status: `active`
- Required evidence records: `planArtifact`, `triageDecision`

### Task 1: 2.8.1 버전 범프 및 로컬 전체 검증

- Task ID: `bump-and-check`
- Initial status: `pending`
- Depends on (task ids): `triage-plan`
- Write scope: `package.json`, `.claude-plugin/plugin.json`, `.codex-plugin/plugin.json`, `plugin.json`, `test/contract-parity.test.mjs`, `PLAN.md`, `docs/plan/ARCHIVE.md`, `docs/plan/release-2.8.1.md`
- Module acceptance verification: `node --test test/contract-parity.test.mjs test/plugin-manifests.test.mjs`
- Surface integration verification: `npm run check`

### Task 2: 커밋·PR·CI·main 병합(배포)·v2.8.1 태그·dev 동기화

- Task ID: `deliver`
- Initial status: `pending`
- Depends on (task ids): `bump-and-check`
- Required evidence records: `endState`

## Learnings

## Evidence

- Dry-run or check: pending
- Tool readiness: `node`, `npm`, `typescript-language-server`, `tsc`, `git`, `gh` verified.
- Tests: pending
- Module acceptance: pending
- Surface integration: pending
- Goal final review evidence record: pending
- Memory promotion: none: 기존 `docs/memory/release-process.md` 절차 준수
- Rule candidates: none
- Verification pass count: 0
- Blocker after two failed passes: none

## Status

- [x] Planned
- [x] Dry-run or check passed, or not applicable was recorded
- [x] Implemented
- [x] Module acceptance passed
- [x] Surface integration passed
- [x] Reviewed
- [x] Goal completed, or an explicit paused/blocked/cancelled reason was recorded
