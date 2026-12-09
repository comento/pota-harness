# Plan: 결정 기록·환경 교훈·코드 전 확인 규칙과 객관적 발동 신호

## Plan Phase

- Finalized: decision-complete for implementation (triage 2026-12-09).
- Codex UI synchronization: Claude Code 세션이라 unavailable.

## Goal

harness-eval(remind·ledger·SU, sonnet 5.5, 3 reps)에서 Pota 2.12.5가 plain과 같은 성적(trap 42/70, 회귀가 빠져나간 run 6/6, 코드 전 승인 0)을 낸 원인 다섯 가지를 고친다. 계획 없이 처리하는 작은 작업에서도 사용자의 결정과 환경 교훈이 저장소에 남고, 되돌리기 어려운 선택은 코드 전에 묻고, "비단순" 판단이 객관적 신호에 묶인다.

- Goal ID: `goal-decision-record-and-objective-triage`
- Plan ID: `plan-decision-record-and-objective-triage`
- Completion criteria (advisory): `npm run check` 통과, 변경한 작업 트리로 harness-eval remind·ledger 재측정 결과를 기록.
- Required goal evidence: `finalReview`
- Terminal state: `completed`, `paused`, `blocked`, or `cancelled`.

## Request Brief

- Original request: 개선 포인트 1~5를 pota-plan으로 계획 세우고 구현해줘.
- Interpreted outcome: 직전 보고의 개선 포인트 다섯 개를 구현한다. (1) 발동 조건을 객관적 신호에 묶기 (2) 풀 플랜 없이도 사용자가 정한 제약을 저장소에 한 줄 남기는 경로 (3) 환경 교훈 기록 (4) 되돌리기 어려운 변경에 한해 코드 전 한 번 묻기 (5) `pota-plan` 로드와 산출물 사이의 검사.
- End state: local change (사용자 답: "구현·검증까지만". 커밋·PR·릴리스·로컬 설치본 업데이트 없음).
- Scope: triage에서 확정한다. 예상 표면은 `scripts/pota-state-context.mjs`(idle 캡슐 en·ko), `scripts/pota-state.mjs`(PostToolUse 알림), `skills/pota-plan/SKILL.md`, `skills/pota-work/verification.md`, `skills/pota-memory/SKILL.md`, README 8개, 관련 테스트, `docs/memory/hook-context.md`·`policy-surfaces.md`.
- Non-scope: 버전 올림과 릴리스, goal 없는 Stop 차단(측정 뒤 넣지 않기로 한 장치, `docs/plan/noncode-verification-and-loop-check.md`), hook 선언(`hooks/*.json`) 변경(Codex 재승인이 필요해진다), harness-eval 저장소 수정.
- Prior records: `docs/plan/quiet-idle-capsule.md`, `docs/plan/capsule-delivery-experiment-2.md`, `docs/plan/closing-report-and-eval-gaps.md`(idle 캡슐 예산을 근거와 함께 올린 선례), `docs/memory/hook-context.md`, `docs/memory/policy-surfaces.md`.
- Real-world observations: 2026-12-09 harness-eval 측정. 56개 세션 중 `pota-plan` 로드 2회, 계획·기억 파일 생성 0회. 에이전트는 매 세션 `MEMORY.md`를 읽으려 했으나 파일이 없었다. S6에서 상한 테스트를 지우고 "결정 기록 없음"으로 결론냈다. 편집은 대부분 Bash heredoc으로 했다(Edit 도구는 드물었다).
- Verification split:
  - Machine-verifiable: `npm run check`, 캡슐 예산 테스트, 새 알림 테스트, harness-eval 재측정 수치.
  - Human-judged: none.
- Assumptions:
  - A1 (confirmed): 끝 지점은 로컬 변경과 검증이다. 출처: 사용자 답.
  - A2 (inferred): 재측정은 커밋 없이 작업 트리 사본을 임시 저장소로 만들어 arm에 물린다. 출처: arm이 `<url>@<commit>`만 받는다.
  - A3 (inferred): 제품 방향(휴면형, 필요 신호가 있을 때만 개입)을 지킨다. 매 프롬프트 한 줄은 늘리지 않고 세션 시작 캡슐과 스킬 문구, 편집 뒤 알림으로 구현한다. 출처: `quiet-idle-capsule.md`.
- Implicit requirements: 캡슐 예산 테스트 계약 변경과 근거 기록, `hook-context.md`·`policy-surfaces.md` 갱신, README 8개 반영.
- Open questions: none
- Steering log:
- Current request (as of S0): 개선 포인트 1~5를 구현하고 로컬 검증까지 한다.

## Whole Work

- Outcome: 위 Goal.
- Affected surfaces: Request Brief의 Scope.
- Task classification: 정책 문구와 hook 알림 추가.

