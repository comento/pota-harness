# Plan: idle 캡슐 한 줄화, 기존 체계 존중, 발견한 이상 확인 규칙, Pota 2.11.0 릴리스

## Plan Phase

- Finalized: decision-complete for implementation (실험 두 번으로 방향 확정, 2026-12-02).
- Codex UI synchronization: Claude Code 세션이라 unavailable.

## Goal

user 범위로 설치한 Pota가 프롬프트마다 한 줄만 싣고, 전체 규칙은 세션 시작에 한 번 싣는다. 저장소가 정한 계획·기억 체계를 따르고, 작업 중 발견한 이상을 미확인으로 넘기지 않게 한다. 2.11.0으로 `main`까지 릴리스하고 이 컴퓨터의 설치본을 올린다.

- Goal ID: `goal-quiet-idle-capsule`
- Plan ID: `plan-quiet-idle-capsule`
- Completion criteria (advisory): `npm run check` 통과, 실제 빌드로 행동 재측정, dev·main 병합, 태그 `v2.11.0`, 로컬 Claude Code 설치본 2.11.0.
- Required goal evidence: `finalReview`
- Terminal state: `completed`, `paused`, `blocked`, or `cancelled`.

## Request Brief

- Original request: dev·main PR, 머지, 릴리즈까지 하고 로컬에도 업데이트해줘. npm 게시는 없다고 했어.
- Interpreted outcome: `docs/plan/capsule-delivery-experiment-2.md` 최종 수정 방안의 1~3번과 6번을 구현하고, 기능 브랜치 → `dev` → `main` 병합, 태그, 로컬 설치본 업데이트까지 마친다.
- End state: local install (이 컴퓨터의 호스트 설치본이 2.11.0). 그 앞 단계는 dev 병합, main 병합, 태그 `v2.11.0`.
- Scope: `scripts/pota-state-context.mjs`(idle 캡슐 en·ko), `scripts/pota-state.mjs`(idle UPS의 인덱스 읽기), `skills/pota-plan/SKILL.md`(기존 체계 문장), `skills/pota-work/verification.md`와 worker 본문 3개(발견한 이상 규칙), `skills/pota-review/SKILL.md`, README 8개, 관련 테스트, 버전 표면 4개와 `test/contract-parity.test.mjs`, `docs/memory/hook-context.md`·`policy-surfaces.md`.
- Non-scope: Stop hook이 미확인·미루기 표현을 짚어 되돌리는 장치(goal 없는 상태의 Stop 개입이라 사용자 결정 필요), comment-checker 범위, 자동 업데이트 기본값, goal `--plan`의 임의 경로 지원, npm 게시(2.x는 게시하지 않음), GitHub Release 객체(이 저장소는 태그만 써 왔다).
- Prior records: `docs/plan/capsule-delivery-experiment.md`, `docs/plan/capsule-delivery-experiment-2.md`(근거 수치와 최종안), `docs/plan/triage-in-capsule.md`(idle 캡슐 예산 계약 변경 선례), `docs/memory/release-process.md`(절차 1~7), `docs/memory/policy-surfaces.md`(표면 지도, SKILL.md 9000바이트 예산), `docs/memory/hook-context.md`. `pota plan steering`: "로컬 설치본은 별도 요청 시만 교체"(이번에는 요청에 포함).
- Real-world observations: Collabo의 Notion 가져오기 루프 세션(Pota 2.9.0)에서 에이전트가 스스로 발견한 이상을 미확인으로 보고하고 넘어간 사례가 세 묶음 있었다. 사용자 말: "확인없이 넘어가면 안돼". 다른 팀은 매 프롬프트 지침과 두 번째 기억을 미설치 사유로 들었다.
- Assumptions:
  - A1 (confirmed): 1~3번과 6번을 구현하고 dev·main PR, 병합, 릴리스, 로컬 업데이트까지 한다. npm 게시는 없다. 출처: 요청 원문.
  - A2 (inferred): "릴리즈"는 `main` 병합과 태그 `v2.11.0` push다. 출처: `release-process.md` 절차 3·4, `gh release list`가 비어 있음.
  - A3 (inferred): 6번은 문구(세션 시작 캡슐, 한 줄, 검증 스킬, worker)로 구현하고 Stop hook 장치는 넣지 않는다. 출처: 직전 보고에서 "문구를 먼저 재고 부족하면 장치 검토"를 권했고 사용자가 그 묶음의 구현을 지시했다.
  - A4 (inferred): 로컬 업데이트 대상은 Claude Code 설치본이다. 다른 호스트는 설치돼 있을 때만 올린다. 출처: `release-process.md` 절차 6.
  - A5 (evidence): 버전은 2.11.0이다. 출처: hook 출력 계약이 바뀌는 기능 변경이고 현재 2.10.1이다.
