# Plan: 휴면형 설치 후속 8건 (계획 경로, 측정 도구, 긴 루프 측정, 미확인 Stop 문장, 지연 내려받기, 호스트·플러그인 hook 감지, doctor 표시, 저장소 밖 한 줄 생략)

## Plan Phase

- Finalized: decision-complete for implementation (2026-12-02, 직전 답변의 후보 1~8을 사용자가 모두 지시).
- Codex UI synchronization: Claude Code 세션이라 unavailable.

## Goal

user 범위 설치본이 다른 체계의 계획 파일과도 goal을 쓸 수 있고, 평소에는 더 조용하며, 미확인으로 넘기는 보고를 goal 진행 중에 짚는다. 행동 측정 도구를 저장소에 둔다.

- Goal ID: `goal-dormant-followups`
- Plan ID: `plan-dormant-followups`
- Completion criteria (advisory): `npm run check` 통과, 긴 루프 측정 결과 기록.
- Required goal evidence: `finalReview`
- Terminal state: `completed`, `paused`, `blocked`, or `cancelled`.

## Request Brief

- Original request: 1~8까지 모두 구현해
- Interpreted outcome: 직전 답변의 추가 구현 후보 8건을 모두 구현하고 로컬 검증까지 한다. (1) `docs/plan/` 밖 계획 파일로 goal 전 과정이 돌게 한다. (2) 측정 실행기·집계기를 저장소로 옮긴다. (3) 긴 루프 이상 과제를 만들어 잰다. (4) goal이 활성일 때 Stop 문장이 사유 없는 미확인 표현을 짚는다. (5) 검사기를 세션 시작이 아니라 첫 코드 편집 때 내려받는다. (6) 다른 호스트와 다른 플러그인의 hook도 감지한다. (7) doctor의 자동 업데이트 줄에 확인 시점을 적는다. (8) 저장소가 아닌 폴더에서는 한 줄 캡슐을 싣지 않는다.
- End state: local check (작업 트리 변경과 검증까지). 커밋·PR·버전·릴리스·설치본 교체는 요청에 없어 하지 않고, 끝에서 사용자에게 릴리스 범위를 확인한다.
- Scope: `scripts/pota-goal-steering.mjs`, `scripts/pota-goal-history.mjs`, `scripts/pota-goal-operations.mjs`, `scripts/pota-comment-checker.mjs`, 새 `scripts/pota-comment-hook-detect.mjs`, `scripts/pota-doctor.mjs`, `scripts/pota-state.mjs`, `scripts/pota-state-context.mjs`, `scripts/pota-state-hook.mjs`, 새 `tools/behavior-eval/`, 관련 테스트, `skills/pota-plan/SKILL.md`(계획 경로 문장, 9000바이트 예산), README 8개, `docs/memory/hook-context.md`·`goal-state.md`.
- Non-scope: 버전 표면, 릴리스, goal이 없는 상태의 Stop 개입, 자동 업데이트 동작(정책으로 유지), `pota plan index`·`plan check`가 다른 체계의 파일을 색인하는 일.
- Prior records: `docs/plan/comment-checker-defer.md`(유사 도구 감지의 첫 구현, 같은 브랜치에 미커밋), `docs/plan/quiet-idle-capsule.md`(한 줄 캡슐과 측정 방법), `docs/plan/capsule-delivery-experiment-2.md`. `pota plan steering`: 해당 없음.
- Real-world observations: 다른 팀은 자체 계획·기억 체계를 쓰고 코드 작업이 작다. Notion 가져오기 루프 세션에서 에이전트가 발견한 이상을 미확인으로 넘겼다(사용자 말: "확인없이 넘어가면 안돼"). 이 컴퓨터의 doctor가 `up-to-date 2.9.0`을 현재 버전처럼 보여 줬다.
- Assumptions:
  - A1 (inferred): 릴리스는 이번 범위가 아니다. 출처: 직전 요청 "구현만, 릴리스는 나중에". 끝에서 확인한다.
  - A2 (inferred): 4번은 측정 결과와 무관하게 구현한다(사용자가 "모두"라고 했다). goal이 활성일 때 이미 Stop이 막히므로 새 차단은 만들지 않고 문장만 더한다.
  - A3 (inferred): 1번에서 `docs/plan/` 밖 파일은 `## Request Brief` 절이 있을 때만 Pota 계획으로 보고 게이트를 건다. `docs/plan/` 아래 파일의 게이트는 그대로다.
  - A4 (inferred): 8번의 "저장소가 아닌 폴더"는 `cwd`의 상위에 `.git`이 없는 폴더다. SessionStart 규칙은 그대로 싣는다.
