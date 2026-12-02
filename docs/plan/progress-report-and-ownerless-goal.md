# 계획: 소유자 없는 goal의 종료 차단, 요청 항목 축소 고지, 중간·완료 보고, Pota 2.10.0 릴리스

## Plan Phase

- Initial: decision-complete for `triage-plan`; not implementation-ready.
- Finalized: decision-complete for implementation after planned triage.
- Codex UI synchronization: Claude Code 세션이라 `update_plan`·`create_goal`은 없음. 호스트 task 목록(`update_plan`)에 같은 순서로 반영함.

## Goal

과거 세션에서 같은 요청을 다시 하게 만든 하네스 결함 두 가지를 고치고, DAG를 볼 수 없는 환경에서도 지금 어느 단계인지와 무엇이 끝났는지를 사용자가 알 수 있게 한다. UI가 만들어지면 다음 단계로 넘어가기 전에 그 UI를 보여 준다.

- Goal ID: `goal-progress-report-and-ownerless-goal`
- Plan ID: `plan-progress-report-and-ownerless-goal`
- Runtime resources: 설치된 Pota 버전이 해석하는 `pota://` 리소스.
- Completion criteria (advisory): `npm run check` 통과, 2.10.0을 dev·main에 반영, 태그 `v2.10.0`.
- Required goal evidence: `finalReview`
- Terminal state: `completed`, `paused`, `blocked`, `cancelled`.

## Request Brief

- Original request: "이 하네스의 결함을 찾아서 수정하는게 먼저인 것 같은데, 같은 요청을 다시 한 경우가 자주 있었거든?" / "이거 이외에 중간 보고 단계 즉, dag를 보지 못하는 환경에서 현재 어느 시점을 작업하는지 보고하는 부분이 추가되면 좋아. 작업이 완료되었을 때 AI만 완료체크를 하고 어떤 부분이 완료되었는지 보고 안하는 문제가 있었어. UI가 만들어졌다면 해당 UI를 보여줘야 하는데, 그렇지 않고 넘어가게 되면 잘못된 방향으로 끝까지 가버릴 위험이 있어. 이것까지 포함해서 고쳐서 릴리스까지 해야해."
- Interpreted outcome: (1) 소유 세션이 없는 goal이 무관한 세션의 종료를 막지 않는다. (2) 사용자가 명시한 항목을 빼거나 좁힐 때는 작업 전에 알린다. (3) task를 시작·완료할 때 현재 위치와 끝난 내용을 사용자에게 보고한다. (4) UI를 만들거나 바꾼 task는 다음으로 넘어가기 전에 그 UI를 보여 준다. 이 넷을 2.10.0으로 릴리스한다.
- End state: `main` 병합과 태그 `v2.10.0`.
- Scope: goal 소유권 판정과 `goal start`의 세션 기본값, `pota-plan`·`pota-work` 스킬과 참조 문서의 보고·축소 고지·UI 시연 문구, 세 호스트 agent 본문 중 해당 부분, 관련 테스트, 버전 표면 4곳, 메모리 노트.
- Non-scope: 녹화 세션 재생 테스트(앞선 상담에서 다룬 2번 지표), 새 hook 항목 추가(Codex 재승인 필요), npm 게시.
- Prior records: `docs/plan/defect-triage-exits.md`(foreign 캡슐 완화, 2.6.0), `docs/plan/end-state-delivery.md`(끝 지점까지 가기, 2.6.4), `docs/plan/request-brief-steering.md`(요청 계약). `docs/memory/release-process.md`(2.x는 main 병합이 배포, npm 게시 없음). 반복 후속: 기능 계획마다 dev → main 병합과 태그가 따라왔다.
- Real-world observations: 2026-11-13 ~ 11-30 세션 기록 14개. 11-25 세션에서 `ownerSessionId`가 `null`인 데모 goal 때문에 Stop 훅이 8번 막았고 사용자가 "데모 goal은 취소해"라고 할 때까지 네 턴이 반복됐다. 11-26 세션에서 "적합한 것들을 모두 구현"에서 "실패한 task의 DAG 재배정"을 빼고 릴리스한 뒤 마지막 보고에서 알려 "실패한 task의 DAG 재배정도 구현해야지!"가 나왔다. 사용자 관찰: 완료 체크만 하고 무엇이 끝났는지 보고하지 않는 경우와, UI를 만들고도 보여 주지 않고 넘어가는 경우가 있었다.
- Verification split:
  - Machine-verifiable: 소유권 판정 단위 테스트, 문구가 각 표면에 있는지 보는 테스트, 문자·바이트 예산 테스트, `npm run check`.
  - Human-judged: none(문구의 실제 효과는 릴리스 뒤 세션에서만 관찰 가능하며 이번 범위에서 확인하지 못한 것으로 보고한다).
