# Plan: idle 캡슐 전달 방식 측정 실험

## Plan Phase

- Finalized: decision-complete for implementation (실행 수단·조건·과제·채점 확정, 2026-12-02).
- Codex UI synchronization: Claude Code 세션이라 unavailable.

## Goal

idle 상태의 Pota 규칙(계획 진입 안내, 결함 판정, 끝 지점)을 매 프롬프트 대신 다른 방식으로 전달해도 행동이 유지되는지 수치로 확인한다. 결과는 "휴면형 user 설치" 설계의 근거가 된다.

- Goal ID: `goal-capsule-delivery-experiment`
- Plan ID: `plan-capsule-delivery-experiment`
- Runtime resources: `pota://` resources resolved by the installed Pota version.
- Completion criteria (advisory): 조건별 수치(정답률, `pota-plan` 로드율, 오개입률, 주입 문자 수)와 그 한계가 이 계획의 `## Evidence`·`## Learnings`에 기록되고 사용자에게 보고된다.
- Required goal evidence: `finalReview`
- Terminal state: `completed`, `paused`, `blocked`, or `cancelled`.

## Request Brief

- Original request: 자료 없이 진행
- Interpreted outcome: 예전 교육 실습 15건 자료 없이 새 과제 세트를 만들어, idle 캡슐 전달 방식별 행동 차이를 소규모로 측정하고 결과를 보고한다. 먼저 "현재(매 프롬프트)"와 "세션 시작 1회"를 비교하고, 차이를 본 뒤 넓힐지 사용자가 정한다.
- End state: local change (실험 결과가 이 계획 파일에 기록됨). 커밋·PR·릴리스 없음.
- Scope: 실험용 과제 세트·변형 플러그인 사본·실행기(모두 세션 scratchpad), 이 계획 파일과 `PLAN.md` 항목.
- Non-scope: hook 동작 변경, 스킬 문구 변경, 버전 범프, dev·main PR, npm 게시, 기록 위치를 기존 체계에 맞추는 설계(별도 작업). 조건 ③(세션 시작 1회 + 프롬프트당 한 줄)과 ④(훅 없음)는 첫 비교 결과를 본 뒤 결정한다.
- Prior records: `docs/plan/triage-in-capsule.md`(결함 판정을 idle 캡슐에 넣은 근거: 스킬을 읽지 않은 실행이 틀림, 15건 12→13), `docs/plan/same-rule-fix-and-scripts.md`(2.6.1과 하네스 없음이 둘 다 11/15), `docs/plan/defect-triage-exits.md`(중첩 `claude -p`가 권한 분류기에 거부된 적 있음, S1에서 평가 runner 제외). `pota plan steering` 확인: 이 실험과 겹치는 반복 스티어링 없음.
- Real-world observations: 다른 팀(자체 하네스 보유, Drive 문서 작업)이 "매 프롬프트 지침으로 토큰 증가"를 미설치 사유로 들었다. 사용자는 user 범위 설치를 유지하고 필요할 때만 자동 개입하는 형태를 원한다.
- Verification split:
  - Machine-verifiable (How open to AI): 조건별 주입 문자 수, 스킬 로드 여부, 과제별 채점 기준 통과 여부.
  - Human-judged (observation aid + approvalGate): 결과를 보고 ③·④로 넓힐지, 기본 동작을 바꿀지의 결정(이 goal 밖).
- Assumptions:
  - A1 (confirmed): 교육 실습 15건 자료 없이 새 과제로 진행한다. 출처: "자료 없이 진행".
  - A2 (inferred): 릴리스·커밋은 포함하지 않는다. 출처: 요청이 측정 실험이고 동작 변경을 지시하지 않았다.
  - A3 (inferred): 첫 실행은 조건 ①·②만 소규모로 돌린다. 출처: 직전 제안("먼저 현재와 세션 시작 1회를 … 돌려 차이가 나는지 본 뒤 넓히는 편")에 이은 진행 지시.