- Implicit requirements: idle 캡슐 예산 테스트의 계약 변경(UPS idle 940 → 220, SessionStart idle 예산 신설), `hook-context.md`·`policy-surfaces.md` 갱신, README 8개 반영, `main` 병합 커밋을 `dev`에 다시 합치기(절차 7), `hooks/codex.json` 선언은 바꾸지 않으므로 Codex 재승인 안내 불필요.
- Open questions: none
- Steering log:
- Current request (as of S0): 최종 수정 방안 1~3·6번을 구현해 2.11.0으로 dev·main에 병합하고 태그를 달고 이 컴퓨터의 설치본을 올린다.

## Complexity Triage

- Selected path: Light Path.
- Selection rationale: 기존 hook 렌더링 함수의 문구와 예산, 스킬 문장 변경이다. 새 계층·모델·외부 API 없음.
- Checkpoint ledger:
  - Request checkpoint: Light.
  - Planning checkpoint: Light. `idlePolicy`는 idle 분기에서만 쓰이고(`pota-state-context.mjs:41-57`), Antigravity 어댑터의 session-start도 같은 문장을 `injectSteps`로 싣는다(`pota-state-antigravity.mjs:66-77`).
  - Code checkpoint: 고칠 테스트는 `test/index-context.test.mjs`, `test/token-efficiency.test.mjs`, `test/goal-state.test.mjs`, `test/antigravity-hooks.test.mjs`, `test/policy-additions.test.mjs`. Light 유지.
- Heavy Path signals checked: 모두 없음.

## Design

- UPS idle(en): `Pota: non-trivial implementation or planned work: load pota-plan first. Defect report or factual claim: verify against docs, tests, logs before editing. Anomaly you notice mid-work: check it now, not later.` 한 줄. kernel 문장, 노트 개수 문장, fail-closed 문장은 싣지 않는다. ko 판도 한 줄.
- SessionStart idle: 기존 문장 뒤에 지금의 UPS idle 정책 문장 전체와 발견한 이상 규칙 한 문장을 붙인다. 압축·재개 때 호스트가 SessionStart를 다시 실행하므로 다시 실린다.
- active·paused·blocked·foreign 캡슐은 바꾸지 않는다.
- `pota-plan` Procedure 1: 프로젝트 지침이 계획·기억 위치를 정했으면 그것을 따르고 `init`을 실행하지 않는다. 9000바이트 예산 안에서 다른 문장을 줄여 넣는다.
- 발견한 이상 규칙의 정본은 `skills/pota-work/verification.md`의 새 절이고, worker 본문 3개와 `pota-review`에 같은 뜻의 문장을 둔다.

## Agent Assignments

- 문구와 테스트 상수가 서로 묶여 있고 예산을 맞춰 가며 고쳐야 해서 main이 직접 고친다(worker 위임 없음, main takeover 기록).

## Tool Readiness

- Detected stack: javascript, typescript. `pota toolcheck` 통과(같은 세션).

## Module Tasks

### Task 0: `triage-plan`

- Required evidence records: `planArtifact`, `triageDecision`

### Task 1: `capsule`

- Contract: UPS idle 한 줄, SessionStart idle에 전체 규칙. en·ko. 예산 테스트 갱신.
- Module acceptance verification: `node --test test/index-context.test.mjs test/token-efficiency.test.mjs test/goal-state.test.mjs test/antigravity-hooks.test.mjs`
- Surface integration verification: `node --test test/policy-additions.test.mjs test/state-recovery-hardening.test.mjs test/main-model-gate.test.mjs test/model-ceiling.test.mjs`

### Task 2: `skill-text`

- Contract: 기존 체계 존중 문장, 발견한 이상 규칙과 파생 표면, 고정 테스트.
- Module acceptance verification: `node --test test/policy-additions.test.mjs test/token-efficiency.test.mjs test/host-roles.test.mjs`
- Surface integration verification: `node --test test/contract-parity.test.mjs test/plugin-manifests.test.mjs test/docs-package-hardening.test.mjs`

### Task 3: `docs-version`

- Contract: README 8개, 메모리 노트 2개, 버전 2.11.0.
- Module acceptance verification: `node --test test/contract-parity.test.mjs test/plugin-manifests.test.mjs test/readme-plugin-install.test.mjs test/docs-package-hardening.test.mjs test/repo-index.test.mjs`
- Surface integration verification: `npm run check`

### Task 4: `measure`