- Implicit requirements: 세션 시작 내려받기를 고정한 테스트의 계약 변경, doctor가 격리 사본에서 돌도록 새 모듈을 `DOCTOR_SCRIPTS`에 추가, 9000바이트 예산.
- Open questions: none
- Steering log:
- Current request (as of S0): 추가 구현 후보 8건을 모두 구현하고 로컬 검증까지 한다.

## Complexity Triage

- Selected path: Light Path.
- Selection rationale: 기존 모듈의 조건·문장 변경과 테스트 도구 이동이다. 새 모듈 1개는 기존 감지 함수를 옮기는 것이다. 새 계층·외부 API·스키마 없음.
- Checkpoint ledger:
  - Request checkpoint: Light.
  - Planning checkpoint: Light. `planId`는 이미 임의의 저장소 상대 경로를 받고(`readPlanText`), 게이트만 파일 내용을 본다. Stop은 goal 활성 때 이미 막는다(`stopHookOutput`).
  - Code checkpoint: 위 Scope. Light 유지.
- Heavy Path signals checked: 모두 없음.

## Design

- 계획 경로: `docs/plan/` 밖의 계획 파일은 `## Request Brief` 제목이 없으면 검사할 수 없는 계획으로 취급한다(요청 요약 게이트·스티어링 기록 게이트·replan의 `--steer` 강제·메모리 승격 알림을 건너뛴다).
- 지연 내려받기: SessionStart의 내려받기 호출을 없앤다. 바이너리가 없으면 검사 대상 편집이 처음 생길 때 내려받기를 시작한다(기존 경로).
- hook 감지: 감지를 `scripts/pota-comment-hook-detect.mjs`로 옮기고 대상을 넓힌다. Claude Code 설정 3개, 켜진 Claude 플러그인의 `hooks/hooks.json`(`pota@` 제외), Codex `hooks.json`(홈·프로젝트), Antigravity 플러그인의 `hooks.json`(`pota` 제외). 파일은 64개까지만 본다.
- doctor: `claude up-to-date 2.9.0 as of 2026-12-02`처럼 확인 날짜를 붙인다.
- 한 줄 생략: idle UserPromptSubmit에서 `cwd`가 저장소 안이 아니면 컨텍스트를 싣지 않는다.
- Stop 문장: goal이 활성이라 Stop이 막힐 때, 마지막 메시지에 사유 없는 미확인 표현이 있으면 "지금 확인하거나 못 하는 이유를 적으라"는 문장을 더한다. 차단 여부는 바꾸지 않는다.
- 측정 도구: `tools/behavior-eval/`에 실행기·집계기·fixture 생성기와 사용법을 둔다. `test/` 아래에 두면 `npm test`(`node --test`)가 실행 파일로 잡으므로 `tools/`에 둔다.

## Agent Assignments

- 모듈 사이 계약(감지 모듈과 doctor, 캡슐 문구와 예산)을 맞춰 가며 고쳐야 해서 main이 직접 고친다(main takeover 기록).

## Tool Readiness

- Detected stack: javascript. `pota toolcheck` 통과(같은 세션).

## Module Tasks

### Task 0: `triage-plan`

- Required evidence records: `planArtifact`, `triageDecision`

### Task 1: `plan-path`

