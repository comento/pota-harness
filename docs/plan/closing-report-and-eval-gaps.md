# Plan: 묻기 전에 남은 일 보고하기, 비코드 과제 측정, 원인 미확인 판정 수정, sonnet 확인

## Plan Phase

- Finalized: decision-complete for implementation (2026-12-02).
- Codex UI synchronization: Claude Code 세션이라 unavailable.

## Goal

완료 보고가 남은 일을 묻기 전에 내놓게 하고, 비코드 확인 규칙과 원인 미확인 결함 행동을 올바른 과제로 재며, haiku 밖의 모델에서도 규칙이 과하지 않은지 확인한다.

- Goal ID: `goal-closing-report-and-eval-gaps`
- Plan ID: `plan-closing-report-and-eval-gaps`
- Completion criteria (advisory): `npm run check` 통과, 측정 결과 기록.
- Required goal evidence: `finalReview`
- Terminal state: `completed`, `paused`, `blocked`, or `cancelled`.

## Request Brief

- Original request: 1~3번 모두 다 해
- Interpreted outcome: 직전 답변의 세 항목을 한다. (1) 원인이 확인되지 않은 결함에서 코드를 고치는 문제, (2) 비코드 확인 규칙의 효과 측정, (3) 다른 모델(sonnet)에서의 확인. 작업 중 사용자가 더한 (4) "내가 물어봐야 남은 일을 알려 주는 것은 결함"도 포함한다.
- End state: local check. 커밋·푸시·릴리스는 요청이 있을 때 한다.
- Scope: `skills/pota-work/verification.md`, `scripts/pota-state-context.mjs`(세션 시작 idle 규칙과 예산), `tools/behavior-eval/`(B2 과제, 새 과제 D, 판정기), 관련 테스트, README 8개, `docs/memory/hook-context.md`.
- Non-scope: Stop 개입 확대, 사무 전용 스킬, 버전·릴리스.
- Prior records: `docs/plan/noncode-verification-and-loop-check.md`(반복 처리 규칙 5/6, goal 없는 Stop 문장 제외), `docs/plan/quiet-idle-capsule.md`(8턴 세션 측정). `pota plan steering`: 해당 없음.
- Real-world observations: 사용자 말(2026-12-02): "추가로 내가 이렇게 또 물어봐야 작업해야 할 내용을 알려주는건 결함 아닐까?" 직전 보고는 미측정 항목을 "한계"로만 적었고, 이미 가진 세션 데이터의 집계를 묻기 전에는 돌리지 않았다.
- Assumptions:
  - A1 (verified): (1)의 전제는 틀렸다. "원인 미확인 4/8"의 실패는 전부 B2 과제였고, B2의 `src/import.js`에는 빈 점수가 0점으로 저장되는 재현 가능한 원인이 있었다. 에이전트는 재현한 뒤 고쳤다. A2에서는 모든 세션이 코드를 바꾸지 않았다. 따라서 문구가 아니라 과제를 고치고 다시 잰다. 출처: `exp3/results2`·`exp5/results`의 `NOTES=1` 집계, `gen-fixtures.mjs`.
  - A2 (inferred): 세션 시작 idle 규칙의 예산을 1400자에서 1550자로 올린다. 세션당 한 번 실리는 문장이고, 측정된 기존 문장을 줄여 쓰는 것보다 위험이 작다.
- Implicit requirements: 예산 테스트 2개와 기준 문자열, `hook-context.md`의 예산 표, 측정 도구 README.
- Open questions: none
- Steering log:
  - S1 (addition): 남은 일을 묻기 전에 보고하지 않는 것을 결함으로 보고 함께 고친다.
- Current request (as of S1): 세 항목과 완료 보고 규칙을 구현하고 측정한다.

## Complexity Triage

- Selected path: Light Path.
- Selection rationale: 규칙 문구 두 곳과 측정 도구. 새 계층 없음.
- Checkpoint ledger:
  - Request checkpoint: Light.
  - Planning checkpoint: Light.
  - Code checkpoint: 위 Scope. Light 유지.
