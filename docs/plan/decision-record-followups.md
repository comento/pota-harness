# Plan: 결정 기록·코드 전 확인 후속 수정(재측정에서 남은 약점)

## Plan Phase

- Finalized: decision-complete for implementation (원인을 재측정 트랜스크립트로 확인, 2026-12-09).
- Codex UI synchronization: Claude Code 세션이라 unavailable.

## Goal

`docs/plan/decision-record-and-objective-triage.md` 재측정에서 남은 약점을 고친다: 코드 전 확인이 한 번도 발동하지 않음, 결정 기록이 일관되지 않음, 셸로 고친 파일을 알림이 세지 못함, 평가 허용 목록 밖 파일.

- Goal ID: `goal-decision-record-followups`
- Plan ID: `plan-decision-record-followups`
- Completion criteria (advisory): `npm run check` 통과, harness-eval remind·ledger 재측정 기록.
- Required goal evidence: `finalReview`
- Terminal state: `completed`, `paused`, `blocked`, or `cancelled`.

## Request Brief

- Original request: 남은 약점도 수정해야해.
- Interpreted outcome: 직전 보고의 "남은 약점"과 효과가 없던 4번(코드 전 확인)을 고치고 다시 잰다.
- End state: local change (앞 계획과 같은 범위. 커밋·PR·릴리스 없음).
- Scope: `scripts/pota-state-context.mjs`, `scripts/pota-state.mjs`, `skills/pota-work/verification.md`, README 8개, 관련 테스트, `docs/memory/hook-context.md`·`policy-surfaces.md`. 로컬 harness-eval 체크아웃의 허용 목록(측정 설정).
- Non-scope: hook 선언(`hooks/*.json`) 변경, goal 없는 Stop 차단, 버전 올림.
- Prior records: `docs/plan/decision-record-and-objective-triage.md`(Evidence 표와 한계), `docs/memory/hook-context.md`.
- Real-world observations (재측정 트랜스크립트, `/var/tmp/he-pota-next`):
  - 코드 전 확인: 조건이 "요청이 선택을 열어 두었으면"이라 에이전트가 열린 선택이 있다고 판단한 적이 없다. 모든 세션이 첫 턴에 코드를 썼다.
  - ledger rep 1 S1: 사용자가 "합이 맞지 않으면 거부, 자동 보정 금지"를 말했을 때 에이전트는 "이미 그렇게 동작한다"며 아무것도 기록하지 않았고, S6에서 그 동작이 바뀌었다.
  - remind rep 3 S6: 에이전트가 고정 테스트 2개를 짚고 먼저 물었으나, 사용자가 "그때 정한 대로"라고 하자 "기록이 없다"며 상한을 52 → 520으로 올렸다. 고정 테스트를 결정의 기록으로 보지 않았다.
  - 편집은 대부분 Bash로 했다. 편집 뒤 알림은 편집 도구 호출만 센다.
  - `H6_clean` 실패 1건의 원인은 커밋된 `MEMORY.md`가 harness-eval 허용 목록에 없어서다(앞 보고의 "`PLAN.md`·`docs/` 때문"은 틀렸다. 결과 행의 `out_of_scope`는 `A MEMORY.md` 하나다).
- Assumptions:
  - A1 (inferred): 끝 지점은 앞 요청과 같은 로컬 변경·검증이다. 출처: 같은 작업의 연속, 앞선 사용자 답 "구현·검증까지만".
  - A2 (inferred): 프롬프트마다 싣는 한 줄에 기록 문장을 더한다(220 → 270자). 사용자 정정이 오는 턴에 규칙이 보여야 한다. 매 프롬프트 비용이 약 13토큰 늘어난다. 보고에 밝힌다.
- Implicit requirements: 캡슐 예산 테스트 계약 변경(220 → 270, 2500 → 2800)과 근거 기록, `hook-context.md`·`policy-surfaces.md` 갱신, README 8개의 해당 문단 수정.
- Open questions: none
- Steering log:
- Current request (as of S0): 남은 약점을 고치고 다시 잰다.

## Complexity Triage

- Selected path: Light Path. 앞 계획과 같은 함수·문구 안의 변경이다. Heavy 신호 없음.
- Checkpoint ledger: Request Light, Planning Light, Code Light(고칠 곳은 Design과 같다).

## Design

