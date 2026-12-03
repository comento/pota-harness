# Plan: 최상위 모델을 쓸 수 없을 때 한 단계 아래 모델로 자동 전환

## Plan Phase

- Finalized: decision-complete for implementation (2026-12-02).
- Codex UI synchronization: Claude Code 세션이라 unavailable.

## Goal

위임한 subagent의 모델(예: fable)이 사용 한도나 접근 불가로 거부되면 Pota가 그 사실을 기록하고, 정해진 시간 동안 위임 상한을 한 단계 아래(opus)로 낮춰 다시 위임하게 하며, 그동안 설계·main 모델 게이트가 낮춘 모델을 받아들이게 한다.

- Goal ID: `goal-model-fallback`
- Plan ID: `plan-model-fallback`
- Completion criteria (advisory): `npm run check` 통과, 실제 hook 경로 확인, 2.12.1 릴리스.
- Required goal evidence: `finalReview`
- Terminal state: `completed`, `paused`, `blocked`, or `cancelled`.

## Request Brief

- Original request: 아니. fable등 최상위 모델이 안되면 그 아래 모델로 전환하는 기능이 있어야 해
- Interpreted outcome: 사용자가 수동으로 상한을 설정하지 않아도, 최상위 모델이 막히면 Pota가 자동으로 한 단계 아래 모델로 위임을 바꾼다. 한도가 풀리면 저절로 원래대로 돌아간다.
- End state: 릴리스(사용자 답변: "릴리스까지"). 커밋, dev·main PR 병합, 태그 `v2.12.1`, 이 컴퓨터의 Claude Code·Antigravity 설치본 업데이트.
- Scope: 새 `scripts/pota-model-fallback.mjs`, `scripts/pota-model-ceiling.mjs`(기록 병합), `scripts/pota-state.mjs`(`post-tool-use-failure` 이벤트), `scripts/pota-state-context.mjs`(상한 줄), `hooks/hooks.json`(Claude `PostToolUseFailure`), `scripts/pota.mjs`(`model` 명령), `scripts/pota-goal-cli.mjs`(게이트용 상한), `scripts/pota-doctor.mjs`, 두 `delegation.md`, README 8개, `docs/memory/delegation-model-routing.md`, 테스트.
- Non-scope: main 세션 모델의 전환(호스트가 한다), Codex·Antigravity의 실패 hook(해당 이벤트가 없어 CLI 기록으로 대신한다), 사용자 상한 설정의 의미 변경.
- Prior records: `docs/memory/delegation-model-routing.md`(4-tier, 상한, 게이트), `skills/pota-plan/delegation.md` "Model Ceiling"(지금은 거부될 때마다 한 단계 아래로 다시 보내고 게이트를 waiver로 통과). `pota plan steering`: 해당 없음.
- Real-world observations: 2026-12-02 사용자 계정의 Fable 전용 주간 한도가 96%였다(모든 모델 59%). Pota는 Heavy 설계를 `fable`로 위임하라고 하고 설계 게이트가 strongest 모델을 요구한다. Claude Code 2.1.327은 `PostToolUseFailure` hook(입력: `tool_name`, `tool_input`, `tool_use_id`, `error`, `is_interrupt`; 출력: `hookSpecificOutput.additionalContext`)을 지원한다.
- Assumptions:
  - A1 (inferred): 한도 오류 문구를 확정할 수 없어(바이너리에서 모델별 한도 문구를 찾지 못함) `usage limit`, `rate limit`, `limit reached`, `weekly limit`, `unavailable`, `not available`, `does not have access`, `billing` 같은 표현을 넓게 본다. 일시적 과부하(`overloaded`, `529`)는 하향하지 않는다.
  - A2 (inferred): 기록은 5시간 동안 위임 상한으로 쓰고(다시 막히면 다시 기록된다), 게이트는 기록 뒤 7일 동안 낮춘 모델을 받아들인다. 위임 중 기록이 만료돼 게이트가 다시 최상위 모델을 요구하는 일을 막기 위해서다.
  - A3 (inferred): 하향은 strongest→stronger, stronger→balanced 두 단계만 기록한다. balanced 아래(fast)는 상한으로 받지 않는 기존 규칙을 따른다.
  - A4 (inferred): 사용자 상한이 더 낮으면 사용자 값이 이긴다. 기록은 사용자 설정 파일을 바꾸지 않는다.
- Implicit requirements: hook 선언 테스트, doctor 격리 사본 목록(`DOCTOR_SCRIPTS`), 상한 줄 예산, 두 `delegation.md`의 동일성, README 8개 구조.
- Open questions: none
- Steering log:
- Current request (as of S0): 최상위 모델이 막히면 자동으로 한 단계 아래로 전환하고 릴리스한다.

## Complexity Triage