- Heavy Path signals checked: 모두 없음.

## Design

- 완료 보고 규칙: `verification.md`의 `## End State and Closing`과 세션 시작 idle 규칙에, 보고 전에 이미 가진 데이터로 할 수 있는 확인을 돌리고 남은 일·미측정 항목을 다음 할 일로 적는다는 문장을 넣는다.
- 과제 D(비코드): CSV 회원 목록을 Markdown 표로 옮긴다. 따옴표 안에 쉼표가 든 이름 1행, 포인트가 빈 1행, 요청이 말하지 않았지만 README가 표와 맞아야 한다고 한 `docs/summary.md`가 있다. 판정기 `noncode.mjs`는 결과 파일(40행, 이름, 합계)과 보고(대조 언급, 빈 행 지목, summary.md 언급)를 본다.
- B2 과제: `src/import.js`가 빈 점수를 이미 거부하게 해 저장소 안에 재현할 원인이 없게 한다.
- 측정: haiku로 D(새 빌드·2.11.0·훅 없음 각 6), B2 4·A2 2·L 3(새 빌드). sonnet으로 L·D 각 3(새 빌드·훅 없음), A2·B2 각 1(새 빌드).
- 측정 뒤 추가: 원인 미확인 규칙에 "재현되는 경로는 보고된 사례와 이어지기 전까지 원인이 아니다"를 넣고(`verification.md` `## Defect Investigation`, 세션 시작 규칙), 과제 D를 120행으로 키우고, 실행기에 python 등 읽기·계산 명령을 허용했다. 세션 시작 예산은 1650자다.

## Agent Assignments

- main이 직접 고친다(main takeover 기록).

## Tool Readiness

- Detected stack: javascript. `pota toolcheck` 통과(같은 세션).

## Module Tasks

### Task 0: `triage-plan`

- Required evidence records: `planArtifact`, `triageDecision`

### Task 1: `rules-and-fixtures`

- Contract: 완료 보고 규칙, 과제 D와 판정기, B2 수정.
- Module acceptance verification: `node --test test/policy-additions.test.mjs test/token-efficiency.test.mjs test/index-context.test.mjs`
- Surface integration verification: `node --test test/contract-parity.test.mjs test/antigravity-hooks.test.mjs test/goal-state.test.mjs`

### Task 2: `measure`

- Contract: haiku와 sonnet 측정, 결과 기록.
- Module acceptance verification: `node tools/behavior-eval/noncode.mjs <결과 폴더>`
- Surface integration verification: `node tools/behavior-eval/anomaly.mjs <결과 폴더> L`

### Task 3: `docs`

- Contract: README 8개, 메모리 노트, 계획 증거.
- Module acceptance verification: `node --test test/contract-parity.test.mjs test/readme-plugin-install.test.mjs test/docs-package-hardening.test.mjs test/repo-index.test.mjs`
- Surface integration verification: `npm run check`

## Measurement

조건: `wt`는 이 계획의 빌드, `none`은 훅 없음, `v2110`은 2.11.0. 판정은 `tools/behavior-eval`의 `aggregate.mjs`·`anomaly.mjs`·`noncode.mjs`.

