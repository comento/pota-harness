# Plan: ui-designer-agy-permissions

## Plan Phase

- Initial: decision-complete for `triage-plan`; not implementation-ready. (완료)
- Finalized: decision-complete for implementation after planned triage.
- Codex UI synchronization: `update_plan`은 Claude 앱 작업 목록으로 동기화. `create_goal` 없음(Claude Code 호스트).

## Goal

Claude Code에서 `ui-designer`가 `agy`(Gemini)로 위임할 때 사용자가 한 번 승인한 범위 안에서 정상 동작하고, 동작할 수 없으면 원인을 정확히 남기고 호스트 모델로 fallback한다.

- Goal ID: goal CLI가 발급(아래 Evidence)
- Plan ID: `docs/plan/ui-designer-agy-permissions.md`
- Runtime resources: `pota://` resources resolved by the installed Pota version; do not record a user-specific absolute plugin path.
- Completion criteria (advisory text; Pota does not enforce it — completion is gated only by required evidence): 임시 저장소에서 새 명령으로 UI 파일 1개 편집, auto mode 설정 전후 기록, 종료 코드 0 거부·부분 수정 기준이 문서와 테스트에 있음, `npm run check`와 `claude plugin validate .` 통과.
- Required goal evidence: `finalReview`
- Terminal state: `completed`, `paused`, `blocked`, or `cancelled` (an `active` goal is never complete).

## Request Brief

- Original request: "pota-harness의 `ui-designer`가 Claude Code에서 `agy`(Gemini)로 위임할 때 권한 문제로 실패한다. 원인을 재현해 확인하고 수정해줘." (세부 요구 1~4, 하지 말 것, 완료 기준 포함)
- Interpreted outcome: `agy` 위임이 자동 거부 없이 끝나고, 실패는 종료 코드가 아니라 출력·`denied_actions`·diff로 판정하며, 필요한 사용자 설정을 안내한다.
- End state: local change (커밋·푸시·버전 범프·릴리스 없이 보고)
- Scope: `ui-designer` 3표면, `skills/pota-{plan,work}/delegation.md`, `scripts/pota-doctor.mjs`, README 8개, 관련 테스트, `docs/memory/policy-surfaces.md`, `MEMORY.md` Decisions, 이 계획과 `PLAN.md` 한 줄.
- Non-scope: `toolcheck` 변경(아래 결정), 사용자 전역 설정 변경, 버전 범프, Orca hook 수정.
- Prior records: `docs/plan/ui-designer-agent.md`(A3: `toolcheck`·`doctor` CLI 변경 없이 자체 preflight만), `docs/memory/policy-surfaces.md`.
- Real-world observations: 2026-12-17 auto mode에서 `ui-designer` 6개가 모두 실패(Claude Code 거부 1건, `agy` 자동 거부 5건, 종료 코드 0, 일부는 파일 수정 뒤 중단).
- Verification split:
  - Machine-verifiable (How open to AI): 집중 테스트, `npm run check`, `claude plugin validate .`, 임시 저장소의 실제 `agy`·`claude -p` 실행
  - Human-judged (observation aid + approvalGate): none
- Assumptions:
  - A1 (confirmed): `agy` 셸은 `ls`·`git ls-files`만 허용한다(S1).
  - A2 (confirmed): `agy` 자체 서브에이전트는 허용한다(S2).
  - A3 (confirmed): Orca hook 유무와 관계없이 동작해야 한다(S3).
  - A4 (evidence): `doctor`만 바꾸고 `toolcheck`는 바꾸지 않는다. 누락 도구가 있으면 종료 코드 1이 되는 `toolcheck`에 선택 기능을 넣으면 `agy`가 없는 사용자의 검사가 실패한다.
- Implicit requirements: 3표면 본문 동일, README 8개 같은 구조, `doctor`는 읽기 전용이고 새 줄은 실패를 만들지 않음, 민감 파일 내용은 전송하지 않음.
- Open questions: none
- Steering log:
  - S1 (correction): "agy로 파일 생성, 읽기, 조회 등 여러작업을 하기 때문에 command(*) 로 하는게 낫지 않을까?" -> 실측 비교를 제시했고 사용자가 "목록 조회만 허용"을 골랐다.
  - S2 (addition): "agy가 자체 서브에이전트를 띄우는건 허용해야해" -> 프롬프트와 설정에서 서브에이전트를 금지하지 않는다.
  - S3 (addition): "Orca hook이 있든 없든 정상동작해야해" -> 서브에이전트가 거부되면 같은 `agy` 대화를 한 번 이어서 끝낸다.
- Current request (as of S3): `ui-designer`의 `agy` 위임을 목록 조회만 허용한 세션 전용 설정으로 실행한다. `agy` 서브에이전트는 허용하고, 전역 hook 때문에 거부되면 이어서 마무리한다. 실패는 원문 사유와 함께 fallback하고, Claude Code 쪽에 필요한 최소 설정을 README와 `doctor`로 안내한다. 커밋·릴리스는 하지 않는다.