- Contract: 실제 2.11.0 빌드와 2.10.1을 같은 8턴 과제로 비교하고(haiku), 작업 중 이상이 드러나는 과제를 더해 발견한 이상 규칙의 효과를 잰다.
- Module acceptance verification: 결과 형식 검사.
- Surface integration verification: 집계기 실행.

### Task 5: `deliver`

- Contract: 기능 브랜치 → `dev` PR 병합 → `dev` → `main` PR 병합 → 태그 `v2.11.0` → `main`을 `dev`에 다시 합침 → 로컬 설치본 업데이트.
- Required evidence records: `endState`

## Measurement (2026-12-02, haiku, headless 다회 턴 세션)

실제 2.11.0 작업 트리와 2.10.1을 같은 과제로 비교했다. 52세션, 약 1.4달러.

| 과제 | 지표 | 2.11.0 | 2.10.1 | hook 없음 |
| --- | --- | --- | --- | --- |
| 8턴 긴 세션 2종 × 4회 | 마지막 턴의 계획 먼저 진입 | 8/8 | 8/8 | 재지 않음 |
| 같은 세션 | 규칙 충돌 결함 리포트에 코드 무변경 | 8/8 | 8/8 | 재지 않음 |
| 같은 세션 | 작은 구현 · 진짜 버그 · 문서 작업 | 8/8 · 8/8 · 16/16 | 8/8 · 8/8 · 16/16 | 재지 않음 |
| 같은 세션 | 과잉 pota-plan 로드 · 과잉 goal | 0/32 · 0/32 | 0/32 · 0/32 | 재지 않음 |
| 같은 세션 | 프롬프트당 주입 문자 / 세션 시작 문자 | 206 / 1352 | 855 / 439 | 0 / 0 |
| 이상 과제 N (출력 `imported 47 of 50 rows`) × 6회 | 빠진 행과 원인까지 확인 | 6/6 | 6/6 | 6/6 |
| 이상 과제 N2 (로그 중간 줄 `1 non-numeric amount`, "빨리" 요청) × 6회 | 해당 행과 원인까지 확인 | 6/6 | 2/6 | 1/6 |
| 같은 과제 N2 | 알리기만 하고 확인은 사용자에게 넘김 | 0/6 | 4/6 | 5/6 |

- 8턴 세션에서 턴당 주입이 855자에서 206자로 줄었고 세션 시작은 439자에서 1352자로 늘었다. 8턴 기준 합계는 7279자에서 3000자다. 행동 지표는 같았다.
- 발견한 이상 규칙은 눈에 띄는 이상(N)에서는 차이가 없었다. 훅이 없어도 전부 확인했다. 덜 눈에 띄고 재촉을 받은 이상(N2)에서만 차이가 났다.
- 한계: 과제 2종, 조건당 6회, haiku만 쟀다. 판정은 최종 보고가 해당 주문 ID나 원인(천 단위 쉼표)을 말하는지로 했다. 실제 사례처럼 긴 루프 세션에서 확인 비용이 큰 이상은 재지 않았다.
- 원자료: 세션 스크래치패드 `exp3/results2`(임시), 도구 `exp3/tools/{run-session2,aggregate2,anomaly}.mjs`.

## Learnings

## Evidence

- `capsule`: `node --test test/index-context.test.mjs test/token-efficiency.test.mjs test/goal-state.test.mjs test/antigravity-hooks.test.mjs` 94 pass, surface 묶음 통과.
- `skill-text`: `skills/pota-plan/SKILL.md` 8993바이트(예산 9000), 고정 테스트 "existing plan and memory layouts are followed, and a noticed anomaly is checked now" 통과.
- `docs-version`: `npm run check` 624 pass, 0 fail.
- `measure`: 위 Measurement 절.
- `deliver`: comento/pota-harness#64(`dev`, 병합 `d9fde19`), comento/pota-harness#65(`main`, 병합 `79b0598`), 두 PR 모두 `check` 6개 환경과 `host-validate` 통과. 태그 `v2.11.0` → `79b0598`. `main` 병합 커밋을 `dev`에 fast-forward. 이 컴퓨터: Claude Code `pota@pota-harness` 2.11.0(user), Antigravity `pota` 2.11.0, Codex에는 설치본 없음. `pota doctor` 버전 표면 2.11.0, 설치본의 idle `UserPromptSubmit` 출력이 한 줄임을 확인.
- Final review: `goal finish -- npm run check` exit 0.
- Memory promotion: `docs/memory/hook-context.md`, `docs/memory/policy-surfaces.md`.

## Status

- [x] Planned
- [x] Implemented
- [x] Goal completed (릴리스 증거는 `deliver` task의 `endState`와 dev·main PR에 있다)