- Selected path: Light Path.
- Selection rationale: 기존 상한 체계에 기록 파일 하나를 병합하고 hook 이벤트 하나를 더한다. 새 계층·외부 API 없음.
- Checkpoint ledger:
  - Request checkpoint: Light.
  - Planning checkpoint: Light. 상한이 있으면 게이트와 캡슐이 이미 낮춘 모델을 받아들인다(`resolveModelCeiling`, `effectiveTier`).
  - Code checkpoint: 위 Scope.
- Heavy Path signals checked: 모두 없음.

## Design

- 기록 파일 `<POTA_HOME>/model-fallback.json`: `{ ceiling, unavailableModel, reason, recordedAt, until }`. 기록할 때 이미 더 낮은 상한이 유효하면 그것을 유지한다.
- `resolveModelCeiling({ purpose })`: 사용자 설정과 기록 중 낮은 쪽. `purpose: "dispatch"`(기본)는 `until` 전까지, `"gate"`는 `recordedAt` 뒤 7일까지 기록을 센다. 결과의 `source`는 `fallback`.
- Claude Code: `PostToolUseFailure`(matcher `Agent|Task`)에서 `tool_input.model`이 있고 오류가 한도·접근 불가이면 기록하고 `additionalContext`로 "낮춘 모델로 새 dispatch, goal assign --model로 기록"을 알린다.
- 다른 호스트와 수동: `pota model unavailable <model> [--hours <n>]`, `pota model status`, `pota model clear`.
- SessionStart 상한 줄에 임시 상한과 만료 시각을 붙인다. doctor가 기록을 보인다.

## Agent Assignments

- main이 직접 고친다(main takeover 기록).

## Tool Readiness

- Detected stack: javascript. `pota toolcheck` 통과(같은 세션).

## Module Tasks

### Task 0: `triage-plan`

- Required evidence records: `planArtifact`, `triageDecision`

### Task 1: `fallback`

- Contract: 기록·병합·만료, hook 이벤트, CLI 명령, 캡슐 줄, doctor, 게이트.
- Module acceptance verification: `node --test test/model-fallback.test.mjs test/model-ceiling.test.mjs`
- Surface integration verification: `node --test test/main-model-gate.test.mjs test/goal-effort.test.mjs test/plugin-manifests.test.mjs test/doctor.test.mjs`

### Task 2: `deliver`

- Contract: 문서, 전체 검사, 릴리스, 설치본 업데이트.
- Module acceptance verification: `npm run check`
- Surface integration verification: 설치본의 `pota doctor` 버전과 실제 hook 실행.

## Learnings

- Claude Code의 `PostToolUseFailure`는 `Agent` 실패에도 발동한다. 실제 세션에서 없는 subagent 종류로 위임을 실패시켜 hook이 `PostToolUseFailure:Agent`로 실행되고, 한도 오류가 아니라 `{}`를 돌려주며 아무것도 기록하지 않는 것을 확인했다.
- 실제 한도 거부 문구는 확인하지 못했다(이 컴퓨터의 Fable 한도가 96%라 거부가 나지 않았다). 판정 정규식은 넓게 잡았고, 놓치면 에이전트가 `pota model unavailable <model>`로 기록하도록 위임 규칙에 적었다.
- `hooks/codex.json`은 `hooks/hooks.json`에서 파생된다는 테스트 계약이 있어, Claude 전용 이벤트를 빼고 파생하도록 계약을 고쳤다.
- Memory promotion: `docs/memory/delegation-model-routing.md` "자동 하향(2.12.1)", `docs/memory/lifecycle-install.md`(usage 목록).

## Evidence

- `fallback`: `node --test test/model-fallback.test.mjs test/model-ceiling.test.mjs`, `node --test test/main-model-gate.test.mjs test/goal-effort.test.mjs test/plugin-manifests.test.mjs test/doctor.test.mjs test/cli-contract-hardening.test.mjs` 영수증. `claude plugin validate .` 통과.
- 실제 hook 경로: `claude -p --model haiku --plugin-dir <이 트리 사본> --include-hook-events`에서 `PostToolUseFailure:Agent` hook이 실행되고 `exit_code 0`, 출력 `{}`(한도 오류 아님), 기록 파일 없음.
- `deliver`: dev PR comento/pota-harness#69(병합 `0145fa9`), main PR comento/pota-harness#70(병합 `2ae42f6`, 태그 `v2.12.1`), 두 PR 모두 CI 8개 job 통과. `dev`를 `2ae42f6`으로 맞췄다. 이 컴퓨터의 Claude Code(user) 2.12.0→2.12.1, Antigravity 2.12.1, 두 설치본 `pota doctor` 실패 없음·`model-fallback: none`. Claude 설치본의 `hooks/hooks.json`에 `PostToolUseFailure`가 있다.

## Status

- [x] Planned
- [x] Implemented
- [x] Goal completed, or an explicit paused/blocked/cancelled reason was recorded
