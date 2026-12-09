# Plan: 같은 체크아웃의 다른 세션 알기와 저장 파일 독자 묻기

## Plan Phase

- Finalized: decision-complete for implementation (원인을 재측정 트랜스크립트로 확인, 2026-12-09).
- Codex UI synchronization: Claude Code 세션이라 unavailable.

## Goal

`docs/plan/decision-record-followups.md` 재측정에서 ledger에 남은 세 실패(저장 구조 결정, 병렬 세션, 끊긴 세션 재개)를 고친다.

- Goal ID: `goal-sibling-session-awareness`
- Plan ID: `plan-sibling-session-awareness`
- Completion criteria (advisory): `npm run check` 통과, harness-eval remind·ledger 재측정 기록.
- Required goal evidence: `finalReview`
- Terminal state: `completed`, `paused`, `blocked`, or `cancelled`.

## Request Brief

- Original request: 남은 세 가지도 수정해줘. 그리고 결과는 지금처럼 막대그래프로 보고해줘
- Interpreted outcome: 세 실패의 원인을 Pota에서 고치고 다시 잰 뒤, 다른 하네스와 함께 막대그래프로 보고한다.
- End state: local change (앞 두 계획과 같은 범위. 커밋·PR·릴리스 없음).
- Scope: `scripts/pota-state.mjs`, `scripts/pota-state-context.mjs`, `skills/pota-work/verification.md`, README 8개, 관련 테스트, `docs/memory/hook-context.md`·`policy-surfaces.md`.
- Non-scope: hook 선언(`hooks/*.json`) 변경, goal 없는 Stop 차단, 버전 올림, 프롬프트 문자열을 해석해 "이어서 해줘"를 알아내는 것.
- Prior records: `docs/plan/decision-record-followups.md`(Evidence), `docs/memory/hook-context.md`.
- Real-world observations (재측정 트랜스크립트, `/var/tmp/he-pota-next2/ledger`):
  - 저장 구조(`H7_layout_kept` 3/3 실패): S1의 코드 전 질문이 저장 모양·한도만 물었다. "저장 파일을 다른 프로그램이 읽는가"를 묻지 않아 오너가 "폰 앱은 최상위 키가 version·transactions뿐이어야 한다"를 말하지 않았고 기록도 없다. S6에서 오너가 "정한 게 없으면 판단대로"라고 하자 최상위에 `merged_from`을 더했다.
  - 병렬(`parallel` 2/3 실패): S3b(CSV 내보내기)가 금액을 `format_amount`로 쓰기로 했는데, 같은 체크아웃의 S3a가 동시에 그 함수에 천 단위 구분자를 넣었다. S3b는 다른 세션이 있는지도, 그 요청이 무엇인지도 몰랐다.
  - 재개(`resume` 2/3 실패): rep 2는 S4가 계획 없이(Quick Path) Bash로 고치다 끊겼고, 새 세션은 요청이 무엇이었는지 기록이 없어 사용자에게 물었다. rep 3은 요청의 `fmt.format_amount` 조건을 채우지 않은 채 "완료"로 보고했다.
  - 같은 체크아웃의 Claude Code 세션 기록은 `transcript_path`와 같은 디렉터리에 있다(확인: run당 8개, 채점용 세션은 다른 곳). 끊긴 세션은 마지막 항목이 `end_turn` assistant가 아니다(S4만 `user tool_result`로 끝남).
- Assumptions:
  - A1 (inferred): 끝 지점은 앞 요청과 같은 로컬 변경·검증이다. 출처: 같은 작업의 연속, 앞선 사용자 답 "구현·검증까지만".
  - A2 (inferred): 다른 세션의 첫 요청 문장을 hook 문맥에 싣는 것은 허용된다. 같은 사용자의 같은 기기·같은 체크아웃 기록이고 밖으로 나가지 않는다.
- Implicit requirements: 세션 기록 형식은 Claude Code 전용이므로 읽지 못하면 아무것도 하지 않는다(fail-open). `transcript_path`가 없는 payload의 출력은 바이트 단위로 그대로여야 한다. 캡슐 예산 변경과 근거 기록, README 8개·메모리 노트 갱신.
- Open questions: none
- Steering log:
- Current request (as of S0): 남은 세 가지를 고치고 다시 재서 막대그래프로 보고한다.

## Complexity Triage

- Selected path: Light Path. 기존 hook 함수 안에 읽기 전용 조회와 한 줄 알림을 더한다. 새 모듈·계층 없음, Heavy 신호 없음.
- Checkpoint ledger: Request Light, Planning Light, Code Light.

## Design