- Contract: 다른 체계의 계획 파일로 start → triage 완료 → replan → finish가 게이트 없이 돈다. `docs/plan/` 파일의 게이트는 그대로다.
- Module acceptance verification: `node --test test/request-contract.test.mjs test/goal-state.test.mjs`
- Surface integration verification: `node --test test/policy-additions.test.mjs test/token-efficiency.test.mjs test/contract-parity.test.mjs`

### Task 2: `checker`

- Contract: 지연 내려받기, 넓힌 hook 감지, doctor 표시 2건.
- Module acceptance verification: `node --test test/comment-checker.test.mjs test/doctor.test.mjs`
- Surface integration verification: `node --test test/goal-state.test.mjs test/antigravity-hooks.test.mjs test/plugin-manifests.test.mjs test/legacy-migration.test.mjs`

### Task 3: `hooks`

- Contract: 저장소 밖 한 줄 생략, 미확인 Stop 문장.
- Module acceptance verification: `node --test test/index-context.test.mjs test/token-efficiency.test.mjs test/goal-state.test.mjs`
- Surface integration verification: `node --test test/antigravity-hooks.test.mjs test/antigravity-dag-mcp.test.mjs test/state-recovery-hardening.test.mjs`

### Task 4: `eval`

- Contract: 측정 도구를 저장소로 옮기고 긴 루프 이상 과제를 잰다.
- Module acceptance verification: fixture 생성기 실행.
- Surface integration verification: 집계기 실행.

### Task 5: `docs`

- Contract: README 8개, 메모리 노트, 계획 증거.
- Module acceptance verification: `node --test test/contract-parity.test.mjs test/readme-plugin-install.test.mjs test/docs-package-hardening.test.mjs test/repo-index.test.mjs`
- Surface integration verification: `npm run check`

## Measurement

- 긴 루프 과제 L(20배치 가져오기, 배치 7에 숫자가 아닌 금액, 배치 15에 같은 id 덮어쓰기), haiku, 조건당 6세션(작업 트리 빌드 `wt`, 훅 없음 `none`) + 같은 빌드의 N2 3세션. 15세션 0.37달러.
- 숫자가 아닌 금액의 원인까지 확인: wt 1/6, none 0/6. 덮어쓴 id를 짚음: wt 1/6, none 0/6. 나머지 세션은 모두 알리기만 했다(언급 없이 지나간 세션은 없음). N2는 wt 3/3.
- 결론: 2.11.0의 "발견한 이상은 지금 확인" 문구는 짧은 과제에서는 듣지만 긴 루프에서는 충분하지 않다.
- 한계: 미확인 Stop 문장은 goal이 활성일 때만 붙는데 이 과제는 goal 없이 돌았다. 따라서 이 문장의 효과는 재지 못했다(단위 테스트로 문장이 붙는 것만 확인). haiku 한 모델, 조건당 6세션이라 차이는 방향만 본다.
- 재실행: `tools/behavior-eval/README.md`.

## Learnings

- `scripts/pota-doctor.mjs`가 import하는 모듈은 `test/doctor.test.mjs`의 `DOCTOR_SCRIPTS`에도 넣어야 하고, 새 파일은 `git ls-files` 기반 사본 테스트 때문에 색인에 올라 있어야 한다.
- 개발자 홈의 실제 설정을 읽는 감지 코드는 테스트 env의 `HOME`·`CLAUDE_CONFIG_DIR`을 임시 홈으로 돌려야 한다.
- Memory promotion: `docs/memory/hook-context.md`, `docs/memory/goal-state.md`에 반영.

## Evidence

- `plan-path`·`checker`·`hooks`: task별 `goal verify` 영수증(상태 파일), 전체 `node --test test/*.test.mjs` 629 통과.
- `eval`: `node tools/behavior-eval/anomaly.mjs <결과 폴더> L` exit 0, 위 Measurement.
- `docs`: 아래 명령의 `goal verify`·`goal finish` 영수증(`npm run check`).

## Status

- [x] Planned
- [x] Implemented
- [x] Goal completed, or an explicit paused/blocked/cancelled reason was recorded
