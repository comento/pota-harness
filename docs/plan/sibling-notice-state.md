# Plan: 형제 세션 알림이 끝난 세션을 작업 중이라고 말하지 않게 하기

## Plan Phase

- Finalized: decision-complete for implementation after planned triage.
- Native UI 동기화: `mcp__ccd_turn__update_plan` 사용. `create_goal` 없음.

## Goal

Pota가 다른 세션의 상태를 사실대로 알리고, 에이전트가 확인하지 않은 상태를 단정하지 않게 한다.

- Plan ID: `sibling-notice-state`
- Completion criteria: 끝난 세션을 "작업 중"이라고 알리지 않고, 알림이 세션별로 중복되지 않으며, 보고 규칙이 정본과 캡슐에 있고, `npm run check`가 통과하며 2.19.4가 설치된다.
- Required goal evidence: `finalReview`

## Request Brief

- Original request: 스크린샷과 "Opus 5.6이 이런 증상이 좀 있어.", 원인과 수정안 세 가지를 보고받은 뒤 "고쳐서 릴리스"
- Interpreted outcome: (1) 알림을 사실대로, (2) 세션별 중복 제거, (3) 상태는 보고 직전에 읽은 결과로만 쓰는 규칙.
- End state: `main` 릴리스(태그 포함)와 이 컴퓨터의 설치본 업데이트
- Scope: `siblingNotice`, 세션별 guard, `verification.md`, SessionStart 캡슐, 테스트, 메모리 노트, 버전 2.19.4.
- Non-scope: goal 단위 guard.
- Prior records: `docs/plan/sibling-session-awareness.md`, `docs/memory/hook-context.md`.
- Real-world observations: 2026-12-23 pota-agent 세션에서 상대 세션은 14:27에 배포까지 끝냈는데 14:35에 시작한 세션이 14:52에 "지금 작업 중" 알림을 받고 "그쪽 변경은 아직 없었다"고 보고했다. 12월 9일 이후 실사용 알림 87건 중 상대를 찾은 82건에서 60건은 상대의 턴이 이미 끝나 있었고, 한 세션이 같은 알림을 최대 6번 받았다.
- Assumptions:
  - A1 (evidence): 파일 수정 시각은 대화가 끝난 뒤에도 바뀐다. 마지막 user·assistant 기록의 `timestamp`를 쓰고, 없으면 수정 시각을 쓴다. 직전 세션 중단 알림의 24시간 창도 같은 시각을 쓴다.
  - A2 (inferred): 같은 "세션 하나가 guard 칸 하나를 덮어쓰는" 결함이 `quick-path`와 `memory-paths`에도 있어 함께 고친다.
  - A3 (inferred): 작업 중 알림 뒤 그 세션이 끝나면 앞 알림이 낡으므로, 작업 중과 끝남을 세션당 각각 한 번 알린다.
- Implicit requirements: `docs/memory/hook-context.md`, `docs/memory/policy-surfaces.md`, 캡슐 예산 테스트, 버전 표면 4개와 기대값.
- Open questions: none
- Steering log:
- Current request (as of S0): 세 가지를 고쳐 2.19.4로 릴리스하고 이 컴퓨터를 업데이트한다.

## Complexity Triage

- Selected path: Light Path. 기존 hook 함수와 guard 함수, 문구를 고친다.
- Heavy Path signals checked: 모두 none. 동시성은 세션별 파일로 나눠 공유 쓰기를 없앤다(`main-model` 기록의 기존 방식).
- Checkpoint ledger: request Light, planning Light, code Light(호출자는 `pota-state.mjs`뿐).

## Agent Assignments

| Task | Agent | Route | model | dispatch effort |
| --- | --- | --- | --- | --- |
| 전체 | main 직접(작고 서로 의존하는 변경) | light | session | session |

## Module Tasks

- `implement`: 재현 테스트, hook, 규칙. 검사: `test/sibling-session.test.mjs`, `test/index-context.test.mjs`.
- `verify`: `npm run check`, 실제 기록 재생, 실제 세션 전후 비교.
- `deliver`: dev PR → main PR → `v2.19.4` → `dev` 역병합 → 로컬 업데이트와 `doctor`.

## Evidence

- 재현: 새 테스트 3개가 수정 전 모두 실패하고 수정 후 통과했다. 끝난 세션을 "working now"로 고정하던 기존 테스트는 턴 중인 세션으로 바꿨다(계약 변경, 사용자 승인).
- 실제 기록 재생: 보고된 두 세션의 시각으로 hook을 실행하면 2.19.3은 "working in this checkout now"를 내고 변경본은 내지 않는다.
- 실제 세션(Opus 5.6, 임시 저장소, 14세션, 환산 비용 약 $5.5):
  - 이미 끝난 세션: 2.19.3(1세션)은 그 문제를 진행 중으로 보고했고, 변경본(1세션)은 언급하지 않았다.
  - 턴 중인 세션과 이미 있는 수정 커밋: 규칙 없이 알림만 받은 3세션은 모두 "작업 중"이라고 단정했고, 규칙을 넣은 3세션은 모두 알림이라고 출처를 밝혔다. 그래도 6세션 모두 "그 세션의 커밋은 없다"고 적었다. "작업 중" 알림에 "이미 있는 커밋이 그 결과일 수 있다"를 넣은 최종본은 3세션 모두 해당 커밋을 지목하고 누구 것인지는 확인되지 않는다고 적었다.
  - 표본이 작다. 다른 모델과 긴 세션은 재지 않았다.
- 검사: `npm run check` 755개 통과.
- dev-pr: https://github.com/comento/pota-harness/pull/133 (CI 8개 통과, 병합 `291e398`).
- main-pr: https://github.com/comento/pota-harness/pull/134 (CI 8개 통과, 병합 `56fa4b5`), 태그 `v2.19.4`.
- 로컬 설치: Claude Code 2.19.3 → 2.19.4, Antigravity 2.19.4, `doctor` 정상, 두 사본 모두 새 문구 포함. 설치된 사본으로 보고된 사례를 재생하면 잘못된 알림이 없다. Codex는 이 컴퓨터에서 확인하지 않았다.
- Rule candidates: none
- Memory promotion: docs/memory/hook-context.md