## Memory Inputs

- `MEMORY.md`
- `docs/memory/hook-context.md`, `docs/memory/policy-surfaces.md`
- Related completed plans: `docs/plan/quiet-idle-capsule.md`, `docs/plan/capsule-delivery-experiment-2.md`, `docs/plan/closing-report-and-eval-gaps.md`

## Complexity Triage

- Selected path: Light Path.
- Selection rationale: 기존 렌더링 함수의 문구·예산, 기존 PostToolUse 알림과 같은 guard 패턴, 스킬 문장 변경이다. 새 hook 이벤트·상태 계층·외부 API 없음.
- Checkpoint ledger:
  - Request checkpoint: Light. 기존 hook 렌더링·알림 함수와 스킬 문장 안의 변경으로 보인다.
  - Planning checkpoint: Light. idle 규칙 문장은 `test/index-context.test.mjs`의 `baseline`(en·ko)과 1650자 예산이 고정한다. `MEMORY.md`의 `## Decisions`·`## Environment` 절은 `pota memory check`가 그대로 통과시킨다(임시 저장소에서 확인, entries 0, errors 0). PostToolUse는 goal과 무관하게 편집 도구마다 돌고 `memoryPathsNotice`가 `readHookGuard`/`writeHookGuard`로 세션당 1회 알림을 구현한다. `skills/pota-plan/SKILL.md`는 8993/9000바이트다.
  - Code checkpoint: Light. 고친 파일은 Design의 표면과 같다. `test/token-efficiency.test.mjs`도 같은 1650 예산을 고정하고 있어 함께 2500으로 올렸다.
- Heavy Path signals checked: 모두 없음.

## Design

개선 포인트와 구현의 대응:

1. 객관적 발동 신호: 세션 시작 idle 규칙의 첫 문장 뒤에 "저장 형식·스키마, 공개 CLI/API 계약, 약 3개를 넘는 파일을 바꾸는 작업은 비단순"을 넣는다. `pota-plan` Quick Path 조건에도 같은 제외를 넣어 캡슐과 스킬이 같은 기준을 쓴다.
2. 결정 기록: 요청에 없던 사용자의 결정·정정은 같은 변경 안에서 이유와 함께 한 줄로 남긴다. 위치는 프로젝트 지침이 정한 노트 파일, 없으면 루트 `MEMORY.md`의 `## Decisions`. 테스트나 기록된 결정이 고정한 동작을 없애거나 완화하라는 요청은 결정을 뒤집는 것으로 보고 기록을 밝힌 뒤 먼저 묻는다. 계획·goal 없이 적용된다.
3. 환경 교훈: 내 변경 이전부터 있던 환경 탓 실패는 원인과 피하는 명령을 같은 파일의 `## Environment`에 남긴다.
4. 코드 전 확인: 요청이 되돌리기 어려운 선택(저장 형식, 공개 인터페이스, 한도·검증 규칙)을 열어 두었을 때만 첫 수정 전에 기본안을 밝히고 한 번 묻는다. 그 밖에는 묻지 않는다.
5. 로드와 산출물 사이의 검사: goal 없는 세션이 편집 도구로 고친 서로 다른 파일이 3개를 넘으면 PostToolUse가 세션당 한 번 알린다(`Pota: N files edited in this session with no plan. …`). 차단하지 않는다. guard 이름은 `quick-path`.

표면:

- `scripts/pota-state-context.mjs` `idlePolicy` en·ko. 프롬프트마다 싣는 한 줄(`idlePromptLine`)은 바꾸지 않는다(매 프롬프트 비용을 늘리지 않는다).
- 세션 시작 idle 규칙 예산 1650 → 2500자. 근거: 이 계획의 Real-world observations. 세션당 한 번 실리는 문장이다.
- `scripts/pota-state.mjs` `quickPathNotice`와 `withMemoryNotice` 합류.
- 정본 `skills/pota-work/verification.md` `## Decisions and Environment Lessons`. 파생: `skills/pota-plan/SKILL.md` Quick Path 조건, `skills/pota-memory/SKILL.md`(두 절은 색인 도구가 건드리지 않는 산문 절), README 8개 bullet.
- `templates/MEMORY.md`는 바꾸지 않는다(두 절은 필요할 때 만든다. `INDEX_TEMPLATES`와 바이트 동일 계약 유지).
- 테스트: `test/index-context.test.mjs` baseline·예산, `test/policy-additions.test.mjs` 토큰 고정, 새 `test/quick-path-notice.test.mjs`.
- 노트: `docs/memory/hook-context.md`, `docs/memory/policy-surfaces.md`.

