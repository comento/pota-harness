# Plan: 스티어링이 goal 로드맵과 DAG에 반영되게 하기

## Plan Phase

- Finalized: decision-complete for implementation after planned triage.
- Native UI 동기화: `mcp__ccd_turn__update_plan` 사용. `create_goal` 없음.

## Goal

스티어링 뒤에도 DAG가 실제 작업을 보여 주게 한다.

- Plan ID: `steering-updates-roadmap`
- Completion criteria: 아래 세 원인이 재현 테스트로 막히고 `npm run check`가 통과하며 2.19.2가 설치된다.
- Required goal evidence: `finalReview`

## Request Brief

- Original request: "추가로 스티어링을 좀 했을 때 dag가 길을 잃는 경우가 종종 있었어", 수정안 세 가지를 보고받은 뒤 "고쳐서 릴리스"
- Interpreted outcome: 추가·방향 전환·완료 뒤 정정이 로드맵 변경 없이 기록만 되는 일이 없고, 재계획이 진행 중인 task를 말없이 지우지 않는다.
- End state: `main` 릴리스(태그 포함)와 이 컴퓨터의 설치본 업데이트
- Scope: `goal steer`·`goal replan` CLI, 관련 skill·README·메모리 노트, 테스트, 버전 2.19.2.
- Non-scope: DAG 패널 렌더링, 상태 schema, `goal replan`이 다시 적은 task의 증거를 지우는 기존 동작.
- Prior records: `request-brief-steering`(S4에서 분류를 정함), `state-sync-steer-triage-gates`(2.15.0), `docs/memory/goal-state.md`.
- Real-world observations: 최근 30일 로컬 기록에서 addition·redirect 83건 중 35건이 `goal steer`로만 기록됐다. 추적한 31건 중 19건은 로드맵을 고치지 않고 goal을 끝냈다. collabo "Release 02"는 모든 task가 끝난 상태에서 정정이 기록돼 진행 중 task가 없었다.
- Assumptions:
  - A1 (evidence): 지침은 이미 addition·redirect에 `goal replan`을 쓰라고 한다. 지침 추가가 아니라 CLI가 막아야 한다.
  - A2 (inferred): 거부만 하면 다시 우회하므로, 거부 메시지에 남은 task를 채운 `goal replan` 명령을 넣는다.
- Implicit requirements: README 8개 언어, `docs/memory/goal-state.md`, usage 고정 테스트, 버전 표면 4개.
- Open questions: none
- Steering log:
- Current request (as of S0): 세 원인을 고쳐 2.19.2로 릴리스하고 이 컴퓨터를 업데이트한다.

## Contract

1. `goal steer`는 로드맵을 유지하는 `correction`만 기록한다. `addition`·`redirect`는 아무것도 쓰지 않고 거부하며, 바로 쓸 수 있는 `goal replan` 명령을 낸다. 명령은 새 task 자리와 남은 task를 담고, 진행 중 task에 의존하던 task는 새 task에도 의존한다.
2. 모든 task가 완료된 goal에서는 `correction`도 같은 방식으로 거부한다.
3. `goal replan`은 새 목록에 없는 진행 중 task를 증거·담당 기록과 함께 유지하고 stderr로 알린다. `--drop-active`를 주면 지운다. 새 목록에 같은 id가 있으면 기존처럼 교체한다.

## Complexity Triage

- Selected path: Light Path. 기존 CLI 함수 두 개와 문구를 고치고 새 계층은 없다.
- Heavy Path signals checked: 새 모듈·추상화·인증·외부 API·DB·동시성(기존 state lock 안에서만 변경)·다중 도메인 리팩터·추가 신중 요청 모두 none.
- Checkpoint ledger: request Light, planning Light, code Light(호출자는 `pota-goal-cli.mjs`와 테스트뿐).

## Agent Assignments

| Task | Agent | Route | model | dispatch effort |
| --- | --- | --- | --- | --- |
| 전체 | main 직접(작고 서로 의존하는 변경) | light | session | session |

## Module Tasks

- `implement`: 재현 테스트, CLI, 지침. 검사: `test/request-brief.test.mjs`, `test/goal-state.test.mjs`.
- `verify`: `npm run check`, 변경본으로 실제 세션 스티어링 확인.
- `deliver`: dev PR → main PR → `v2.19.2` → `dev` 역병합 → 로컬 업데이트와 `doctor`.

## Evidence

- 재현: 임시 저장소에서 2.19.1이 세 원인을 모두 보였다(`goal steer` addition·redirect 뒤 로드맵 불변, 재계획에서 빠진 active task와 receipt 삭제, 모든 task 완료 뒤 정정에서 active task 없음).
- 테스트: `test/goal-steer-roadmap.test.mjs` 5개가 수정 전 모두 실패, 수정 후 모두 통과. 옛 동작을 고정한 기존 테스트 5개는 새 계약으로 바꿨다. `npm run check` 750개 통과.
- 실제 세션(`tools/behavior-eval`, 임시 fixture, 12세션, 환산 비용 $13.82):
  - 계획 → 추가 → 방향 전환 3턴에서는 2.19.1(3세션)과 변경본(5세션) 모두 `goal replan`을 써서 차이가 없었고, 변경본 로드맵에 군더더기 task가 남지 않았다.
  - `goal steer --kind addition`을 쓰라고 시킨 경우 2.19.1은 2/2 로드맵 변경 없이 기록했고, 변경본은 2/2 거부된 뒤 안내된 `goal replan`으로 기록했다.
  - 긴 실사용 세션에서 빈도가 줄었는지는 릴리스 뒤 기록으로만 알 수 있다.
- dev-pr: https://github.com/comento/pota-harness/pull/127 (CI 8개 통과, 병합 `4450fd9`).
- main-pr: https://github.com/comento/pota-harness/pull/128 (CI 8개 통과, 병합 `9424b61`), 태그 `v2.19.2`.
- 로컬 설치: Claude Code와 Antigravity 모두 2.19.1 → 2.19.2, `doctor` 정상. 두 사본에서 `goal steer --kind addition` 거부와 active task 유지를 확인했다. Codex는 이 컴퓨터에 없어 확인하지 않았다.
- Rule candidates: none
- Memory promotion: docs/memory/goal-state.md
