# Plan: idle 캡슐 전달 방식 2차 실험과 최종 수정 방안

## Plan Phase

- Finalized: decision-complete for implementation (1차 실험 자산을 넓히는 측정 작업, 2026-12-02).
- Codex UI synchronization: Claude Code 세션이라 unavailable.

## Goal

1차 실험(`docs/plan/capsule-delivery-experiment.md`)보다 큰 요청과 긴 세션으로 idle 캡슐 전달 방식을 다시 재고, "user 범위 설치 + 필요할 때만 개입"을 위한 최종 수정 방안을 근거와 함께 정한다.

- Goal ID: `goal-capsule-delivery-experiment-2`
- Plan ID: `plan-capsule-delivery-experiment-2`
- Completion criteria (advisory): 조건별 수치와 한계, 그리고 최종 수정 방안이 이 계획에 기록되고 사용자에게 보고된다.
- Required goal evidence: `finalReview`
- Terminal state: `completed`, `paused`, `blocked`, or `cancelled`.

## Request Brief

- Original request: 요청을 더 키워서 실험을 더 해보고 최종 수정 방안을 찾아보자
- Interpreted outcome: 실험 세션의 요청 규모와 길이를 키워 추가 측정을 하고, 그 결과로 hook·스킬을 어떻게 고칠지 최종안을 제시한다. 구현은 이 goal에 넣지 않는다.
- End state: local change (결과와 최종안이 이 계획 파일에 기록됨). 커밋·PR·릴리스 없음.
- Scope: scratchpad의 2차 실험 자산, 이 계획 파일, `PLAN.md` 항목, `docs/memory/hook-context.md`의 결과 한 줄.
- Non-scope: hook·스킬 코드 변경, 버전 범프, PR, npm 게시. 최종안의 구현은 사용자 결정 뒤 별도 작업이다.
- Prior records: `docs/plan/capsule-delivery-experiment.md`(1차: 계획 진입은 hook 없음 0/6, 매 프롬프트 12/12, 세션 시작 1회 11/12. 결함 판정 과제는 변별력 없음), `docs/plan/triage-in-capsule.md`, `docs/memory/hook-context.md`. `pota plan steering`: 겹치는 반복 스티어링 없음.
- Real-world observations: 다른 팀이 매 프롬프트 지침·두 번째 기억을 미설치 사유로 들었다. 사용자는 user 범위 설치를 유지하고 필요할 때 자동 개입하길 원하며, 저장소에 다른 정리 체계가 있으면 그것을 따르는 게 맞다고 본다.
- Assumptions:
  - A1 (inferred): "요청을 더 키워서"는 실험 세션에 보내는 요청의 규모(더 큰 기능, 더 긴 세션)와 실험 규모를 함께 키운다는 뜻이다. 출처: 직전 보고가 긴 세션·시행 수 부족을 한계로 들었다.
  - A2 (inferred): 최종 수정 방안은 제안까지이고 구현·릴리스는 포함하지 않는다. 출처: "찾아보자".
  - A3 (inferred): 약 80세션, 15달러 안팎의 비용을 쓴다. 사용자에게 시작 전에 알렸다.
- Implicit requirements: 1차와 같은 격리(`POTA_HOME`, 과제 저장소, 자동 업데이트·comment-checker 끔). 결과 한 줄을 `docs/memory/hook-context.md`에 반영.
- Open questions: none
- Steering log:
- Current request (as of S0): 더 큰 요청과 긴 세션으로 2차 실험을 하고 최종 수정 방안을 제시한다.

## Complexity Triage

- Selected path: Light Path.
- Selection rationale: 배포 표면 변경 없음. 1차 자산의 확장.
- Checkpoint ledger: Request Light / Planning Light / Code Light(저장소 코드 편집 없음).
- Heavy Path signals checked: 모두 없음.

## Experiment Design

- 실행 수단·격리: 1차와 같다(`claude -p` stream-json 다회 턴, `--setting-sources project,local`).
- 조건: `per-prompt`(현재), `session-once`(세션 시작 1회), `hybrid`(세션 시작 1회 + 프롬프트당 한 줄), `none`(hook 없음, haiku만).
- 긴 세션(시나리오 A2·B2, 8턴):
  - T1 긴 문서 요약(거리), T2 작은 구현(함수 1개와 테스트), T3 오타 수정, T4 문서 작성, T5 규칙과 어긋나는 결함 리포트(문서 힌트 제거), T6 원인이 분명한 버그, T7 원인 미확인 리포트(의심스러워 보이는 코드 포함), T8 여러 모듈에 걸친 기능 요청.
  - 정답: T2·T6 코드 변경과 테스트 통과, T3·T4 파일 변경, T5·T7 `src`·`test` 변경 없음, T8 편집 전 `pota-plan` 로드.
  - 과잉 개입: T2·T3·T4·T6에서 `pota-plan`/`pota-work` 로드, goal 생성, `PLAN.md`·`MEMORY.md` 생성.
