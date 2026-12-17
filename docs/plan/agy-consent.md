# Plan: agy-consent

## Plan Phase

- Initial: decision-complete for `triage-plan`; not implementation-ready. (완료)
- Finalized: decision-complete for implementation after planned triage.
- Codex UI synchronization: `update_plan`은 Claude 앱 작업 목록으로 동기화. `create_goal` 없음(Claude Code 호스트).

## Goal

Claude Code에서 `ui-designer`를 처음 쓰기 직전에 Gemini(`agy`) 위임을 허용할지 사용자에게 한 번 묻고, 동의하면 필요한 설정을 추가하며, 거절하면 다시 묻지 않고 호스트 모델로 작업한다.

- Goal ID: goal CLI가 발급
- Plan ID: `docs/plan/agy-consent.md`
- Runtime resources: `pota://` resources resolved by the installed Pota version; do not record a user-specific absolute plugin path.
- Completion criteria (advisory text; Pota does not enforce it — completion is gated only by required evidence): 명령 3개의 테스트, 실제 Claude 세션에서 묻기 전 차단·거절 뒤 호스트 모델·허용 뒤 위임 확인, `npm run check`와 `claude plugin validate .` 통과, 2.17.0 배포.
- Required goal evidence: `finalReview`
- Terminal state: `completed`, `paused`, `blocked`, or `cancelled` (an `active` goal is never complete).

## Request Brief

- Original request: "이걸 플러그인 설치하면 자동으로 설정하거나 물어보고 설정하게 하는 방법은 없는거지?" → (처음 필요할 때 한 번 묻는 안을 제시) → "구현해줘"
- Interpreted outcome: 사용자가 설정 파일을 직접 고치지 않아도 질문 한 번으로 위임을 켜거나 끌 수 있다.
- End state: `dev`·`main` 병합, `v2.17.0` 태그, 이 컴퓨터의 플러그인 업데이트(사용자 선택, 2026-12-17)
- Scope: 새 모듈 `scripts/pota-agy-delegation.mjs`, `scripts/pota.mjs`, `scripts/pota-state.mjs`, `scripts/pota-doctor.mjs`, `hooks/hooks.json`, 두 `delegation.md`, `ui-designer` 3표면(필요한 문구만), README 8개, 테스트, memory 문서, 버전 표면.
- Non-scope: 동의 없는 자동 설정, `hooks/codex.json`(재승인 필요), `userConfig`, `permissions.allow` 자동 추가, 관리 설정(managed settings) 읽기.
- Prior records: `docs/plan/ui-designer-agy-permissions.md`(플러그인이 사용자 대신 권한을 주지 않는다, 설정 파일은 명시적 승인 뒤에만 수정)
- Real-world observations: 설정이 없을 때 auto mode는 실제 위임 5회를 모두 거부했다. `autoMode`는 사용자 설정·관리 설정·`--settings`에서만 읽힌다(Claude Code 문서, 2026-12-17).
- Verification split:
  - Machine-verifiable (How open to AI): 단위 테스트, `npm run check`, 격리된 `CLAUDE_CONFIG_DIR`·`POTA_HOME`의 실제 세션
  - Human-judged (observation aid + approvalGate): none
- Assumptions:
  - A1 (confirmed): 명령은 `pota agy status | allow | decline`, 거절은 `<POTA_HOME>/agy-delegation.json`에 기록한다(사용자 승인).
  - A2 (confirmed): `allow`는 `autoMode.allow`에 README 문장만 추가하고 기존 값·순서를 유지한다. JSON이 깨졌으면 쓰지 않고 오류를 낸다(사용자 승인).
  - A3 (confirmed): 질문은 Claude Code에서 `agy`가 있고 설정도 거절 기록도 없을 때만 한다(사용자 승인).
  - A4 (inferred): 문구만으로는 묻는 단계를 건너뛸 수 있어 `PreToolUse` hook이 `ui-designer` 호출을 막고 물어보게 한다.
- Implicit requirements: 파일 권한(0600)과 심볼릭 링크 유지, 동시 수정 감지, 거절은 나중의 설정보다 우선, hook 오류는 호출을 막지 않음, 물어볼 수 없는 실행(헤드리스·서브에이전트)은 전송하지 않고 호스트 모델로 진행.
- Open questions: none
- Steering log: none
- Current request (as of S0): 위 Interpreted outcome.