## Whole Work

- Outcome: 위 Goal.
- Affected surfaces: Request Brief의 Scope.
- Task classification: `triage-plan` → `implement` → `verify`

## Memory Inputs

- `MEMORY.md`
- `docs/memory/policy-surfaces.md`, `docs/memory/lifecycle-install.md`(`pota doctor` 절)
- Related completed plans: `docs/plan/ui-designer-agent.md`
- Design source: none

## Model Guidance

- Applied model family: Claude.
- Referenced guidance: `pota://docs/model-guidance/claude.md`
- Rationale: 정책 문구와 작은 진단 한 줄이며, 문구가 실측 결과에 직접 의존한다.
- Role-specific adjustment: main이 실험과 편집을 함께 맡는다.
- User-visible response and artifact locale: 한국어.

## Reasoning Effort Profile

- Light Path: planning=`medium`, implementation=`medium`, verification=`medium`.

## Complexity Triage

- Selected path: Light Path
- Selection rationale: 기존 역할 문서·위임 규칙·`doctor` 안의 변경이다.
- Checkpoint ledger:
  - Request checkpoint: Light(잠정).
  - Planning checkpoint: Light 확정. 실측으로 원인과 명령을 정했고 새 계층이 없다.
  - Code checkpoint: Light 확정. `doctor`의 보조 정보 줄 형식과 `test/doctor.test.mjs`의 복사본 구조를 확인했다.
- Heavy Path signals checked:
  - New directory/module/layer: none: `pota-doctor.mjs` 안에 함수 하나를 더한다.
  - New domain model/service/abstraction: none: 문구와 진단 한 줄이다.
  - Security/auth/session: none: Pota가 권한을 부여하거나 검사하지 않고, 사용자가 적용할 설정을 안내한다.
  - External API/message queue/payment: none: 이미 있는 `agy` 호출의 인자만 바꾼다.
  - DB schema/migration: none: 저장 형식 변경 없음.
  - Concurrency/transaction/cache invalidation: none: 병렬 dispatch 전 확인 순서만 바꾼다.
  - Cross-domain refactor: none
  - Explicit extra-care signal: none
- Omitted delegation in Light Path, if applicable: `worker` 생략. 문구가 대화 중 실측과 사용자 결정에 묶여 있어 넘기면 근거가 빠진다.

## Agent Assignments

| Task | Agent | Route | model | dispatch effort |
| --- | --- | --- | --- | --- |
| `triage-plan` | main | `light` | main session | `inherited` |
| `implement` | main | `light` | main session | `inherited` |
| `verify` | main | `light` | main session | `inherited` |

## Tool Readiness

- Detected stack: JavaScript, TypeScript
- Toolcheck command: `node "<pluginRoot>/scripts/pota.mjs" toolcheck --root <repo>`
- Missing tools: none
- Install approval: not needed

## 실측 결과 (`agy` 1.5.32, Claude Code 2.1.327, 2026-12-17, 임시 저장소)

### `agy`

| 조건 | 결과 |
| --- | --- |
| 기존 명령, 검증 명령을 요구한 프롬프트 | 종료 0, 빈 출력, `command` 자동 거부 |
| 편집 뒤 명령을 요구한 프롬프트 | 종료 0, 빈 출력, **파일은 이미 수정됨** |
| `--output-format json`에서 자동 거부 | `status: "SUCCESS"`, `response: ""`, `denied_actions: [{"action":"command",…}]` |
| 파일 읽기·편집·생성 | 셸 권한 없이 성공 |
| `allow: command(*)` | 읽기 금지한 `.env`가 `cat`으로 열리고 저장소 밖에 파일이 생김 |
| `deny` 규칙에 걸림 | 중단하지 않고 모델이 거부를 받아 계속 진행. `denied_actions`는 `null` |
| `read_file(**/*.key)` 같은 glob | 조용히 무시되고 읽힘. 파일·디렉터리 경로는 적용됨 |
| `allowNonWorkspaceAccess: false` | 저장소 밖 쓰기 거부 |
| `--settings`의 `permissions.allow` | 사용자 전역 `allow`를 상속하지 않음 |
| 새 명령으로 카드 편집 | 5회 중 5회 성공 |
| 서브에이전트 실행(`self`, `research`, `worker`, 새 정의) | 모두 거부. 전역 Orca `PreToolUse` hook이 모든 도구에 `{"decision":"ask"}`를 답하며, `agy` changelog에 따르면 이 경우 headless에서 거부된다. `custom(...)` 규칙으로 허용할 수 없음 |
| 거부된 대화를 `--conversation`으로 한 번 이어서 실행 | 3회 중 3회 완료 |

확인하지 못한 것: Orca hook이 없는 상태의 서브에이전트 실행. 빈 HOME에는 `agy` 로그인이 없고, 로그인 정보를 복사하거나 전역 hook을 바꾸지 않았다.

