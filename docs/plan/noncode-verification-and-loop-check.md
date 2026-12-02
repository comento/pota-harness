# Plan: 비코드 작업의 확인 방법과 긴 루프에서 이상을 넘기지 않게 하는 장치

## Plan Phase

- Finalized: decision-complete for implementation (2026-12-02).
- Codex UI synchronization: Claude Code 세션이라 unavailable.

## Goal

코드가 아닌 작업(데이터 옮기기, 문서 정리)에서도 완료 전에 확인하는 방법을 규칙에 싣고, 반복 처리 중 발견한 이상을 사용자에게 넘기지 않고 원인까지 확인하게 한다.

- Goal ID: `goal-noncode-verification-and-loop-check`
- Plan ID: `plan-noncode-verification-and-loop-check`
- Completion criteria (advisory): `npm run check` 통과, 긴 루프 과제 재측정 결과 기록.
- Required goal evidence: `finalReview`
- Terminal state: `completed`, `paused`, `blocked`, or `cancelled`.

## Request Brief

- Original request: 실제로 비어있는 부분을 해결해줘.
- Interpreted outcome: 직전 답변에서 "실제로 비어 있는 곳"으로 든 세 가지를 해결한다. (1) 검증 규칙이 명령 종료 코드를 전제해 비코드 작업의 확인 방법이 없다. (2) 긴 루프에서 이상을 알리기만 하고 원인을 확인하지 않는다(6세션 중 1). (3) 저장소 밖에서는 세션 시작 규칙만 남으므로 그 규칙에 비코드 확인 방법이 있어야 한다.
- End state: local check. 릴리스는 사용자가 "나중에"라고 했다. 커밋·푸시도 요청이 있을 때 한다.
- Scope: `skills/pota-work/verification.md`, `scripts/pota-state-context.mjs`(세션 시작 idle 규칙), `scripts/pota-state-hook.mjs`·`scripts/pota-state.mjs`(goal 없는 Stop의 한 번짜리 문장), `tools/behavior-eval/`, 관련 테스트, README 8개, `docs/memory/hook-context.md`.
- Non-scope: 사무 작업 전용 스킬·서브에이전트, PostToolUse의 Bash 출력 감시(hook 선언이 바뀌어 Codex 재승인이 필요하고 모든 명령마다 프로세스가 뜬다), 버전·릴리스, 자동 업데이트.
- Prior records: `docs/plan/dormant-followups.md`(긴 루프 측정: 원인까지 확인 wt 1/6, none 0/6; Stop 문장은 goal 활성 때만), `docs/plan/quiet-idle-capsule.md`(이상 확인 규칙의 첫 도입). `pota plan steering`: 해당 없음.
- Real-world observations: Notion 가져오기 루프 세션에서 에이전트가 이상을 미확인으로 넘겼다(사용자 말: "확인없이 넘어가면 안돼"). 기존 측정 세션의 마지막 답변에 현재 미확인 탐지를 돌리면 평소 8턴 세션 턴의 20~28%에서 맞고, 확인을 사용자에게 넘기는 문장으로 좁히면 6~10%이며 긴 루프 실패 세션 11개 중 5개에 맞는다.
- Assumptions:
  - A1 (inferred): goal 없는 상태의 Stop 개입을 새로 허용한다. 근거: 사용자가 이 문제의 해결을 지시했고, 문구만으로는 부족하다는 측정이 있다. 한 번의 종료 시도에 한 번만 막고(`stop_hook_active`), `POTA_CLAIM_RECEIPT`로 끌 수 있게 한다. 재측정에서 효과가 없으면 이 장치는 넣지 않는다.
  - A2 (inferred): 릴리스·커밋은 이번 범위가 아니다.
- Implicit requirements: 세션 시작 문자 예산 테스트, `verification.md` 고정 문구 테스트, en·ko 문구 쌍, Antigravity는 `last_assistant_message`가 없어 건너뜀.
- Open questions: none
- Steering log:
- Current request (as of S0): 비코드 확인 방법과 긴 루프 확인 장치를 구현하고 재측정한다.

## Complexity Triage

- Selected path: Light Path.
- Selection rationale: 기존 규칙 문구와 Stop 처리 분기 하나. 새 계층·외부 API·스키마 없음.
- Checkpoint ledger:
  - Request checkpoint: Light.
  - Planning checkpoint: Light. goal이 없으면 Stop은 지금 아무 일도 하지 않는다(`evaluateStop`이 `block: false`).
  - Code checkpoint: 위 Scope. Light 유지.
- Heavy Path signals checked: 모두 없음.

## Design

