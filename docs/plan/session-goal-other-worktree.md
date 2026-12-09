# Plan: 세션 cwd와 다른 worktree에 있는 goal을 hook이 못 보는 문제

## Plan Phase

- Initial: decision-complete for `triage-plan`; not implementation-ready.
- Finalized: decision-complete for implementation (2026-12-09).
- Codex UI synchronization: Claude Code 세션이라 unavailable.

## Goal

세션이 다른 worktree에서 시작한 goal도 hook이 그 세션의 goal로 다뤄, 진행이 기록되고 DAG 패널에 반영된다.

- Goal ID: `goal-session-goal-other-worktree`
- Plan ID: `plan-session-goal-other-worktree`
- Completion criteria (advisory): cwd가 주 checkout이고 goal이 linked worktree에 있을 때 UPS·SessionStart가 활성 캡슐을, Stop이 차단을 낸다. `npm run check` 통과.
- Required goal evidence: `finalReview`
- Terminal state: `completed`, `paused`, `blocked`, or `cancelled`.

## Request Brief

- Original request: collabo의 최신 세션에서 DAG가 업데이트 되지 않는 버그가 있어. 수정되어야 해
- Interpreted outcome: 보고된 세션에서 DAG가 멈춘 원인을 없앤다. 패널은 goal 상태를 그대로 그리고 있었고, 멈춘 것은 상태 기록이다.
- End state: 배포. 커밋, dev·main PR 병합, 태그 `v2.12.5`, `main` 병합 커밋을 `dev`에 되합치기.
- Scope: `scripts/pota-paths.mjs`, `scripts/pota-state.mjs`, `scripts/pota-state-context.mjs`, 테스트, `docs/memory/hook-context.md`·`goal-state.md`.
- Non-scope: mod 패널(`hooks/register.tsx`, 이미 다른 root를 따라간다), Codex·Antigravity의 DAG MCP, collabo 세션의 goal 상태를 대신 고치는 일, 이 컴퓨터의 설치본 교체(자동 업데이트가 맡는다).
- Prior records: `pota plan steering` 확인. 되풀이된 후속 요청은 릴리스 추가이며 이번에는 처음에 묻는다(사용자 메모).
- Assumptions:
  - A1 (evidence): collabo 세션 `a95ef8d1…`의 goal은 `collabo-worktrees/security-hardening`에 있고 revision 25(`2026-12-09T02:42:04Z`)에서 멈췄다. 세션 기록에 그 뒤 `goal task`·`goal verify` 호출이 없다. 출처: `goal status --root`, 세션 jsonl.
  - A2 (evidence): 그 세션의 cwd는 `/Users/wknam/workspace/collabo`이고 goal 시작 뒤 모든 UPS와 압축 뒤 SessionStart가 idle 문구를 주입했다. 출처: 세션 jsonl의 `hook_additional_context`.
  - A3 (evidence): 같은 session id로 `pota-state.mjs user-prompt-submit`을 실행하면 cwd가 `collabo`일 때 idle 한 줄, worktree일 때 활성 캡슐이 나온다. 출처: 직접 실행.
  - A4 (evidence): 상태 디렉터리는 `projects/<repositoryId>/worktrees/<worktreeId>`라 같은 저장소의 worktree 상태를 git 없이 나열할 수 있다. 출처: `pota-paths.mjs`.
- Implicit requirements: 다른 세션이 소유한 goal은 드러내지 않는다. goal이 없는 저장소의 hook 비용을 늘리지 않는다. 캡슐에 goal root를 알려 `--root`를 쓰게 한다.
- Open questions: none
- Steering log:
  - S1 (addition): "릴리스 진행" -> End state를 로컬 검사에서 릴리스로 바꾸고 `deliver` task를 더함
- Current request (as of S1): hook이 다른 worktree의 세션 goal을 인식하게 고치고 `2.12.5`로 배포한다.

## Whole Work

