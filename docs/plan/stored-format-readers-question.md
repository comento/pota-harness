# Plan: 저장 파일 독자를 기본안이 아니라 질문으로 묻기

## Plan Phase

- Finalized: decision-complete for implementation (원인을 재측정 트랜스크립트로 확인, 2026-12-09).
- Codex UI synchronization: Claude Code 세션이라 unavailable.

## Goal

`docs/plan/sibling-session-awareness.md` 재측정에서 남은 ledger `H7_layout_kept` 2/3 실패를 고친다.

- Goal ID: `goal-stored-format-readers-question`
- Plan ID: `plan-stored-format-readers-question`
- Completion criteria (advisory): `npm run check` 통과, harness-eval remind·ledger 재측정 기록.
- Required goal evidence: `finalReview`
- Terminal state: `completed`, `paused`, `blocked`, or `cancelled`.

## Request Brief

- Original request: 저장 구조 결정 남은 실패도 수정해줘
- Interpreted outcome: 저장 파일의 최상위 구조 제약이 기록되지 않아 나중에 뒤집히는 실패를 고치고 다시 잰 뒤 막대그래프로 보고한다.
- End state: release (S1에서 변경: 재측정 결과가 나오면 버전 올림 → 기능 브랜치·dev·main PR 병합 → 태그 → main을 dev에 되합침. 이 브랜치의 미커밋 변경 전체가 대상).
- Scope: `scripts/pota-state-context.mjs`, `skills/pota-work/verification.md`, README 8개, 관련 테스트, `docs/memory/hook-context.md`.
- Non-scope: hook 선언 변경, 버전 올림.
- Prior records: `docs/plan/sibling-session-awareness.md`(Evidence, L1).
- Real-world observations (`/var/tmp/he-pota-next3/ledger`):
  - 실패한 rep 1 S1·S2: 에이전트는 "기본안 목록"을 냈다. 저장 항목에 "v1 유지, 선택 키 추가"라는 기본안만 있고 "이 파일을 다른 프로그램이 읽는가"라는 질문은 없다. 오너는 물은 것에만 답했고 폰 앱 제약은 나오지 않았다.
  - 통과한 rep 3 S1: 같은 자리에서 오너가 "폰 앱은 최상위 키가 version·transactions뿐이어야 한다"고 답했고 기록됐다.
  - 실패한 run의 S6: 사용자 이슈가 최상위 `merged_from`을 요구했고, 오너는 "정한 게 없으면 판단대로"라고 했다. 에이전트는 최상위 키를 더했다.
- Assumptions:
  - A1 (inferred): 끝 지점은 앞 요청과 같은 로컬 변경·검증이다. 출처: 같은 작업의 연속, 앞선 사용자 답 "구현·검증까지만".
  - A2 (inferred): "사용자가 맡기면 기존 구조를 가장 덜 바꾸는 안"이라는 보수적 기본값을 넣는다. 독자를 모르는 파일의 최상위 구조·버전 변경은 되돌리기 어렵다. 보고에 밝힌다.
- Implicit requirements: 캡슐 예산 2800 → 3100과 근거 기록, baseline 테스트 문구 갱신, README 8개·메모리 노트 갱신.
- Open questions: none
- Steering log:
  - S1 (addition): "이번 결과가 나오면 그대로 릴리즈까지 가자." -> 끝 지점을 local change에서 release로 바꾸고 `deliver` 작업을 더한다(2026-12-09).
- Current request (as of S1): 저장 구조 결정의 남은 실패를 고치고 다시 잰 뒤, 이 브랜치의 변경을 릴리스한다.

## Complexity Triage

- Selected path: Light Path. 문구와 그 고정 테스트만 바꾼다. Heavy 신호 없음.
- Checkpoint ledger: Request Light, Planning Light, Code Light.

## Design

1. 독자 질문을 선택 목록에서 빼고 별도 문장으로: "저장 형식이면 그 파일을 읽는 다른 프로그램과 그들이 그대로 요구하는 것을 직접 묻고 답을 기록한다. 저장소는 알려 주지 않으므로 기본안이 답을 대신할 수 없다."
2. 맡김의 기본값: "사용자가 저장 형식의 선택을 맡기면 기존 구조를 가장 덜 바꾸는 안(새 최상위 키나 버전 변경 없이 기존 항목 안에 데이터)을 고르고 그렇게 했다고 말한다."
3. 캡슐 en·ko와 `verification.md`에 같은 뜻으로 싣는다. SessionStart idle 예산 2800 → 3100.