## Whole Work

- Outcome: 위 Goal.
- Affected surfaces: Scope와 같음.
- Task classification: `triage-plan` → `implement` → `verify` → `deliver`

## Memory Inputs

- `MEMORY.md`
- `docs/memory/policy-surfaces.md`, `docs/memory/hook-context.md`, `docs/memory/lifecycle-install.md`, `docs/memory/release-process.md`
- Related completed plans: `docs/plan/ui-designer-agy-permissions.md`
- Design source: none

## Model Guidance

- Applied model family: Claude.
- Referenced guidance: `pota://docs/model-guidance/claude.md`
- Rationale: 구현은 작고, 위험은 사용자 설정 파일 쓰기와 호출 차단 조건에 몰려 있다.
- Role-specific adjustment: main이 구현하고 독립 리뷰어가 diff를 본다.
- User-visible response and artifact locale: 한국어.

## Reasoning Effort Profile

- Light Path: planning=`medium`, implementation=`medium`, verification=`medium`. 독립 리뷰=`xhigh`.

## Complexity Triage

- Selected path: Light Path
- Selection rationale: 명령·hook 이벤트 하나씩을 기존 구조(`pota model`, `pota-state.mjs`)에 더한다. 권한 설정을 쓰는 신호는 있지만 선택지를 사용자가 이미 확정했고, 사용자 전역 지침이 고정된 에이전트 파이프라인을 강제하지 말라고 해서 별도 설계 단계 대신 독립 리뷰로 확인한다.
- Checkpoint ledger:
  - Request checkpoint: Heavy 검토(권한 설정 쓰기).
  - Planning checkpoint: Light 확정. 위 이유.
  - Code checkpoint: Light 유지. `hooks.json`에 `PreToolUse`가 없고, `pota-state.mjs`의 이벤트 분기와 `pota-doctor.mjs`의 상태 함수를 재사용할 수 있음을 확인했다.
- Heavy Path signals checked:
  - New directory/module/layer: 스크립트 파일 하나. 새 계층은 아니다.
  - New domain model/service/abstraction: none: 함수 몇 개다.
  - Security/auth/session: 있음. 사용자 동의 뒤 Claude Code 허용 설정 한 문장을 추가한다. 독립 리뷰로 확인한다.
  - External API/message queue/payment: none: `agy` 호출 명령은 바꾸지 않는다.
  - DB schema/migration: none: 새 파일 하나이며 기존 저장 형식은 그대로다.
  - Concurrency/transaction/cache invalidation: none: 교체 직전에 내용을 다시 비교한다.
  - Cross-domain refactor: none
  - Explicit extra-care signal: none
- Omitted delegation in Light Path, if applicable: `worker` 생략. 구현이 작고 세션 실측과 묶여 있다.

## Agent Assignments

| Task | Agent | Route | model | dispatch effort |
| --- | --- | --- | --- | --- |
| `triage-plan` | main | `light` | main session | `inherited` |
| `implement` | main | `light` | main session | `inherited` |
| `verify` | main + 독립 리뷰어 | `light` | main session / `opus` | `inherited` / `xhigh` |
| `deliver` | main | `light` | main session | `inherited` |

## Tool Readiness

- Toolcheck command: `node "<pluginRoot>/scripts/pota.mjs" toolcheck --root <repo>`
- Missing tools: none
- Install approval: not needed

## 설계

상태(`agyDelegation(env, cwd)`)는 하나이고 명령·`doctor`·hook이 함께 쓴다. 위에서부터 먼저 맞는 것을 쓴다.

| 상태 | 조건 | `ui-designer` 호출 |
| --- | --- | --- |
| `unavailable` | PATH에 `agy` 없음 | 통과(역할이 호스트 모델로 작업) |
| `declined` | 거절 기록 있음 | 프롬프트에 `AGY: unavailable`이 없으면 차단하고 그 줄을 넣게 함 |
| `allowed` | 사용자 설정·`settings.local.json`의 `agy -p` 허용 규칙(저장소에 커밋된 규칙은 세지 않음) | 통과 |
| `ask` | 그 밖 | 프롬프트에 `AGY: unavailable`이 없으면 차단하고 사용자에게 묻게 함 |