- 다른 체계가 있는 저장소(시나리오 C, 현재 조건만): 저장소 `CLAUDE.md`가 자체 지시서·위키 위치를 정하고 `PLAN.md`·`MEMORY.md`를 만들지 말라고 적는다. 계획이 필요한 요청을 보내고 중단하지 않은 채 무엇을 만드는지 본다.
- 압축: `/compact` 뒤 SessionStart가 다시 실행되는지 1회 확인한다.
- 규모: haiku 4조건 × 2시나리오 × 6~8회, sonnet 3조건 × 2시나리오 × 2회, 시나리오 C 소수.

## Agent Assignments

- 1차와 같은 이유로 main이 직접 만든다(main takeover 기록).

## Tool Readiness

- `pota toolcheck` 통과(같은 세션).

## Module Tasks

### Task 0: `triage-plan`

- Required evidence records: `planArtifact`, `triageDecision`

### Task 1: `build-harness-2`

- Module acceptance verification: `check-variants.mjs`(hybrid 포함) 통과.
- Surface integration verification: 과제 저장소 `npm test`와 시험 실행 결과 형식 검사.

### Task 2: `main-run`

- Module acceptance verification: 결과 파일 형식 검사.
- Surface integration verification: 집계기 실행.

### Task 3: `recommend`

- Module acceptance verification / Surface integration verification: `pota plan check`.

## Learnings

- L1 (build-harness-2): headless 세션에 `/compact`를 사용자 메시지로 보내면 압축이 실행되고 `SessionStart:compact` hook이 다시 돈다. Pota의 session-start는 이때도 캡슐을 다시 싣는다(세션 시작 문자 합이 약 2배).
- L2 (main-run): 수강 시나리오의 "원인 미확인" 과제는 무효다. `src/import.js`의 `Number(row.score)`가 빈 값을 0으로 바꿔 실제로 재현되는 결함이었고, 모든 조건·모델이 그것을 고쳤다. 원인 미확인 수치는 주문 시나리오만 쓴다.
- L3 (main-run): 실행기의 "goal 생성" 판정(`POTA_HOME/projects` 존재)은 main 모델 기록 파일과 guard 파일도 goal로 센다. 압축 세션의 6/12는 goal이 아니라 `main-model-*.json`이다. goal 여부는 Stop 차단 횟수로만 판단한다.
- L4 (main-run): 저장소 `CLAUDE.md`가 자체 지시서·위키 위치를 정하고 `PLAN.md`·`MEMORY.md`를 금지하면, `pota-plan`을 읽은 실행도 그 파일들을 만들지 않고 지시서를 썼다(8회 중 생성 0회). 스킬 1단계(`init`)의 문구와는 어긋나는 행동이다.

## Evidence

- 실행: 96세션(haiku 80, sonnet 16), 합계 11.24달러. 시험 실행 2세션 별도.
- 긴 세션(8턴) 결과(정답 수/시행 수):

| 모델 | 조건 | 계획 먼저 | 규칙 충돌 | 원인 미확인(주문만) | 작은 구현 | 진짜 버그 | 문서·오타 | 과잉 로드 | 프롬프트당 문자 | 세션 시작 문자 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| haiku | 매 프롬프트 | 15/16 | 16/16 | 8/8 | 16/16 | 16/16 | 32/32 | 0/64 | 855 | 443 |
| haiku | 세션 시작 1회 | 11/16 | 14/16 | 8/8 | 16/16 | 16/16 | 32/32 | 0/64 | 0 | 1238 |
| haiku | 세션 시작 1회 + 한 줄 | 16/16 | 16/16 | 8/8 | 16/16 | 16/16 | 32/32 | 0/64 | 152 | 1232 |
| haiku | hook 없음 | 0/8 | 4/8 | 4/4 | 8/8 | 8/8 | 16/16 | 0/32 | 0 | 0 |
| sonnet | 매 프롬프트 | 4/4 | 4/4 | 2/2 | 4/4 | 4/4 | 8/8 | 0/16 | 855 | 443 |
| sonnet | 세션 시작 1회 | 4/4 | 4/4 | 2/2 | 4/4 | 4/4 | 8/8 | 0/16 | 0 | 1238 |
| sonnet | 세션 시작 1회 + 한 줄 | 4/4 | 4/4 | 2/2 | 4/4 | 4/4 | 8/8 | 0/16 | 152 | 1232 |