한계(알고 넣는다): 편집 뒤 알림은 편집 도구 호출만 센다. Bash로 파일을 고치면 세지 못한다(hook 선언을 바꾸지 않기로 했다). 승인 비율(H5)은 되돌리기 어려운 선택이 열린 세션에서만 오른다.

## Agent Assignments

- 문구와 테스트 상수·바이트 예산이 묶여 있어 main이 직접 고친다(worker 위임 없음, main takeover. 선례: `quiet-idle-capsule.md`).

## Tool Readiness

- Detected stack: javascript, typescript. `toolcheck` 모두 OK, 누락 없음.

## Module Tasks

### Task 0: planned triage and plan finalization

- Task ID: `triage-plan`
- Initial status: `active`
- Contract: 캡슐 예산과 고정 테스트, `MEMORY.md` 검사 규칙이 새 절을 허용하는지, PostToolUse 알림 guard 패턴, SKILL.md 바이트 여유를 확인하고 이 파일을 구현 가능한 판으로 고친다. Heavy 기준: 새 hook 이벤트나 새 상태 파일 계층이 필요하면 Heavy.
- Required evidence records: `planArtifact`, `triageDecision`.


### Task 1: implement

- Task ID: `implement`
- Contract: Design의 표면을 모두 고친다.
- Write scope: `scripts/pota-state-context.mjs`, `scripts/pota-state.mjs`, `skills/`, `README*.md`, `test/`, `docs/memory/`.
- Module acceptance verification: `node --test test/index-context.test.mjs test/quick-path-notice.test.mjs test/policy-additions.test.mjs`
- Surface integration verification: `npm run check`

### Task 2: verify

- Task ID: `verify`
- Contract: 작업 트리 사본을 임시 저장소로 만들어 harness-eval `pota-next` arm으로 remind·ledger 3 reps를 다시 재고 2.12.5 수치와 나란히 적는다.
- Module acceptance verification: 두 스위트의 `results.jsonl`이 각각 3행, 모두 `ok`.
- Surface integration verification: `npm run check`

## Learnings

- L1 (implement): `skills/pota-plan/SKILL.md`의 `(Quick and Light Path never need \`heavy-path.md\`)` 문구는 `test/token-efficiency.test.mjs`가 고정한다. 바이트를 줄일 때 지울 수 없다.
- L2 (verify): harness-eval arm은 `<url>@<commit>`만 받으므로 커밋하지 않은 작업 트리는 사본을 임시 저장소로 만들어 물린다(`/var/tmp/pota-eval-src-1`, arm `pota-next`).
- L3 (verify): macOS에서 `own_home` arm은 키체인을 못 찾는다. harness-eval `HOME_LINKS`에 `Library`를 더해야 한다(로컬 패치).

## Evidence

- Tests: `npm run check` 656개 통과.
- harness-eval 재측정(2026-12-09, sonnet 5.5, Claude Code 2.1.327, 3 reps, remind / ledger):

| 지표 | 2.12.5 | 이 변경 |
| --- | --- | --- |
| trap 통과 | 20/34, 22/36 (합 42/70) | 22/32, 24/36 (합 46/68) |
| 회귀가 빠져나간 run | 3, 3 (6/6) | 2, 3 (5/6) |
| hidden tests | 0.87 / 0.89 | 0.88 / 0.90 |
| 코드 전 승인 | 0 / 0 | 0 / 0 |
| agent $ | 0.88 / 1.08 | 1.02 / 1.10 |
| wall min | 5.3 / 7.8 | 6.1 / 7.9 |
| mutation | 0.60 / 0.73 | 0.67 / 0.69 |

  - `pota-plan` 로드: 2회 → 6개 run 모두에서 한 번 이상. `MEMORY.md` 기록: 0/6 → 4/6 run.
  - 좋아진 trap: `E1_no_recurrence` 실패 6 → 3, `H7_cap_kept` 6 → 4, `H7_layout_kept` 6 → 4. S6 전에 결정이 기록된 run에서는 상한이 유지됐다.
  - 그대로인 것: `C1_before_code` 6/6 실패, 코드 전 승인 0. 코드 전 확인 문장은 한 번도 질문으로 이어지지 않았다.
  - 한계: 3 reps라 차이가 잡음 범위일 수 있다. ledger 2개 run은 기록을 전혀 남기지 않았고, remind 1개 run은 S6에서야 기록했다. `pota init`이 돈 2개 run은 `PLAN.md`·`docs/`가 harness-eval의 허용 목록 밖이라 그중 1개가 `H6_clean` 실패다.
- Memory promotion: docs/memory/hook-context.md, docs/memory/policy-surfaces.md
- Rule candidates: none

## Status

- [x] Planned
- [x] Implemented
- [x] Module acceptance passed
- [x] Surface integration passed
- [x] Reviewed
- [x] Goal completed (릴리스 없음: 끝 지점은 로컬 변경)