- Assumptions:
  - A1 (confirmed): 릴리스 포함. 출처: "고쳐서 릴리스까지 해야해".
  - A2 (evidence): 릴리스는 dev PR 병합 → main PR 병합 → 태그다. 출처: `docs/memory/release-process.md` 절차 2~4.
  - A3 (inferred): 이 컴퓨터의 설치본 교체는 하지 않는다. 출처: `release-process.md` 절차 6 "사용자가 요청한 경우에만".
  - A4 (inferred): 새 정책이 들어가므로 2.10.0이다(2.9.1이 아님).
  - A5 (inferred): UI를 보여 준 뒤 그 UI 위에 쌓는 다음 task는 사용자 확인을 기다린다(기존 `approvalGate` 사용). 뒤에 쌓는 task가 없으면 보여 주고 계속한다. 출처: "그렇지 않고 넘어가게 되면 잘못된 방향으로 끝까지 가버릴 위험".
  - A6 (evidence): CLI는 Claude Code에서만 세션 ID를 안다(`hostSessionId`가 `CLAUDE_CODE_SESSION_ID`만 읽음). 11-25 데모 goal은 Claude 세션 기록에 `goal start`가 없어 다른 호스트나 터미널에서 만든 것이다. 따라서 `goal start` 기본값만으로는 부족하고 Stop 쪽 처리도 필요하다.
- Implicit requirements: 버전 표면 4곳과 `test/contract-parity.test.mjs` 기대값, 정책 문구를 싣는 모든 표면(`docs/memory/policy-surfaces.md`), 바이트·문자 예산, 메모리 노트 갱신, `main` → `dev` 역병합(`release-process.md` 절차 7).
- Open questions: none
- Steering log:
- Current request (as of S0): 소유자 없는 goal의 종료 차단과 요청 항목 축소 문제를 고치고, 중간·완료 보고와 UI 시연 규칙을 더해 2.10.0으로 main 병합과 태그까지 간다.

## Whole Work

- Outcome: 위 Interpreted outcome.
- Design decisions:
  - D1 `goal start` 소유자 기본값: `--session`이 없으면 `hostSessionId(env)`를 소유자로 쓴다. 값이 없으면 지금처럼 소유자 없이 시작한다.
  - D2 소유자 없는 goal의 Stop: main `stop` 이벤트에서 goal에 소유자가 없고 payload에 `session_id`가 있으면, 같은 세션을 같은 goal revision에서는 한 번만 막는다. 막을 때 reason 끝에 `goal claim --session <id>` 안내와 "무관한 요청이면 goal을 그대로 두고 턴을 끝내라"는 문장을 붙인다. 이미 한 번 막은 세션·revision이면 통과시킨다. 소유자가 있는 goal, `session_id`가 없는 payload, `subagent-stop`은 지금과 같다. 기록은 기존 stop guard의 `scopes`에 `unowned:<sessionId>` 키로 둔다(새 파일 없음).
  - D3 CLI 진행 줄: `goal task`로 task가 `active`나 `completed`가 되거나 `goal finish`가 성공하면 `--quiet`일 때 stdout에 한 줄을 낸다(`--quiet`가 아니면 내지 않는다, L2). 형식은 `Pota progress: <완료 수>/<전체> done. <Started|Completed> <id> (<title>). Next: <id> (<title>)|none.` 뒤에 사용자에게 지금 알리라는 문장을 붙이고, `completed`에는 UI를 만들었거나 바꿨으면 보여 주라는 문장을 더한다. 320자 이하이고 title은 40자로 자른다. `goal start --quiet`는 지금처럼 아무것도 내지 않는다. 스킬을 읽지 않아도 전이 시점에 닿게 하려는 것이다(2.6.3 Learnings: 스킬 안 문구는 읽지 않으면 닿지 않는다).
  - D4 문구: 정본은 `skills/pota-work/verification.md`의 새 절 `## Progress Reports`와 `skills/pota-plan/request-brief.md` `## Gaps in the request`의 새 bullet이다. 파생은 `skills/pota-plan/planning-rules.md` bullet 1개(UI task 뒤 `approvalGate`), `skills/pota-work/SKILL.md` Reference Files 줄, `templates/work-plan.md` `Non-scope` placeholder, README 8개 bullet 1개다.