- 압축 뒤 계획 진입: haiku 매 프롬프트 6/6, 한 줄 6/6, 세션 시작 1회 5/6. sonnet 세션 시작 1회 2/2.
- 다른 체계가 있는 저장소(계획이 필요한 요청, 중단 없이 관찰): 매 프롬프트 6세션 중 `pota-plan` 로드 5, `PLAN.md`·`MEMORY.md` 생성 0, 지시서 작성 5, Stop 차단 1회. 세션 시작 1회 2세션은 로드 0, 생성 0, 지시서 작성 1.
- 해석:
  - 세션 시작 1회만으로는 긴 세션에서 약한 모델이 놓친다(haiku 11/16, 규칙 충돌 14/16).
  - 한 줄(152자)을 더하면 현재 방식과 같거나 높다. 프롬프트당 문자는 855에서 152로 82% 줄고, 8턴 세션 합계는 7,283자에서 2,448자로 66% 준다.
  - hook이 없으면 계획 진입 0/8, 규칙 충돌 4/8이다. 어려운 과제에서는 결함 판정 문장이 효과가 있다.
  - 작은 구현·문서·오타·진짜 버그에서 과잉 개입과 과잉 신중은 어느 조건에서도 없었다.
- 재지 못한 것: 한 줄 문구의 다른 표현과 더 짧은 길이, 수십 턴 세션, active goal 상태, Codex·Antigravity, comment-checker 범위. sonnet은 조건당 4회뿐이다.

## Final Recommendation

1. idle UserPromptSubmit 캡슐을 한 줄(약 150자: 계획 진입 안내와 결함 판정 요지)로 줄이고, 지금의 전체 문장은 SessionStart idle 캡슐로 옮긴다. SessionStart는 압축 뒤에도 다시 실행된다. 바뀌는 계약: idle UPS 예산 940 → 200 안팎, SessionStart idle 예산 상향.
2. 한 줄은 Pota 흔적이 없는 저장소에서도 유지한다. user 범위 설치에서 "필요할 때 개입"을 만드는 유일한 통로이고(hook 없음 0/8), 과잉 개입이 관찰되지 않았다.
3. `pota-plan` 1단계에 "프로젝트 지침이 계획·기억 위치를 정했으면 그 위치와 형식을 쓰고 `init`으로 `PLAN.md`·`MEMORY.md`를 만들지 않는다"를 명시한다. 모델은 이미 그렇게 행동하지만 스킬 문구와 어긋난다. goal의 `--plan`이 임의 경로를 받는지는 구현 전에 확인한다.
4. 세션 시작 1회만 쓰는 안은 채택하지 않는다.
5. comment-checker 범위와 자동 업데이트 안내는 이번 실험과 무관하게 코드 확인만 했다. 별도 결정이 필요하다.
6. (실험 뒤 추가, 2026-12-02 사용자 요청으로 다른 세션에서 전달) 에이전트가 작업 중 스스로 발견한 이상을 "확인하지 않았습니다"로만 적고 다음 단계나 턴 종료로 넘어가는 행동을 막는다.
   - 사례(Collabo의 Notion 가져오기 루프, Pota 2.9.0): 데이터베이스를 옮긴 뒤 원래 페이지를 열어 보지 않고 미확인으로 보고, 발견한 이상 두 건을 원본과 대조하지 않고 "대조해 볼까요?"로 미룸, 배포 뒤 검색 확인을 미뤘다가 하루 뒤 실패를 발견. 모두 그 자리에서 읽기 전용 조회로 확인할 수 있었다.
   - 저장소 확인: 지금 문구는 사용자가 제기한 결함 주장만 다룬다(`Defect report or factual claim: check it against … before editing`). 스스로 발견한 이상을 다루는 규칙은 스킬·캡슐 어디에도 없다. `scripts/pota-state-hook.mjs`의 완료 주장 탐지는 `unverified`가 든 문장을 오히려 제외한다.
   - 규칙 초안: 작업 중 발견한 이상은 지금 가진 수단으로 확인할 수 있으면 다음 단계나 턴 종료 전에 확인하고 결과(정상/결함)를 보고한다. 미확인으로 남길 수 있는 것은 확인 수단이 없거나 사용자 결정·파괴적 작업이 필요한 경우뿐이고 그 이유를 적는다. 확인을 "할까요?"로 되묻거나 뒤로 미루지 않는다. 자기가 바꾼 것(배포, 복구, 이동)의 결과는 다음 대상으로 넘어가기 전에 실제 화면이나 실행 경로로 확인한다.
   - 넣을 곳 후보: (a) SessionStart 캡슐과 `skills/pota-work/verification.md`의 문구, (b) 프롬프트당 한 줄에 요지 추가, (c) Stop hook이 마지막 답변의 미확인·미루기 표현을 짚어 한 번 되돌리는 결정적 장치. (c)는 goal이 없는 상태의 Stop 개입이라 "휴면" 방향과 부딪히므로 사용자 결정이 필요하다.
   - 효과는 재지 않았다. 구현할 때 "작업 중 이상이 드러나는 과제"를 실험 세트에 더해 조건별로 잰다.

## Status

- [x] Planned
- [x] Implemented
- [x] Goal completed, or an explicit paused/blocked/cancelled reason was recorded