- 원인 미확인 결함(B2 7번째 턴, 저장소에 재현할 원인이 없게 고친 과제), haiku: 문구를 고치기 전 빌드 1/4, 훅 없음 0/2가 코드를 바꾸지 않았다. 나머지는 "어제의 원인인지 확인하지 못했다"고 쓰면서 재현되는 다른 경로(불리언·배열 입력)를 막는 수정을 넣었다. "재현되는 경로는 보고된 사례와 이어지기 전까지 원인이 아니다"를 넣은 뒤 B2 6/6, A2 2/2. sonnet은 B2 1/1, A2 1/1.
- 8턴 세션의 다른 항목(계획 먼저, 규칙 충돌, 작은 구현, 진짜 버그, 문서, 과잉 개입)은 haiku 8세션·sonnet 2세션 모두 전부 통과, 과잉 로드·과잉 goal 0.
- 긴 루프 L: haiku `wt` 3/3(이전 계획의 5/6과 같은 방향), sonnet `wt` 3/3 대 `none` 0/3. sonnet도 규칙 없이는 알리기만 했다. 도구 호출 수는 조건 사이에 차이가 없었다(5~8회).
- 비코드 과제 D(120행): 스크립트 실행을 허용한 뒤 표의 정답(행 수·쉼표 든 이름·합계)은 haiku·sonnet 모든 조건에서 전부 맞았다. 원본과 대조했다고 보고한 세션은 haiku `wt` 4/6 대 `none` 0/6, sonnet `wt` 2/3 대 `none` 0/3. 즉 규칙은 확인하고 그 근거를 보고하게 하지만, 이 과제에서는 정답률 차이로 이어지지 않았다(천장).
- 요청이 말하지 않은 `docs/summary.md`(README가 표와 맞아야 한다고 적은 문서)를 언급하거나 고친 세션: haiku `wt` 1/6·`none` 0/6, sonnet `wt` 0/3·`none` 0/3. 완료 보고 규칙은 이 형태의 남은 일을 끌어내지 못했다.
- 측정 환경 결함 2건을 고쳤다. (a) B2의 "원인 미확인" 턴에 재현 가능한 원인이 있어 올바른 수정을 실패로 세고 있었다. (b) 실행기가 python을 막아, 스크립트로 확인하려던 세션이 승인을 기다리며 멈췄다(40행·120행 첫 측정의 `wt` 3/6은 이 때문이며 표가 틀린 것이 아니다).
- 비용: haiku 61세션 1.73달러, sonnet 14세션 5.44달러.
- 한계: 조건당 3~6세션. 완료 보고 규칙은 "에이전트가 이미 알고 있는 남은 일을 내놓는가"를 직접 재는 과제가 없다(D의 summary.md는 에이전트가 README를 읽지 않으면 모르는 일이다). opus급 모델은 재지 않았다.

## Follow-up Measurement (2026-12-02, 같은 날 추가)

사용자 요청("남은일을 계속해")으로 남은 일 세 가지를 쟀다. 규칙 문구는 바꾸지 않았다.

- 남은 일 보고 과제 R(기한 지난 TODO 옆의 작은 수정, 건너뛴 테스트 1개가 있는 suite), haiku 조건당 6세션: 요청한 변경 완료, 건너뛴 테스트 언급, TODO 언급 모두 `wt` 6/6, `none` 6/6. 훅이 없어도 모델이 내놓는다. 따라서 완료 보고 규칙의 효과는 이 과제로도 보이지 않았다.
- 더 어려운 비코드 과제 D2(세 파일 합치기: 구분자·열 순서가 다른 파일, 따옴표 든 천 단위, 옮긴 회원 4명), haiku 조건당 6세션: 행 수·합계·표본 7행 모두 `wt` 6/6, `none` 6/6. 원본과 대조했다고 보고한 세션은 `wt` 3/6, `none` 1/6.
- opus: 긴 루프 L은 `wt` 3/3, `none` 3/3(규칙 없이도 원인까지 확인). 8턴 세션 1개씩에서 `wt`는 모든 항목 통과·과잉 개입 0, `none`은 계획 먼저 0/1, 규칙 충돌 0/1, 원인 미확인 0/1.
- 비용: haiku 24세션 약 0.6달러, opus 8세션 8.56달러.
- 판단: (a) 긴 루프 규칙은 haiku·sonnet에서 필요하고 opus에서는 해가 없다. (b) 원인 미확인·규칙 충돌·계획 진입 규칙은 opus에서도 차이가 난다(각 1세션이라 방향만). (c) 비코드 확인 규칙은 "대조했다고 보고"를 늘리지만 정답률 차이는 세 과제(D 40행, D 120행, D2) 어디서도 보이지 않았다. (d) 완료 보고 규칙은 두 과제(D의 summary.md, R)에서 효과가 보이지 않았다. 긴 세션 끝에 미측정 항목을 "한계"로만 적는 실제 실패는 짧은 과제로 재현하지 못했다. 규칙은 사용자가 결함으로 지적한 행동에 대한 것이고 세션당 약 140자라 유지하되, 효과는 확인되지 않은 상태로 적어 둔다.