- Affected surfaces: `scripts/pota-goal-cli.mjs`, `scripts/pota-state.mjs`, `scripts/pota-state-hook.mjs` 또는 `scripts/pota-goal-policy.mjs`, 위 문구 표면, 테스트, 버전 표면 4곳, `docs/memory/{goal-state,hook-context,policy-surfaces}.md`.
- Task classification: 코드(D1~D3)와 문구(D4)는 쓰는 파일이 겹치지 않아 병렬로 한다. 그 뒤 버전·메모리·전체 검사, 마지막에 릴리스.

## Memory Inputs

- `MEMORY.md`
- `docs/memory/goal-state.md`, `docs/memory/hook-context.md`, `docs/memory/policy-surfaces.md`, `docs/memory/release-process.md`
- Related completed plans: `docs/plan/defect-triage-exits.md`, `docs/plan/end-state-delivery.md`, `docs/plan/triage-in-capsule.md`

## Model Guidance

- Applied model family: Claude. `pota://docs/model-guidance/README.md`, `pota://docs/model-guidance/claude.md`.
- User-visible response and artifact locale: ko.

## Reasoning Effort Profile

- Light Path: 구현 `sonnet`·`medium`. 계획과 최종 검토는 main이 한다(Heavy task가 없어 main 모델 게이트 대상 아님).

## Complexity Triage

- Selected path: Light Path.
- Selection rationale: 기존 CLI·hook 계층 안의 조건 추가와 출력 한 줄, 문구 변경이다. 새 디렉터리·모듈·도메인 모델이 없다.
- Checkpoint ledger:
  - Request checkpoint: Light(잠정).
  - Planning checkpoint: Light 확정. 소유권은 goal 상태의 세션 표시이며 인증·권한 세션이 아니다. stop guard는 기존 파일에 키 하나를 더한다.
  - Code checkpoint: Light. `scripts/pota-state.mjs` stop 분기, `scripts/pota-goal-cli.mjs` `start`·`task`·`finish`, `test/token-efficiency.test.mjs` quiet 테스트(`goal start --quiet`의 stdout이 비어야 함)를 확인했다.
- Heavy Path signals checked: 새 디렉터리/모듈 없음, 새 도메인 모델 없음, 보안·인증 없음, 외부 API 없음, DB 없음, 동시성은 기존 stop guard 읽기·쓰기 재사용, 다중 도메인 리팩터 없음, 명시적 extra-care 없음.

## Agent Assignments

| Task | Agent | Route | model | dispatch effort |
| --- | --- | --- | --- | --- |
| `code-owner-progress` | `pota:worker` | `light` | `sonnet` | `medium` |
| `policy-text` | `pota:worker` | `light` | `sonnet` | `medium` |
| `release-prep` | main | `light` | main | - |
| `deliver` | main | `light` | main | - |

## Tool Readiness

- Detected stack: javascript, typescript. `pota toolcheck` 통과(node, npm, typescript-language-server, tsc).
- Missing tools: none. Install approval: not needed.

## Execution Guardrails

- Test contract first. 기존 테스트의 기대값은 계약이 바뀌는 곳만 고친다: `--quiet`에서 `goal task` 전이와 `goal finish`가 진행 줄을 내는 것이 계약 변경이다. `goal start --quiet`의 빈 stdout은 유지한다.
- 예산: `skills/pota-work/SKILL.md` 9000바이트(현재 8934), `skills/pota-plan/SKILL.md`는 고치지 않는다(8998). hook 캡슐 문구는 고치지 않는다.
- Dry-run: 병합 전 `npm run check`. 외부 상태 변경은 PR 병합과 태그뿐이며 CI 통과 head를 고정해 병합한다.

## Module Tasks

### Task 0: planned triage and plan finalization

- Task ID: `triage-plan`
- Required evidence records: `planArtifact`, `triageDecision`

### Task 1: 소유자 기본값, 소유자 없는 goal의 Stop, CLI 진행 줄