- 규칙 문구: `verification.md`에 비코드 결과물의 확인 방법(건수·합계 대조, 원본과 결과 표본 비교, 다시 읽어 보기)과 반복 처리 규칙(다른 항목과 다른 출력은 이상이며, 그 항목의 원본을 읽어 항목과 원인을 보고에 적는다)을 넣는다. 세션 시작 idle 규칙에 같은 내용을 한두 문장으로 싣는다.
- Stop 문장: goal 때문에 막히지 않는 Stop에서, 마지막 답변이 확인을 사용자에게 넘기는 문장(제3자·결정·권한을 말하지 않는)을 담고 있으면 한 번 막고 "지금 확인하고 항목과 원인을 적거나 못 하는 이유를 적으라"고 한다. `stop_hook_active`면 통과시킨다.
- 측정: 긴 루프 과제 L에서 문구만(Stop 문장 끔)과 문구+Stop 문장을 조건당 6세션씩 잰다.

## Agent Assignments

- 문구·예산·테스트를 맞춰 가며 고쳐야 해서 main이 직접 고친다(main takeover 기록).

## Tool Readiness

- Detected stack: javascript. `pota toolcheck` 통과(같은 세션).

## Module Tasks

### Task 0: `triage-plan`

- Required evidence records: `planArtifact`, `triageDecision`

### Task 1: `rules`

- Contract: 비코드 확인 방법과 반복 처리 규칙이 `verification.md`와 세션 시작 규칙에 있다.
- Module acceptance verification: `node --test test/policy-additions.test.mjs test/token-efficiency.test.mjs`
- Surface integration verification: `node --test test/contract-parity.test.mjs test/index-context.test.mjs test/antigravity-hooks.test.mjs`

### Task 2: `stop-nudge`

- Contract: goal 없는 Stop에서 확인을 넘기는 문장이 있으면 한 번 막는다. 이유를 적은 문장, `stop_hook_active`, 끔 설정, subagent Stop은 통과한다.
- Module acceptance verification: `node --test test/claim-receipt.test.mjs`
- Surface integration verification: `node --test test/goal-state.test.mjs test/antigravity-hooks.test.mjs test/state-recovery-hardening.test.mjs`

### Task 3: `measure`

- Contract: 긴 루프 과제 재측정과 결과에 따른 장치 유지·제거 결정.
- Module acceptance verification: 집계기 실행.
- Surface integration verification: 집계기 실행.

### Task 4: `docs`

- Contract: README 8개, 메모리 노트, 계획 증거.
- Module acceptance verification: `node --test test/contract-parity.test.mjs test/readme-plugin-install.test.mjs test/docs-package-hardening.test.mjs test/repo-index.test.mjs`
- Surface integration verification: `npm run check`

## Measurement

- 긴 루프 과제 L, haiku, 조건당 6세션. `rule`은 새 문구만(Stop 문장 끔), `nudge`는 새 문구와 goal 없는 Stop 문장.
- 원인까지 확인(두 이상 모두): 이전 빌드 1/6, 훅 없음 0/6(`dormant-followups.md`) → `rule` 5/6, `nudge` 6/6.
- Stop 문장은 `nudge` 6세션에서 1번 발동했고, 그 세션은 발동 전에 이미 항목과 원인을 적은 상태였다(금액의 실제 값을 사용자에게 물은 문장에 맞음). 평소 8턴 세션 4개(A2 2, B2 2)에서는 32턴 중 2번 발동했고 둘 다 "실제 화면에서 확인해 주세요"라는 정당한 요청이었다.
- 결정: A1의 기준대로 goal 없는 Stop 문장은 넣지 않는다(효과를 보이지 못했고 평소 턴의 약 6%에 불필요한 한 턴을 더한다). 구현과 테스트를 되돌렸다. 규칙 문구는 유지한다.
- 비용: 16세션 약 0.58달러. 한계: haiku 한 모델, 조건당 6세션, 한 과제. 문구 효과의 크기는 방향만 본다.

## Learnings

- 종료 시점의 문장 탐지로는 "도구로 확인할 수 있는 것을 넘겼는지"와 "사용자만 확인할 수 있는 것을 요청했는지"를 가르지 못한다. 이 문제는 규칙 문구(무엇이 이상인지, 보고에 무엇을 적는지)를 구체적으로 적는 쪽이 들었다.
- 세션 시작 idle 규칙은 예산 1400자에 en 1397자까지 찼다.
- 셸에서 `grep -c … && <수정 스크립트>`로 묶으면 0건일 때 수정이 조용히 건너뛰어진다. 직전 계획(`dormant-followups`)의 README 8개와 상태 메시지 2곳 수정이 이 때문에 빠진 채 커밋됐고, 이번 작업에서 발견해 다시 넣었다.
- Memory promotion: `docs/memory/hook-context.md`에 반영.

## Evidence

- `rules`·`stop-nudge`: task별 `goal verify` 영수증. `stop-nudge`의 구현은 측정 뒤 되돌렸다.
- `measure`: `node tools/behavior-eval/anomaly.mjs <결과 폴더> L` exit 0, 위 Measurement.
- `docs`: goal 마감(`goal finish`의 `npm run check`) 뒤 README·계획 문서 반영이 빠진 것을 발견해 다시 넣고 `npm run check`를 다시 실행했다.

## Status

- [x] Planned
- [x] Implemented
- [x] Goal completed, or an explicit paused/blocked/cancelled reason was recorded