hook은 payload의 cwd에서 찾은 저장소 root의 상태만 읽는다. 세션이 주 checkout에 있으면서 `goal start --root <다른 worktree>`로 goal을 만들면 캡슐·Stop 게이트·편집 뒤 알림이 모두 그 goal을 못 본다. 압축 뒤 에이전트가 goal을 잊어도 막는 것이 없다.

수정: cwd root에 이 세션이 소유한 복구 가능한 goal이 없으면, 같은 저장소의 다른 worktree 상태 중 `ownerSessionId`가 이 세션인 것을 찾아 그 root로 hook을 처리한다. 그 경우 캡슐과 Stop 사유에 goal root 한 줄을 붙인다.

## Memory Inputs

- `docs/memory/hook-context.md`, `docs/memory/goal-state.md`, `docs/memory/release-process.md`
- Related completed plans: `docs/plan/claude-dag-command.md`

## Model Guidance

- Applied model family: Claude. `pota://docs/model-guidance/claude.md`

## Complexity Triage

- Selected path: Light Path.
- Selection rationale: 기존 hook 계층 안에서 root를 고르는 단계 하나를 더한다.
- Heavy Path signals checked: 새 계층·도메인 모델·외부 API·DB·동시성 신호 없음. 세션 소유권은 기존 `ownerSessionId` 비교를 그대로 쓰고 엄격히 일치할 때만 적용한다.
- Request checkpoint: Light. Planning checkpoint: Light 유지. Code checkpoint: Light 유지, 새 신호 없음.

## Agent Assignments

- 원인 조사와 묶인 작은 변경이라 main이 직접 고친다(main takeover 기록).

## Tool Readiness

- Detected stack: Node.js ESM, `node --test`. 추가 도구 불필요.

## Module Tasks

### `implement`

- Files: 위 Scope
- Test contract:
  - cwd가 주 checkout, goal이 linked worktree, 같은 session id: UPS·SessionStart 활성 캡슐과 goal root 줄, Stop 차단.
  - 다른 session id: 지금과 같다(idle 한 줄, Stop 허용).
  - cwd root에 이 세션의 goal이 있으면 그것이 우선한다.
  - session id가 없거나 `root`를 명시하면 지금과 같다.
  - 끝난 goal(completed·cancelled)은 찾지 않는다.
- Module acceptance verification: `node --test test/session-goal-worktree.test.mjs`
- Surface integration verification: collabo 세션 id와 cwd로 `pota-state.mjs user-prompt-submit claude` 실행 시 활성 캡슐

### `verify`

- `npm run check`

### `deliver`

- 버전 표면 네 곳과 `test/contract-parity.test.mjs`를 `2.12.5`로 올린다.
- Required evidence records: `endState`

## Evidence

- Tests: `node --test test/session-goal-worktree.test.mjs` 4개, `npm run check` 651개 통과.
- 실제 상태: collabo 세션 id와 cwd `/Users/wknam/workspace/collabo`로 `pota-state.mjs user-prompt-submit claude`를 실행하면 수정 전 idle 한 줄, 수정 후 `security-hardening`의 활성 캡슐과 `Pota goal root:` 줄이 나온다. 다른 session id로는 수정 후에도 idle 한 줄이다.
- 확인하지 않은 것: 실제 collabo 상태에 대한 Stop 실행(그 세션의 stop-guard를 쓰게 되어 테스트로만 확인). Codex·Antigravity 호스트에서의 실행.
- 병합: dev PR comento/pota-harness#81(`6e02860`), main PR comento/pota-harness#82(`ca5629f`, 태그 `v2.12.5`). 둘 다 CI 8개 통과.
- 배포본: `origin/main`을 풀어 낸 사본의 hook이 보고된 세션 id와 cwd에 `Pota goal root:` 줄을 낸다.
- Memory promotion: docs/memory/hook-context.md, docs/memory/goal-state.md
- Rule candidates: none

## Status

- [x] Implemented
- [x] Module acceptance passed
- [x] Surface integration passed
- [x] Reviewed
- [x] Delivered