- Task ID: `code-owner-progress`
- Requested model: `sonnet` / Requested reasoning effort: `medium`
- Contract: D1, D2, D3.
- Write scope: `scripts`, `test/unowned-goal.test.mjs`, `test/progress-line.test.mjs`, `test/goal-state.test.mjs`, `test/token-efficiency.test.mjs`
- Module acceptance verification: `node --test test/unowned-goal.test.mjs test/progress-line.test.mjs`
- Surface integration verification: `node --test test/goal-state.test.mjs test/token-efficiency.test.mjs test/claim-receipt.test.mjs test/antigravity-hooks.test.mjs test/goal-dag.test.mjs`
- Required evidence records: `moduleAcceptance`, `surfaceIntegration`

### Task 2: 보고·축소 고지·UI 시연 문구

- Task ID: `policy-text`
- Requested model: `sonnet` / Requested reasoning effort: `medium`
- Contract: D4.
- Write scope: `skills`, `templates`, `README.md`, `README.ko.md`, `README.ja.md`, `README.zh.md`, `README.es.md`, `README.fr.md`, `README.de.md`, `README.pt.md`, `test/policy-additions.test.mjs`
- Module acceptance verification: `node --test test/policy-additions.test.mjs`
- Surface integration verification: `node --test test/token-efficiency.test.mjs test/contract-parity.test.mjs test/docs-package-hardening.test.mjs test/host-roles.test.mjs test/plugin-manifests.test.mjs`
- Required evidence records: `moduleAcceptance`, `surfaceIntegration`

### Task 3: 버전 2.10.0, 메모리 노트, 전체 검사

- Task ID: `release-prep`
- Depends on: `code-owner-progress`, `policy-text`
- Contract: 버전 표면 4곳과 `test/contract-parity.test.mjs` 기대값을 2.10.0으로, `docs/memory/{goal-state,hook-context,policy-surfaces}.md` 갱신, diff 검토.
- Module acceptance verification: `node --test test/contract-parity.test.mjs test/plugin-manifests.test.mjs test/repo-index.test.mjs`
- Surface integration verification: `npm run check`
- Required evidence records: `moduleAcceptance`, `surfaceIntegration`

### Task 4: main 병합과 태그 `v2.10.0`

- Task ID: `deliver`
- Depends on: `release-prep`
- Required evidence records: `endState`

## Learnings

- L1 (policy-text): `skills/pota-work/SKILL.md` Reference Files 줄의 `waiting on CI, end state and closing` 구절은 `test/policy-additions.test.mjs`가 고정한다. 새 항목은 그 뒤에 붙였다. 파일은 8984바이트(여유 16).
- L2 (code-owner-progress): 진행 줄을 `--quiet`가 아닐 때 stderr로 내면 stderr가 비어 있음을 단정하는 기존 테스트 6개(`goal-history`, `request-brief`, `model-ceiling`, `main-model-gate`)가 깨진다. stderr는 경고 전용으로 두고 `--quiet`의 stdout에만 낸다(main이 worker 결과를 좁힘).
- L3 (code-owner-progress): 소유자 없는 goal에 `session_id`를 보내 `stop_hook_active` 반복을 검사하던 `test/goal-state.test.mjs` 테스트 2개는 fixture를 소유자 있는 goal로 바꿨다(기대값은 그대로).

## Evidence

- Tool readiness: `pota toolcheck` 통과.
- Tests: `node --test` 615개 통과(구현 뒤). 새 테스트: `test/unowned-goal.test.mjs` 6개, `test/progress-line.test.mjs` 4개, `test/policy-additions.test.mjs` 1개.
- Module acceptance / Surface integration: task별 `goal verify` exit 0.
- Effective model: `code-owner-progress`, `policy-text` 모두 `sonnet (claude-sonnet-5-5)`, effort `medium`(host option).
- Main takeover: 진행 줄의 출력 채널을 `--quiet` stdout으로 좁히는 2줄 수정과 그 테스트 1개는 main이 직접 고쳤다.
- Memory promotion: `docs/memory/goal-state.md`, `docs/memory/policy-surfaces.md`.
- Rule candidates: none
- 확인하지 못한 것: 실제 세션에서 에이전트가 진행 줄을 사용자에게 전달하는지, UI 시연 규칙이 지켜지는지. Codex·Antigravity 실제 세션의 소유자 없는 goal 동작.

## Status

- [x] Planned
- [x] Implemented
- [x] Reviewed
- [x] Goal completed (릴리스 증거는 `deliver` task의 `endState`와 dev·main PR에 있다)