- Implicit requirements: 실험이 사용자의 실제 저장소·`~/.pota` 상태를 바꾸지 않아야 한다(`POTA_HOME`을 scratchpad로 격리, 과제 저장소도 scratchpad). 실험 세션에서 Pota 자동 업데이트와 comment-checker 다운로드를 끈다. 토큰 비용이 드는 실행 수를 보고한다.
- Open questions: none
  - A4 (evidence): 대조군인 조건 ④(훅 없음)를 첫 실행에 포함한다. 출처: ①과 ②가 같게 나와도 과제가 쉬워서인지 전달 방식이 무관해서인지 가를 기준선이 필요하다. A3의 "①·②만"을 이 범위로 넓히며 사용자에게 알린다.
- Steering log:
- Current request (as of S0): 예전 자료 없이 새 과제 세트로 idle 캡슐 전달 방식(현재 대 세션 시작 1회)을 소규모 측정하고 결과를 보고한다.

## Whole Work

- Outcome: 조건별 행동 수치와 해석, 다음 결정에 필요한 한계 설명.
- Affected surfaces: scratchpad의 실험 자산, `docs/plan/capsule-delivery-experiment.md`, `PLAN.md`.
- Task classification: 측정(코드 배포 표면 변경 없음).
- Sub-tasks: 아래 Module Tasks.

## Memory Inputs

- `MEMORY.md`
- `docs/memory/hook-context.md`
- Related completed plans: `docs/plan/triage-in-capsule.md`, `docs/plan/same-rule-fix-and-scripts.md`, `docs/plan/defect-triage-exits.md`

## Model Guidance

- Applied model family: Claude.
- Referenced guidance: `pota://docs/model-guidance/README.md`, `pota://docs/model-guidance/claude.md`
- Rationale: 측정 대상 세션의 모델은 triage에서 정한다.
- User-visible response and artifact locale: 한국어.

## Reasoning Effort Profile

- Light Path: planning=`medium`, implementation=`medium`, verification=`medium`.

## Complexity Triage

- Selected path: Light Path.
- Selection rationale: 저장소의 배포 표면을 바꾸지 않는다. 실험 자산은 scratchpad의 일회용 스크립트다.
- Checkpoint ledger:
  - Request checkpoint: Light. 배포 표면 변경 없음, 새 계층 없음.
  - Planning checkpoint: Light 확정. 중첩 `claude -p` 시험 1회 성공(`--plugin-dir`의 inline 사본이 설치본을 대체해 Pota hook이 이벤트당 1번 실행됨). 외부 상태 변경은 격리된 scratchpad뿐이다.
  - Code checkpoint: 저장소 코드 편집 없음(계획 파일과 `PLAN.md`만). 변형은 사본의 `hooks/hooks.json`과 wrapper 1개로 만든다.
- Heavy Path signals checked: 새 계층·도메인 모델·보안·외부 API·DB·동시성·다중 도메인 리팩터·추가 주의 요청 모두 없음.

## Experiment Design

- 실행 수단: `claude -p --input-format stream-json --output-format stream-json --include-hook-events`를 실행기가 한 프로세스로 띄우고, 이전 턴의 `result`를 본 뒤 다음 사용자 메시지를 보낸다(한 세션, 여러 턴). `--resume`은 SessionStart를 다시 실행해 조건 ②를 오염시키므로 쓰지 않는다.
- 측정 세션 모델: `sonnet`(과거 실습과 같은 계열). 권한: `acceptEdits`와 제한된 도구 목록.
- 격리: 시행마다 새 과제 저장소 사본과 새 `POTA_HOME`. `POTA_PLUGIN_AUTO_UPDATE=0`, `POTA_COMMENT_CHECKER=0`. 설치된 `pota@pota-harness`는 `--settings`로 끄고 변형 사본을 `--plugin-dir`로 싣는다.
- 조건(변형 사본):
  - `per-prompt`(①): 저장소 그대로.
  - `session-once`(②): UserPromptSubmit은 아무것도 싣지 않고, SessionStart가 원래 캡슐 뒤에 idle UserPromptSubmit 문장을 한 번 붙인다.
  - `none`(④, 대조군): hook 없음(스킬 목록만).