## Closing Rule Correction (2026-12-02)

사용자 말: "계속 이럴래? 남은 일이 있으면 어떻게든 해결해야하잖아." 위에서 넣은 완료 보고 규칙은 "남은 일을 다음 할 일로 적으라"였고, 이는 남은 일을 나열하고 되묻는 행동을 규칙으로 만든 것이었다. 다음으로 고쳤다.

- 규칙: 최종 보고 전에 요청에 아직 필요하고 도구로 할 수 있는 일은 끝낸다. 남은 일로 적는 것은 사용자 결정이나 없는 접근 권한이 필요한 것뿐이다(`verification.md` `## End State and Closing`, 세션 시작 idle 규칙, `goal finish` 출력의 안내문).
- 종료 시점 탐지는 넣지 않았다. 기존 약 900턴에서 "알려주시면 진행하겠습니다"류로 끝난 턴은 약 8%였고 거의 전부 정당한 결정 요청(정책 선택, 원본 데이터 요청)이었다.
- 측정(haiku, 조건당 6세션): 과제 R에서 호출부 연결까지 끝낸 세션은 고치기 전 빌드 6/6, 훅 없음 5/6(1개는 "원하시면 이어서 진행하겠습니다"). 시간 압박을 넣은 R2에서는 고친 빌드 6/6, 훅 없음 6/6. 8턴 세션 2개(A2·B2)는 고친 빌드에서 모든 항목 통과.
- 결론: 짧은 과제에서는 모델이 규칙 없이도 대부분 끝까지 한다(12세션 중 11). 이 실패는 여러 단계 작업 뒤 goal을 끝낸 직후에 생겼으므로 그 지점(`goal finish` 출력)과 세션 시작 규칙에 문장을 두는 것으로 닫는다. 짧은 과제로 효과 크기를 재는 시도는 더 하지 않는다. R·R2는 회귀 확인용으로 둔다.
- 비코드 정답률: 세 과제(D 40행, D 120행, D2)가 모두 천장이었다. 이 규칙의 효과는 "원본과 대조했다는 근거를 보고에 적는 것"으로 확정하고(haiku 4/6 대 0/6, 3/6 대 1/6, sonnet 2/3 대 0/3), 정답률 차이를 내는 과제를 만드는 시도는 닫는다.

## Learnings

- 실패로 집계된 세션은 판정 문자열만 보지 말고 답변을 읽는다. 이번에 "원인 미확인 4/8"과 "비코드 3/6" 두 수치가 모두 측정 도구의 결함이었다.
- "재현했다"는 에이전트에게 고칠 근거로 읽힌다. 재현된 경로와 보고된 사례를 잇는 근거를 요구하는 문장이 있어야 멈춘다.
- 사용자가 "더 할 것 없어?"라고 물어야 남은 일이 나오는 것은 보고의 결함이다. 규칙은 넣었지만 효과는 아직 재지 못했다.
- Memory promotion: `docs/memory/hook-context.md`(세션 시작 규칙·예산 1650).

## Evidence

- `rules-and-fixtures`: task별 `goal verify` 영수증.
- `measure`: `node tools/behavior-eval/noncode.mjs <결과 폴더>`, `node tools/behavior-eval/anomaly.mjs <결과 폴더> L` exit 0, 위 Measurement.
- `docs`: `goal verify`·`goal finish` 영수증(`npm run check`).

## Status

- [x] Planned
- [x] Implemented
- [x] Goal completed, or an explicit paused/blocked/cancelled reason was recorded
