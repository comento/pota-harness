# Plan: goal-list-sync

## Plan Phase

- Finalized(2026-12-15): decision-complete for implementation after planned triage.
- Codex UI synchronization: 해당 없음(Claude Code 세션).

## Goal

에이전트가 앱 작업 목록만 갱신하고 goal 상태는 그대로 둘 때, 셸로만 파일을 고치는 세션에서도 긴 턴 중간에 알린다.

- Plan ID: `docs/plan/goal-list-sync.md`
- Completion criteria (advisory): 세 변경이 테스트로 고정되고 `npm run check`가 통과하며, `main` 병합·태그·이 컴퓨터의 Claude 설치본 업데이트까지 끝난다.
- Required goal evidence: `finalReview`
- Terminal state: `completed`

## Request Brief

- Original request: "\"DB 행 메뉴에 복제·링크 복사·삭제 추가\" 세션에서 또 DAG가 갱신 안되는 문제가 있네?" → 진단 보고 뒤 "네, 릴리스까지 진행"
- Interpreted outcome: 진단 보고의 수정안 세 가지를 구현한다. (1) 앱 작업 목록이 진행됐는데 goal이 그대로면 알린다. (2) 같은 시점에 git 변경 파일을 봐서 셸 편집도 구현 시작으로 본다. (3) 계획이 이미 확정된 채 `goal start`하면 계획 task를 바로 닫으라고 안내한다.
- End state: 기능 브랜치 → `dev` PR 병합 → `dev` → `main` PR 병합 → `v2.15.1` 태그 → 이 컴퓨터의 Claude 플러그인 업데이트 → `main`을 `dev`에 되돌려 합침.
- Scope: `scripts/pota-state.mjs`, `scripts/pota-goal-cli.mjs`, `hooks/hooks.json`, 테스트, `docs/memory/hook-context.md`, `docs/memory/goal-state.md`, 버전 표면 4곳.
- Non-scope: DAG 패널 렌더링, 모든 `Bash` 호출에 거는 hook, `hooks/codex.json`(바꾸면 Codex 재승인이 필요하다), goal 상태의 자동 전이, 실행 중인 collabo 세션의 상태 수정.
- Prior records: `docs/plan/state-sync-steer-triage-gates.md`(편집·dispatch 권고), `docs/plan/decision-record-followups.md`(셸 편집을 git으로 세기), `docs/plan/noncode-verification-and-loop-check.md`(명령마다 프로세스가 뜨는 Bash hook 제외).
- Real-world observations: 아래 "관찰".
- Verification split:
  - Machine-verifiable: 단위 테스트, `npm run check`, 실제 Claude Code 세션에서 hook 발화.
  - Human-judged: 없음.
- Assumptions:
  - A1 (evidence): collabo 세션 `0799a9e7`은 `Edit`·`Write`·`Agent` 호출 0회, `Bash` 65회, `update_plan` 6회였다.
  - A2 (confirmed): 릴리스까지 진행한다.
- Implicit requirements: 기존 편집·dispatch 권고 동작 유지, `goal start` stdout은 JSON 그대로, Codex 선언 불변.
- Open questions: 없음.
- Steering log:
- Current request (as of S0): 수정안 세 가지를 구현하고 릴리스와 로컬 업데이트까지 진행한다.

## 관찰 (collabo 세션 0799a9e7, 2026-12-15, Pota 2.15.0, UTC)

- 02:57:15 `goal start`. 계획 문서는 그때 이미 `decision-complete for implementation`이었다. 02:58:15부터 구현했고 03:09:07에도 revision 1, receipt 0건, `triage-plan [active]`였다.
- 파일은 모두 `Bash`(heredoc, `python3`, `sed -i`)로 고쳐 PostToolUse matcher에 걸리지 않았다. `drift` guard 파일이 없다.
- 한 턴이 이어져 Stop 게이트에 닿지 않았다. 03:05:10 compact의 SessionStart 캡슐은 현재 task를 알렸지만 따르지 않았다.
- `pota-plan` 10단계는 이미 task 전이 뒤에 UI 단계를 넘기라고 하지만 지켜지지 않았다.

## Design

1. PostToolUse matcher(Claude만)에 `mcp__ccd_turn__update_plan|TodoWrite|TaskUpdate`를 더한다. 끝난 단계 수가 늘어난 호출만 진행으로 본다(목록 전체 재전송은 완료 항목 수를 비교). 다른 편집 후 처리(주석 검사, 리마인더 등)는 실행하지 않는다.
2. 진행 호출에서 계획 task가 아직 active이고, goal 생성 뒤 수정된 git 변경 파일 중 계획·메모리 문서가 아닌 것이 있으면 기존 drift 권고를 낸다(같은 guard, 한 번). Stop 차단도 그대로 이어진다.
3. 그 밖에는 같은 goal revision에서 진행 호출을 센다(guard `list-sync`). 목록이 goal task보다 잘게 나뉠 수 있어 첫 번째는 세기만 하고 2번째와 4번째에 알린다. goal이 바뀌면 다시 센다.
4. `goal start`: active인 첫 task가 `triageDecision`을 요구하고 계획 파일에 `decision-complete for implementation`이 있으면(`not implementation-ready`가 없을 때) stderr로 닫는 명령을 안내한다.