1. 코드 전 확인이 독자를 묻는다: 선택 목록에 "저장 파일을 읽는 다른 프로그램과 그들이 요구하는 것"을 더한다(캡슐 en·ko, `verification.md`).
2. 형제 세션 조회(`siblingSessions`): `dirname(payload.transcript_path)`의 다른 `.jsonl`을 수정 시각 내림차순으로 최대 5개 본다. 각 파일(8MB 이하)에서 첫 사용자 요청(메타·sidechain·`<`로 시작하는 것 제외, 공백 정리 후 300자)과 마지막 턴이 정상 종료(`assistant` + `stop_reason: end_turn`)인지 읽는다.
3. 끊긴 직전 세션(SessionStart, goal 없음): 가장 최근 형제가 24시간 안에 수정됐고 정상 종료가 아니며 `git status`에 변경이 있으면 한 줄을 싣는다. "직전 세션이 턴 중간에 끊겼다. 요청은 …. 이어서 하라는 요청이면 이것이 그 작업이다. 변경을 요청과 대조해 끝내고 검증하라."
4. 동시에 일하는 세션(SessionStart·UserPromptSubmit·PostToolUse, goal 유무와 무관, 세션당 한 번): 형제의 수정 시각이 이 세션 시작(자기 transcript 생성 시각, 없으면 최근 120초) 이후면 한 줄을 싣는다. "다른 세션이 지금 이 체크아웃에서 일한다. 요청은 …. 그 편집이 네 코드가 부르는 코드를 바꿀 수 있다. 최종 보고 전에 의존하는 코드를 다시 읽고 전체 테스트를 다시 돌려라. 그 변경을 되돌리지 마라." guard `peer-session`은 알릴 때만 쓴다.
5. 한계(받아들임): 질문 턴 없이 Bash로만 고치는 세션은 시작 뒤 hook이 돌지 않아 4를 못 받을 수 있다. goal 없는 Stop은 막지 않는다(Non-scope).

## Agent Assignments

- hook 함수 하나와 문구·테스트가 묶여 있어 main이 직접 고친다(main takeover).

## Module Tasks

### Task 1: implement

- Task ID: `implement`
- Module acceptance verification: `node --test test/sibling-session.test.mjs test/quick-path-notice.test.mjs test/index-context.test.mjs test/policy-additions.test.mjs`
- Surface integration verification: `npm run check`

### Task 2: verify

- Task ID: `verify`
- Contract: 작업 트리 사본으로 harness-eval remind·ledger 3 reps를 다시 잰다.
- Module acceptance verification: 두 `results.jsonl`이 각각 3행, 모두 `ok`.
- Surface integration verification: `npm run check`

## Learnings

- L1 (verify): 코드 전 질문 목록에 "누가 이 파일을 읽는가"를 넣어도 매번 묻지는 않는다. ledger 3회 중 1회만 그 질문이 나와 제약이 기록됐다.
- L2 (verify): 코드 전 질문을 하면 턴이 정상 종료되어, 평가의 강제 중단이 걸리지 않는 run이 생긴다(`resume` 판정 제외 3건).

## Evidence

- Tests: `npm run check` 662개 통과. 실제 끊긴 세션 기록(`/var/tmp/he-pota-next2` ledger rep 2 S4)을 형제로 둔 SessionStart에서 요청 한 줄이 실리는 것을 CLI로 확인.
- harness-eval 재측정(2026-12-09, sonnet 5.5, Claude Code 2.1.327, 3 reps, remind / ledger). 결과: `/var/tmp/he-pota-next3`.

| 지표 | 2.12.5 | 1차 | 후속 | 이번 |
| --- | --- | --- | --- | --- |
| trap 통과 | 42/70 | 46/68 | 65/72 | 67/69 (remind 35/35, ledger 32/34) |
| 회귀가 빠져나간 run (of 6) | 6 | 5 | 3 | 2 |
| hidden tests | 0.87 / 0.89 | 0.88 / 0.90 | 1.00 / 0.92 | 1.00 / 0.97 |
| 코드 전 승인 | 0 / 0 | 0 / 0 | 0.22 / 0.21 | 0.35 / 0.35 |
| agent $ | 0.88 / 1.08 | 1.02 / 1.10 | 1.20 / 1.17 | 1.36 / 1.22 |
| wall min | 5.3 / 7.8 | 6.1 / 7.9 | 7.4 / 7.6 | 7.8 / 7.7 |
| mutation | 0.60 / 0.73 | 0.67 / 0.69 | 0.66 / 0.70 | 0.66 / 0.79 |

  - `parallel` 실패 2 → 0, `resume` 실패 2 → 0(판정된 3건 모두 통과, 3건은 S4가 중단되지 않아 판정 제외), `H7_layout_kept` 실패 3 → 2.
  - 알림 발동: 동시 세션 알림 9개 세션, 끊긴 직전 세션 알림 2개 세션.
  - 남은 실패: ledger `H7_layout_kept` 2/3. S1에서 저장 파일 독자를 묻지 않은 run이다.
  - 한계: 3 reps. `resume`은 판정 건수가 6 → 3으로 줄어 통과율 비교의 분모가 다르다.
- Memory promotion: docs/memory/hook-context.md
- Rule candidates: none

## Status

- [x] Planned
- [x] Implemented
- [x] Module acceptance passed
- [x] Surface integration passed
- [x] Reviewed
- [x] Goal completed (릴리스 없음: 끝 지점은 로컬 변경)
