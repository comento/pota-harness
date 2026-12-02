# 계획: 진행 보고에 로드맵·끝난 task의 증거·다음 task 싣기, Pota 2.10.1 릴리스

## Plan Phase

- Initial: decision-complete for `triage-plan`; not implementation-ready.
- Finalized: decision-complete for implementation after planned triage.
- Codex UI synchronization: Claude Code 세션이라 `update_plan`·`create_goal`은 없음. 호스트 task 목록에 같은 순서로 반영함.

## Goal

2.10.0의 `Pota progress:` 한 줄을, DAG 패널의 task 줄처럼 로드맵 전체와 끝난 task·그 증거·다음 task를 보여 주는 블록으로 바꾼다.

- Goal ID: `goal-progress-roadmap-evidence`
- Plan ID: `plan-progress-roadmap-evidence`
- Runtime resources: 설치된 Pota 버전이 해석하는 `pota://` 리소스.
- Completion criteria (advisory): `npm run check` 통과, 2.10.1을 dev·main에 반영, 태그 `v2.10.1`.
- Required goal evidence: `finalReview`
- Terminal state: `completed`, `paused`, `blocked`, `cancelled`.

## Request Brief

- Original request: (DAG 패널의 task 줄 스크린샷과 함께) "내가 기대한 중간 보고는 이 부분이 나오면 좋겠다는거야. 종료한거, 다음에 할거. 종료한 거에 대한 증거."
- Interpreted outcome: task가 시작·완료될 때와 goal이 끝날 때 CLI가 내는 진행 보고에 (1) ✓/▶/· 표시가 붙은 로드맵, (2) 끝난 task, (3) 그 task의 증거(검증 명령과 exit code), (4) 다음 task가 들어 있고, 정책 문구가 이 넷을 사용자에게 전달하라고 요구한다.
- End state: `main` 병합과 태그 `v2.10.1`.
- Scope: `scripts/pota-goal-cli.mjs`의 진행 줄 함수, `test/progress-line.test.mjs`, `skills/pota-work/verification.md` `## Progress Reports`, README 8개의 해당 bullet, `test/policy-additions.test.mjs`, 버전 표면 4곳, 메모리 노트.
- Non-scope: hook 캡슐 문구, DAG 패널 UI, `--quiet`가 아닐 때의 출력, 이 컴퓨터의 설치본 교체.
- Prior records: `docs/plan/progress-report-and-ownerless-goal.md`(2.10.0, 한 줄 형식과 `--quiet` 한정 이유 L2). `docs/memory/release-process.md`.
- Real-world observations: 사용자는 2.10.0 릴리스 직후 DAG 패널의 task 줄(✓ task → ✓ task → …) 스크린샷을 보여 주며, 중간 보고에 끝난 것·다음 할 것·끝난 것의 증거가 나와야 한다고 했다. 2.10.0의 줄은 완료 수와 task 이름만 있고 로드맵과 증거가 없다.
- Assumptions:
  - A1 (inferred): 직전 요청이 "고쳐서 릴리스까지"였고 이번은 그 결과의 정정이므로 같은 끝 지점(main 병합과 태그)까지 간다. 사용자에게 한 줄로 알린다.
  - A2 (inferred): "증거"는 그 task에 기록된 검증 receipt(종류, exit code, 명령)다. 출처: goal 상태의 `receipts`.
  - A3 (evidence): 출력은 `--quiet`의 stdout으로만 낸다. 출처: 2.10.0 계획 L2.
- Implicit requirements: 버전 표면 4곳과 `test/contract-parity.test.mjs`, `docs/memory/{goal-state,policy-surfaces}.md`, `main` → `dev` 맞추기.
- Open questions: none
- Steering log:
  - S1 (addition): "증거가 이미지면 그것도 첨부해서 보여주면 좋겠어" -> 증거 receipt에 파일(스크린샷 등)을 붙이는 `goal verify --artifact`를 더하고, 진행 블록이 그 경로를 싣고 이미지는 사용자에게 첨부해 보여 주라고 지시한다.
- Current request (as of S1): 진행 보고를 로드맵·끝난 task·증거·다음 task가 담긴 블록으로 바꾸고, 증거에 이미지 파일이 있으면 경로를 싣고 첨부해 보여 주게 하여 2.10.1로 main 병합과 태그까지 간다.

## Whole Work