### Claude Code auto mode

조건마다 별도 저장소 사본에서 `claude -p --permission-mode auto --setting-sources project --settings <file> --plugin-dir <worktree>`로 `pota:ui-designer`를 한 번 실행했다(sonnet). 지시문에는 `agy`를 언급하지 않았다. 사용자 전역 설정은 바꾸지 않았다.

| 설정 | 호출 형태 | Gemini 편집 성공 |
| --- | --- | --- |
| 없음(적용 전) | 기존 본문 1회, 수정본 4회 | 0/5. 모두 `[Unsanctioned Communication]` 거부 뒤 호스트 모델로 fallback |
| `permissions.allow: ["Bash(agy -p *)"]` | `cd`·`git status`와 묶음 | 0/2. 같은 사유로 거부 |
| 같은 규칙 | `agy -p` 단독 | 5/5(2회는 `deny` 규칙 포함) |
| `autoMode.allow` | 묶음 1회 이상 포함 | 7/7 |
| `autoMode.environment` | 묶음 | 2/2 |
| 설정 없이 사용자 메시지에 승인 문장 | 묶음 | 1/2 |
| `autoMode.allow`, `agy`에 서브에이전트 사용을 지시 | 단독, 이어서 실행 1회 | 2/2(첫 실행은 `Subagent` 거부) |
| `autoMode`만, manual 모드 | 단독 | 0/1. `This command requires approval` |

- `Bash(agy *--dangerously-skip-permissions*)` `deny`는 `agy --help --dangerously-skip-permissions`를 거부했다.
- 내용 없는 시험 호출(`Reply with OK only.`)은 설정 없이도 3회 모두 허용됐다. 시험 호출로는 실제 위임의 허용 여부를 알 수 없다.
- 기존 본문에서 `autoMode`를 적용한 1회는 Claude Code를 통과했지만 `agy`가 `command`를 자동 거부했다.

## 설계 결정

- 세션 전용 `--settings`에 `ls`·`git ls-files`만 허용하고, 나머지 명령은 정규식 `deny` 두 개로 막는다. `allow`에 없는 명령은 실행 전체를 끝내지만 `deny`에 걸린 명령은 거부만 알리기 때문이다.
- `command(*)` 허용은 쓰지 않는다. 셸이 읽기 금지와 저장소 밖 쓰기 제한을 우회한다.
- `doctor`를 바꾼다. `docs/plan/ui-designer-agent.md`는 CLI 변경을 제외했지만, 필요한 조건이 설치·인증뿐 아니라 사용자 권한 설정이라서 에이전트 preflight만으로는 사용자에게 보이지 않는다.
- 병렬 작업은 첫 `ui-designer`를 먼저 보내고 그 결과를 나머지에 전달한다. Claude Code의 거부는 실제 위임을 해야 드러나서 `agy models`나 빈 시험 호출로는 알 수 없다.

## Module Tasks

### Task 0: planned triage and plan finalization

- Task ID: `triage-plan`
- Contract: 원인 재현, 명령 확정, 영향 표면 확정.

### Task 1: 구현

- Task ID: `implement`
- Files: Request Brief의 Scope
- Depends on (task ids): `triage-plan`
- Module acceptance verification: `node --test test/host-roles.test.mjs test/doctor.test.mjs`
- Surface integration verification: `node --test test/docs-package-hardening.test.mjs test/plugin-manifests.test.mjs test/token-efficiency.test.mjs`

### Task 2: 검증

- Task ID: `verify`
- Depends on (task ids): `implement`
- Module acceptance verification: `npm run check`
- Surface integration verification: `claude plugin validate .`

## Learnings

- L1 (triage-plan): `agy`의 `deny` 경로는 glob을 지원하지 않고 경고 없이 무시한다(실측).
- L2 (triage-plan): `agy` 자동 거부는 JSON에서도 `status: "SUCCESS"`다. `denied_actions`와 빈 `response`를 봐야 한다(실측).
- L3 (triage-plan): 사용자가 `agy` 명령을 메시지에 직접 적으면 auto mode가 설정 없이 허용한다. 설정 효과는 사용자가 `agy`를 언급하지 않은 위임으로 비교해야 한다(실측).

## Evidence

- Tool readiness: `toolcheck` 누락 없음
- Tests: `test/host-roles.test.mjs`(명령·판정 기준·README 예시·두 delegation 줄), `test/doctor.test.mjs`(`agy-delegation:`)
- Module acceptance / Surface integration: goal CLI 증거 기록
- Memory promotion: `docs/memory/policy-surfaces.md`, `docs/memory/lifecycle-install.md`, `MEMORY.md` Decisions
- Rule candidates: none

## Status

- [x] Planned
- [x] Implemented
- [x] Module acceptance passed
- [x] Surface integration passed
- [x] Reviewed
- [x] Goal completed