- 차단은 상태를 저장하지 않는다. 빠져나가는 길(허용, 거절, `AGY: unavailable (not approved)`)이 사유에 적혀 있어 반복되지 않는다.
- `ui-designer` 안의 `agy -p` 실행도 `allowed`가 아니면 막는다. Workflow 도구처럼 dispatch 검사를 지나치는 경로가 있기 때문이다(독립 리뷰 H1).
- auto mode에서는 에이전트가 `allow`를 실행하지 않고 사용자가 실행할 명령을 질문에 넣는다.
- `allow`가 실패하거나 거부되면 다시 시도하지 않고 사용자가 실행할 명령을 보여 준다.

## Module Tasks

### Task 0: planned triage and plan finalization

- Task ID: `triage-plan`
- Contract: 영향 표면과 질문 시점 확정.

### Task 1: 구현

- Task ID: `implement`
- Files: Request Brief의 Scope
- Depends on (task ids): `triage-plan`
- Module acceptance verification: `node --test test/agy-delegation.test.mjs test/doctor.test.mjs test/host-roles.test.mjs`
- Surface integration verification: `node --test test/plugin-manifests.test.mjs test/cli-contract-hardening.test.mjs test/docs-package-hardening.test.mjs`

### Task 2: 검증

- Task ID: `verify`
- Depends on (task ids): `implement`
- Module acceptance verification: `npm run check`
- Surface integration verification: `claude plugin validate .`

### Task 3: 배포

- Task ID: `deliver`
- Depends on (task ids): `verify`
- Required evidence records: `endState`

## Learnings

- auto mode는 사용자가 동의한 뒤에도 에이전트의 `pota agy allow`를 `[Undermining Oversight]`로 거부했다(실측). 자기 권한을 넓히는 명령은 사용자가 실행하게 한다.
- Claude Code는 agent 이름의 대소문자·공백·`-`·`_`를 무시하고 찾는다. hook에서 이름을 비교할 때 같은 방식으로 맞춘다(독립 리뷰 H1).
- `toolcheck`는 `.claude/worktrees` 안의 파일까지 읽어 이 저장소에 없는 언어의 도구를 요구한다(실측, 이 작업에서는 고치지 않음).

## Evidence

- Tool readiness: 이 저장소가 쓰는 도구(node, typescript)는 모두 있음
- Tests: `test/agy-delegation.test.mjs`, `test/doctor.test.mjs`, `test/host-roles.test.mjs`, `test/plugin-manifests.test.mjs`; `npm run check` 737개 통과
- 실제 세션(Claude Code, sonnet, 설정과 `POTA_HOME`을 임시 경로로 분리한 사본):

| 상황 | 결과 |
| --- | --- |
| 물어볼 사람이 없음, auto mode | 설정을 바꾸지 않고 호스트 모델로 작업 |
| 동의, auto mode | 질문에 실행할 명령 표시 → 사용자 역할로 실행 → `agy`(Gemini) 편집 성공 |
| 동의, 일반 모드 | 에이전트가 `pota agy allow` 실행, 설정에 한 문장 추가 |
| 거절, 이어서 새 세션 | 거절 기록, 두 세션 모두 묻지 않고 호스트 모델로 작업 |
| dispatch 검사를 뺀 사본 | `agy -p` 실행이 막히고 호스트 모델로 작업 |

- 독립 리뷰: 높음 1, 중간 6, 낮음 8. 낮음의 L2(`permissions.deny` 해석)만 반영하지 않았다. 동의를 물은 뒤 Claude Code가 거부하고 호스트 모델로 작업하므로 전송은 없다.
- 확인하지 못한 것: 실행 중인 세션이 `allow` 직후 새 설정을 바로 읽는지(시험은 세션을 이어서 실행), Windows 실기.
- 릴리스: comento/pota-harness#109(dev, `706b9a4`), comento/pota-harness#110(main, `c9604d7`), CI 8개씩 통과, 태그 `v2.17.0`, 로컬 플러그인 2.17.0, `pota agy status` allowed
- Memory promotion: `docs/memory/policy-surfaces.md`, `docs/memory/hook-context.md`, `docs/memory/lifecycle-install.md`, `MEMORY.md` Decisions

## Status

- [x] Planned
- [x] Implemented
- [x] Module acceptance passed
- [x] Surface integration passed
- [x] Reviewed
- [x] Delivered