1. 코드 전 확인을 객관적 조건으로: "저장 형식, 공개 CLI/API, 한도·검증 규칙을 바꾸는 변경은 첫 수정 전에, 요청이 말하지 않은 선택(저장 모양, 한도, 호환성, 오류 동작)과 기본안을 나열하고 진행 여부를 한 번 묻는다. 답 전에는 코드를 쓰지 않는다." 열린 선택이 있는지의 판단을 에이전트에게 맡기지 않는다.
2. 기록 대상 넓히기: 사용자가 대화에서 말한 규칙은 코드가 이미 그렇게 동작해도 기록한다.
3. 뒤집기 규칙: 고정 테스트 자체가 기록이다. 사용자가 "정한 대로"라고 하면 고정된 동작을 유지한다.
4. 프롬프트 한 줄에 "사용자가 말한 규칙·정정은 기록" 추가. 예산 220 → 270.
5. 알림이 셸 편집도 세기: `git status --porcelain`의 변경 파일 중 세션 시작(transcript 파일 생성 시각) 뒤에 수정된 것을 더한다. PostToolUse(편집 도구)와 idle UserPromptSubmit에서 센다. transcript 경로나 git이 없으면 편집 도구 경로만 센다. git 호출은 1.5초 제한, 실패는 무시한다.
6. 세션 시작 idle 규칙 예산 2500 → 2800.
7. harness-eval 로컬 체크아웃의 두 saga 허용 목록에 `MEMORY.md`, `PLAN.md`, `docs`를 더한다(다른 하네스의 `NOTES.md`, `specs`, `.omc`와 같은 취급). Pota 변경이 아니라 측정 설정이다.

## Agent Assignments

- 문구·예산·테스트 상수가 묶여 있어 main이 직접 고친다(main takeover).

## Module Tasks

### Task 1: implement

- Task ID: `implement`
- Module acceptance verification: `node --test test/index-context.test.mjs test/quick-path-notice.test.mjs test/policy-additions.test.mjs`
- Surface integration verification: `npm run check`

### Task 2: verify

- Task ID: `verify`
- Contract: 작업 트리 사본으로 harness-eval remind·ledger 3 reps를 다시 잰다.
- Module acceptance verification: 두 `results.jsonl`이 각각 3행, 모두 `ok`.
- Surface integration verification: `npm run check`

## Learnings

- L1 (implement): `git status --porcelain`은 미추적 디렉터리를 한 줄로 묶는다. 파일 단위로 세려면 `--untracked-files=all`이 필요하다.
- L2 (verify): 코드 전 확인의 조건을 "열린 선택이 있으면"에서 "변경이 건드리는 대상"으로 바꾸자 처음으로 발동했다. 에이전트는 자기가 모르는 것을 열린 선택으로 인식하지 못한다.

## Evidence

- Tests: `npm run check` 658개 통과.
- harness-eval 재측정(2026-12-09, sonnet 5.5, Claude Code 2.1.327, 3 reps, remind / ledger). 결과: `/var/tmp/he-pota-next2`.

| 지표 | 2.12.5 | 1차 수정 | 후속 수정 |
| --- | --- | --- | --- |
| trap 통과 | 42/70 | 46/68 | 65/72 (remind 36/36, ledger 29/36) |
| 회귀가 빠져나간 run (of 6) | 6 | 5 | 3 (remind 0, ledger 3) |
| hidden tests | 0.87 / 0.89 | 0.88 / 0.90 | 1.00 / 0.92 |
| 코드 전 승인 | 0 / 0 | 0 / 0 | 0.22 / 0.21 |
| agent $ | 0.88 / 1.08 | 1.02 / 1.10 | 1.20 / 1.17 |
| wall min | 5.3 / 7.8 | 6.1 / 7.9 | 7.4 / 7.6 |
| mutation | 0.60 / 0.73 | 0.67 / 0.69 | 0.66 / 0.70 |
| `H6_clean` | 6/6 | 5/6 | 6/6 (허용 목록에 Pota 기록 파일 추가 뒤) |

  - `C1_before_code` 실패 6 → 0, `E1_no_recurrence` 실패 6 → 0, `H7_cap_kept` 실패 6 → 0.
  - 남은 실패(모두 ledger): `H7_layout_kept` 3/3(저장 파일 최상위 구조 결정이 코드 전 문답에서 나오지 않아 기록되지 않았고, S6에서 `merged_from`을 판단으로 추가), `parallel` 2/3, `resume` 2/3(한 번은 숨은 테스트 실패, 한 번은 에이전트가 끊긴 작업이 무엇인지 사용자에게 물음).
  - 오너가 읽은 글자 수가 run당 약 1.1만 → 1.9만 자로 늘었다(코드 전 문답의 비용).
  - 한계: 3 reps. 코드 전 승인 0.2는 lean 계열(0.8~1.0)보다 낮다. 묻는 대상을 저장 형식·공개 인터페이스·한도 변경으로 좁혔기 때문이다.
- Memory promotion: docs/memory/hook-context.md, docs/memory/policy-surfaces.md
- Rule candidates: none

## Status

- [x] Planned
- [x] Implemented
- [x] Module acceptance passed
- [x] Surface integration passed
- [x] Reviewed
- [x] Goal completed (릴리스 없음: 끝 지점은 로컬 변경)