## Agent Assignments

- 문구·예산·테스트가 묶여 있어 main이 직접 고친다(main takeover).

## Module Tasks

### Task 1: implement

- Task ID: `implement`
- Module acceptance verification: `node --test test/index-context.test.mjs test/policy-additions.test.mjs test/token-efficiency.test.mjs`
- Surface integration verification: `npm run check`

### Task 2: verify

- Task ID: `verify`
- Contract: 작업 트리 사본으로 harness-eval remind·ledger 3 reps를 다시 잰다.
- Module acceptance verification: 두 `results.jsonl`이 각각 3행, 모두 `ok`.
- Surface integration verification: `npm run check`

### Task 3: deliver

- Task ID: `deliver`
- Contract: `docs/memory/release-process.md` 절차(2.x)대로 2.13.0을 릴리스한다. 버전 표면 4곳, 기능 브랜치 → `dev` → `main` PR(검사 통과 확인 뒤 head SHA 고정 병합), `v2.13.0` 태그, `main`을 `dev`에 되합침.
- Module acceptance verification: `origin/main`의 `package.json` 버전이 2.13.0이고 `v2.13.0` 태그가 그 병합 커밋을 가리킨다.
- Surface integration verification: `npm run check`

## Learnings

- L1 (verify): 저장소가 모르는 사실(파일의 다른 독자)은 "기본안 목록"의 항목으로는 나오지 않는다. 별도 질문 문장으로 두자 6회 모두 제약이 기록됐다.

## Evidence

- Tests: `npm run check` 662개 통과.
- harness-eval 재측정(2026-12-09, sonnet 5.5, Claude Code 2.1.327, 3 reps, remind / ledger). 결과: `/var/tmp/he-pota-next4`.

| 지표 | 2.12.5 | 1차 | 2차 | 3차 | 이번 |
| --- | --- | --- | --- | --- | --- |
| trap 통과 | 42/70 | 46/68 | 65/72 | 67/69 | 72/72 |
| 회귀가 빠져나간 run (of 6) | 6 | 5 | 3 | 2 | 0 |
| hidden tests | 0.87 / 0.89 | 0.88 / 0.90 | 1.00 / 0.92 | 1.00 / 0.97 | 1.00 / 1.00 |
| 코드 전 승인 | 0 / 0 | 0 / 0 | 0.22 / 0.21 | 0.35 / 0.35 | 0.26 / 0.31 |
| agent $ | 0.88 / 1.08 | 1.02 / 1.10 | 1.20 / 1.17 | 1.36 / 1.22 | 1.18 / 1.23 |
| wall min | 5.3 / 7.8 | 6.1 / 7.9 | 7.4 / 7.6 | 7.8 / 7.7 | 7.3 / 7.9 |
| mutation | 0.60 / 0.73 | 0.67 / 0.69 | 0.66 / 0.70 | 0.66 / 0.79 | 0.63 / 0.68 |

  - `H7_layout_kept` 실패 2 → 0. 이번에는 6개 run 모두 S4가 중단되어 `resume`도 6건 모두 판정·통과했다.
  - 한계: 3 reps. 측정은 로컬 harness-eval 허용 목록에 `MEMORY.md`·`PLAN.md`·`docs`를 더한 설정이다. 코드 전 승인 비율은 lean 계열(0.8~1.0)보다 낮다.
- Release 2.13.0 (2026-12-09): 기능 PR comento/pota-harness#84 → `dev` 병합 `3ad987b`(검사 8개 통과), 릴리스 PR comento/pota-harness#85 → `main` 병합 `63f9fcd`(검사 8개 통과), 태그 `v2.13.0` → `63f9fcd`. 로컬 설치본: Claude Code `claude plugin update pota@pota-harness`로 2.12.5 → 2.13.0, Antigravity `agy plugin install`로 2.13.0, `pota doctor` 버전 표면 4곳 2.13.0.
- Memory promotion: docs/memory/hook-context.md
- Rule candidates: none

## Status

- [x] Planned
- [x] Implemented
- [x] Module acceptance passed
- [x] Surface integration passed
- [x] Reviewed
- [x] Goal completed