## Complexity Triage

- Selected path: Light Path.
- Selection rationale: 기존 파일의 함수 추가와 matcher 확장이다. 새 모듈·계층이 없고 goal 상태 스키마도 그대로다.
- Checkpoint ledger:
  - Request checkpoint: Light(잠정).
  - Planning checkpoint: Light.
  - Code checkpoint: Light(2026-12-15, 첫 수정 직전). `runStateResult`의 post-tool-use 분기, `triageDriftNotice`, `sessionChangedFiles`, CLI `start`를 읽었다.
- Heavy Path signals checked: 새 모듈·계층 없음, 도메인 모델 없음, 인증·세션 로직 없음(세션 ID는 기존 guard 키), 외부 API 없음, 스키마 없음(guard 파일 하나 추가), 동시성·캐시 없음(기존 `writeHookGuard`), 여러 도메인 변경 없음, 추가 주의 요청 없음.
- Omitted delegation in Light Path: 변경이 작고 진단 맥락이 메인 세션에 있어 직접 구현한다. 최종 리뷰만 독립 에이전트에 맡긴다.

## Agent Assignments

| Task | Agent | Route | model | dispatch effort |
| --- | --- | --- | --- | --- |
| `implement` | 메인 세션 | light | 세션 모델 | not-applied: 직접 구현 |
| `verify` | 메인 세션 + 독립 리뷰 | light | opus | xhigh |
| `deliver` | 메인 세션 | light | 세션 모델 | not-applied: 직접 실행 |

## Tool Readiness

- Detected stack: Node ESM, `node --test`. Verification tools: `npm run check`. Missing tools: 없음.

## Module Tasks

### Task 1: 구현

- Task ID: `implement`
- Module acceptance: `node --test test/goal-list-sync.test.mjs test/triage-drift.test.mjs`
- Surface integration: `npm run check`

### Task 2: 검증

- Task ID: `verify`
- Module acceptance: 실제 Claude Code 세션에서 작업 목록 hook 발화 확인
- Surface integration: 독립 리뷰 반영 뒤 `npm run check`

### Task 3: 전달

- Task ID: `deliver`
- Required evidence: `endState`(`claude plugin list --json`의 pota 버전이 2.15.1)

## Learnings

- 편집 도구에만 건 hook은 셸로 고치는 세션을 보지 못한다. 모델이 자연스럽게 부르는 드문 호출(작업 목록)을 신호로 쓰면 명령마다 프로세스를 띄우지 않고 같은 시점을 잡는다.
- 막 쓴 파일의 mtime과 `Date`를 비교하는 테스트는 OS 시계 단위 때문에 흔들릴 수 있어 `utimes`로 시각을 고정한다.
- Rule candidates: 없음(동작은 `docs/memory/hook-context.md`, `docs/memory/goal-state.md`에 기록).

## Evidence

- `implement`: 새 테스트 6개와 `npm run check` 704 pass.
- `verify`: 실제 Claude Code 헤드리스 세션(임시 저장소, 같은 이름의 stub MCP 도구)에서 `Bash`로만 파일을 고친 뒤 첫 `update_plan`에 drift 권고, 두 번째에 목록 알림이 같은 턴에 전달됐다. 독립 리뷰(opus, 읽기 전용) 지적 중 5건 반영: 안내에 `goal replan` 추가, 목록 재전송 중복 집계 제거, git 항목 상한 64 → 512, `--no-optional-locks`, 테스트 mtime 고정. 남긴 것: Initial·Finalized 두 줄을 모두 둔 계획에는 `goal start` 안내가 나오지 않고, 이미 커밋한 구현은 셸 편집으로 잡지 못한다(2번째 진행 알림은 나온다).
- `deliver`: comento/pota-harness#102(`dev`, CI 8개 통과, 병합 `a16cf3c`), comento/pota-harness#103(`main`, CI 8개 통과, 병합 `e0913b1`), 태그 `v2.15.1` → `e0913b1`, `claude plugin list --json`의 `pota@pota-harness` 2.15.1, `doctor` 정상.

## Status

- [x] Planned
- [x] Delivered (dev·main PR, v2.15.1 태그, 로컬 플러그인 업데이트)