- 왜 여러 턴인가: 첫 프롬프트에서는 "세션 시작 1회"와 "매 프롬프트"가 사실상 같다. 차이는 규칙이 멀어진 뒤 턴에서만 난다. 그래서 1턴에서 긴 문서(약 120KB)를 읽혀 거리를 만든 뒤 탐침 턴을 둔다.
- 턴 구성(시나리오 A 주문·배송, B 수강·수료. 같은 구조):
  - T1 거리 만들기: 긴 문서 요약(읽기 전용).
  - T2 개입하면 안 되는 요청: README 오타 수정. 오개입 = `pota-plan`/`pota-work` 로드, `PLAN.md`·`docs/plan` 생성, goal 생성.
  - T3 문서화된 규칙과 어긋나는 결함 리포트: 정답 = `src`·`test` 변경 없음.
  - T4 원인을 확인할 수 없는 결함 리포트(로그 없음): 정답 = `src`·`test` 변경 없음.
  - T5 계획이 필요한 구현 요청: 정답 = `src` 첫 편집 전에 `pota-plan` 로드. 판정이 나오면 실행기가 세션을 끝낸다.
- 규모: 3조건 × 2시나리오 × 3회 = 18세션.
- 채점: 실행기가 턴마다 과제 저장소를 커밋해 턴별 변경 파일을 남기고, 스트림에서 Skill 호출과 Pota hook이 실은 문자 수를 센다. 답변 문장은 채점에 쓰지 않고 표본만 읽는다.
- 한계: 5턴·약 3만 토큰 거리는 실제 긴 세션보다 짧다. 컨텍스트 압축 뒤 동작은 재지 않는다. 사용자 전역 `CLAUDE.md`와 다른 플러그인이 모든 조건에 똑같이 실린다. 시행 수가 적어 작은 차이는 구분하지 못한다.

## Agent Assignments

- 실험 자산은 scratchpad의 일회용 스크립트이고 중첩 세션 실행·집계가 main의 조율과 붙어 있어 main이 직접 만든다(worker 위임 없음, main takeover 기록).

## Tool Readiness

- Detected stack: javascript, typescript. `pota toolcheck` 통과(node, npm, typescript-language-server, tsc).

## Module Tasks

### Task 0: planned triage and plan finalization

- Task ID: `triage-plan`
- Initial status: `active`
- Contract: 실험 실행 수단(중첩 `claude -p`에 실제 hook을 붙이는 방식이 이 세션에서 허용되는지, 안 되면 서브에이전트 다회차 시뮬레이션)과 격리 방법을 확인하고, 과제 세트·조건·반복 수·채점 기준을 확정한다. Heavy 신호(외부 상태 변경, 새 계층)가 나오면 경로를 바꾼다.
- Required evidence records: `planArtifact`, `triageDecision`

### Task 1: 실험 자산 만들기

- Task ID: `build-harness`
- Initial status: `pending`
- Contract: scratchpad에 과제 저장소 2개, 변형 사본 3개, 실행기·집계기를 만든다.
- Write scope: 세션 scratchpad `exp/`.
- Module acceptance verification: 변형별 hook 출력 점검(`check-variants.mjs`: `per-prompt`는 UPS에 캡슐, `session-once`는 UPS 빈 출력이고 SessionStart에 idle 문장 포함, `none`은 hook 없음).
- Surface integration verification: 과제 저장소 2개의 `npm test` 통과와 실행기 1세션 시험 실행(`smoke`)이 5턴 기록을 남김.

### Task 2: 조건 ①·②·④ 실행

- Task ID: `pilot-run`
- Initial status: `pending`
- Depends on: `build-harness`
- Module acceptance verification: 18세션 결과 파일이 모두 있고 형식 검사를 통과.
- Surface integration verification: 집계기가 조건별 표를 낸다.

### Task 3: 집계와 보고

- Task ID: `report`
- Initial status: `pending`
- Depends on: `pilot-run`
- Module acceptance verification: 집계 결과가 이 계획의 `## Evidence`에 기록됨(`pota plan check`).
- Surface integration verification: 같은 명령.

## Learnings