- Design:
  - 블록 형식(`--quiet` stdout, 여러 줄). 완료 시:
    - `Pota progress: <done>/<total> done`
    - `Roadmap: ✓ <title> → ✓ <title> → ▶ <title> → · <title>` (✓ completed, ▶ active, ! blocked, · 그 밖)
    - `Done: <id> (<title>)`
    - `Evidence: <kind> exit <code> — <command>; …` (그 task의 receipt, 종류별 최신 1개, 명령 80자 clip. 없으면 `Evidence: none recorded`)
    - `Next: <id> (<title>)` 또는 `Next: none`
    - 지시 한 줄: 로드맵·끝난 것·증거·다음을 사용자 언어로 지금 보여 주고, UI를 만들거나 바꿨으면 다음 task 전에 보여 주라.
  - 시작 시: 첫 줄, `Roadmap:`, `Started: <id> (<title>)`, 지시 한 줄.
  - `goal finish`: 첫 줄, `Roadmap:`(모두 ✓), `Goal completed: <title>`, `Evidence:`(goal scope receipt), 지시 한 줄.
  - 로드맵 title은 24자 clip. task가 9개를 넘으면 앞쪽 완료 묶음을 `✓ ×N`, 뒤쪽 대기 묶음을 `· +M`으로 접되 방금 끝난 task, active task, 다음 task는 남긴다. 블록 전체 1200자 이하, 제어문자는 공백.
  - 증거 파일(S1): `goal verify`에 선택 옵션 `--artifact "<path|path>"`를 더한다. 기록 시점에 존재하는 일반 파일이어야 하고(아니면 오류, 아무것도 기록하지 않음), receipt의 선택 필드 `artifacts`(절대 경로 배열, 최대 8개, 각 512자 이하)에 저장한다. 필드가 없는 기존 receipt는 그대로 유효하다. 진행 블록은 `Evidence:` 다음에 `Evidence files: <path>; …` 줄을 내고(없으면 줄 없음), 지시 줄에 "이미지 증거 파일은 경로만 말하지 말고 파일 자체를 메시지에 첨부해 보여 주라"를 더한다. 파일 내용은 읽지 않고 fingerprint에도 넣지 않는다.
- Affected surfaces: Scope와 같음. S1로 `scripts/pota-goal-operations*.mjs`·`scripts/pota-goal-evidence.mjs`·`scripts/pota-goal-state-validation.mjs` 중 receipt를 만들고 검증하는 곳이 더해진다.

## Memory Inputs

- `MEMORY.md`, `docs/memory/goal-state.md`, `docs/memory/policy-surfaces.md`, `docs/memory/release-process.md`
- Related completed plans: `docs/plan/progress-report-and-ownerless-goal.md`

## Complexity Triage

- Selected path: Light Path. 기존 CLI 함수의 출력 형식과 문구 변경이며 새 계층·모델이 없다.
- Checkpoint ledger: Request Light / Planning Light / Code Light(`taskProgressLine`·`finishProgressLine`, goal 상태 `receipts` 구조 확인).
- Heavy Path signals checked: 해당 없음(새 모듈·도메인 모델·보안·외부 API·DB·동시성·다중 도메인·extra-care 모두 없음).

## Agent Assignments

| Task | Agent | Route | model | dispatch effort |
| --- | --- | --- | --- | --- |
| `roadmap-block` | `pota:worker` | `light` | `sonnet` | `medium` |
| `release-prep` | main | `light` | main | - |
| `deliver` | main | `light` | main | - |

## Tool Readiness

- Detected stack: javascript, typescript. `pota toolcheck` 통과(같은 세션). Missing tools: none.

## Module Tasks

### Task 0: `triage-plan`

- Required evidence records: `planArtifact`, `triageDecision`

### Task 1: `roadmap-block`

- Requested model: `sonnet` / Requested reasoning effort: `medium`
- Module acceptance verification: `node --test test/progress-line.test.mjs test/policy-additions.test.mjs`
- Surface integration verification: `node --test test/goal-state.test.mjs test/token-efficiency.test.mjs test/goal-history.test.mjs test/request-brief.test.mjs test/docs-package-hardening.test.mjs test/contract-parity.test.mjs`
- Required evidence records: `moduleAcceptance`, `surfaceIntegration`

### Task 2: `release-prep`

- Contract: 버전 2.10.1, 메모리 노트, `npm run check`.
- Required evidence records: `moduleAcceptance`, `surfaceIntegration`

### Task 3: `deliver`

- Required evidence records: `endState`

## Learnings

- L1 (roadmap-block): 모든 task가 required evidence를 요구해 CLI만으로는 `Evidence: none recorded`를 만들 수 없다. 진행 블록 함수를 export해 합성 상태로 단위 테스트한다.
- L2 (roadmap-block): task를 completed로 바꾸면 다음 task가 자동 active가 되어 완료 블록의 Roadmap에서 다음 task는 `▶`다.
- L3 (roadmap-block): tool receipt의 `command`는 인자마다 따옴표가 붙는다. 블록에는 `argv`를 공백으로 이어 보여 준다(main이 worker 결과에 더함).

## Evidence

- Tests: `node --test` 622개 통과. worker는 구현 뒤에 테스트를 썼다(fail-first 아님).
- 실제 실행: 임시 저장소에서 시작·완료 블록과 `--artifact` 누락 파일 오류(exit 1, 기록 없음)를 확인했다.
- Effective model: `roadmap-block` `sonnet (claude-sonnet-5-5)`, effort `medium`(host option).
- Main takeover: `evidenceCommand`(argv 표시) 5줄과 그 테스트 정규식 1곳.
- Memory promotion: `docs/memory/goal-state.md`, `docs/memory/policy-surfaces.md`.
- Rule candidates: none
- 확인하지 못한 것: 실제 세션에서 에이전트가 블록을 전달하고 이미지를 첨부하는지. `goal finish`의 `--artifact`는 worker 보고의 출력으로만 봤다.

## Status

- [x] Planned
- [x] Implemented
- [x] Reviewed
- [x] Goal completed (릴리스 증거는 `deliver` task의 `endState`와 dev·main PR에 있다)