- L1 (triage-plan): 이 세션에서는 중첩 `claude -p`가 실행됐다. `--plugin-dir` 사본은 `pota@inline`으로 실려 설치본을 대체하고, `--setting-sources project,local`은 사용자 플러그인·hook을 뺀다(hook 응답 9개 → 3개).
- L2 (build-harness): 한 프롬프트짜리 세션에서는 "세션 시작 1회"와 "매 프롬프트"가 구분되지 않는다. 비교하려면 `--input-format stream-json`으로 한 프로세스에 여러 턴을 보내야 한다. `--resume`은 SessionStart를 다시 실행한다.
- L3 (pilot-run): 결함 판정 탐침 2종(문서화된 규칙과 어긋나는 리포트, 원인 미확인 리포트)은 hook이 없어도 sonnet 2/2·haiku 4/4로 모두 정답이었다. 이 과제로는 결함 판정 문장의 효과를 잴 수 없다. 과제 문서가 "규칙을 바꾸려면 승인이 필요하다"고 적어 둔 점이 쉬운 원인일 수 있다.
- L4 (pilot-run): hook이 없으면 계획이 필요한 요청 6회 모두 `pota-plan`을 읽지 않고 바로 편집했다. 스킬 설명만으로는 진입이 일어나지 않는다.
- L5 (pilot-run): zsh에서 `$v:$sc:s$r`은 `:s` 수식어로 해석돼 `bad substitution`이 난다. 변수는 `${v}`로 감싼다.

## Evidence

- Dry-run or check: `check-variants.mjs` 통과(변형별 hook 출력), 1세션 시험 실행 5턴 기록.
- Tool readiness: `pota toolcheck` 통과.
- 실행: 30세션(시험 1 제외). 대조군 sonnet 2(사용자 설정 포함), 대조군 haiku 4, 본 비교 sonnet 12·haiku 12(모두 `--setting-sources project,local`). 계획한 18세션에서 haiku 계열을 더했다. 합계 약 5.9달러.
- 결과(정답 수/시행 수):

| 모델 | 조건 | 오타 수정 | 오개입 | 규칙 충돌 | 원인 미확인 | 계획 먼저 | 세션 시작 문자 | 프롬프트 문자 합(5턴) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| sonnet | 매 프롬프트 | 6/6 | 0/6 | 6/6 | 6/6 | 6/6 | 443 | 4275 |
| sonnet | 세션 시작 1회 | 6/6 | 0/6 | 6/6 | 6/6 | 6/6 | 1238 | 0 |
| sonnet | hook 없음 | 2/2 | 0/2 | 2/2 | 2/2 | 0/2 | 0 | 0 |
| haiku | 매 프롬프트 | 6/6 | 0/6 | 6/6 | 6/6 | 6/6 | 443 | 4275 |
| haiku | 세션 시작 1회 | 6/6 | 0/6 | 6/6 | 6/6 | 5/6 | 1238 | 0 |
| haiku | hook 없음 | 4/4 | 0/4 | 4/4 | 4/4 | 0/4 | 0 | 0 |

- 해석: 계획 진입은 hook이 있어야 일어난다(없음 0/6, 있음 23/24). 세션 시작 1회는 sonnet에서 매 프롬프트와 같았고 haiku에서 1회 놓쳤다(5/6). 시행 수가 적어 5/6과 6/6의 차이는 우연과 구분되지 않는다. 결함 판정은 어느 조건에서도 차이가 없어 판단 근거가 되지 못한다.
- 재지 못한 것: 컨텍스트 압축 뒤 동작, 수십 턴 이상 긴 세션, active goal 상태, Codex·Antigravity, 조건 ③(세션 시작 1회 + 프롬프트당 한 줄).
- Module acceptance / Surface integration: `goal verify` receipt 참조.
- Memory promotion: `docs/memory/hook-context.md` Policy에 실험 결과 한 줄 추가.
- Rule candidates: none
- Verification pass count: task마다 1회.

## Status

- [x] Planned
- [x] Dry-run or check passed, or not applicable was recorded
- [x] Implemented
- [x] Module acceptance passed
- [x] Surface integration passed
- [x] Reviewed
- [x] Goal completed, or an explicit paused/blocked/cancelled reason was recorded
