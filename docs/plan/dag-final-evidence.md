# Plan: 끝난 목표의 DAG 패널에 작업별 최종 증거 표시

## Plan Phase

- Initial: decision-complete for `triage-plan`; not implementation-ready.
- Finalized: decision-complete for implementation (2026-12-03).
- Codex UI synchronization: Claude Code 세션이라 unavailable.

## Goal

목표가 몇 초 안에 끝나도 DAG 패널이 작업별 증거 수를 실제 기록대로 표시한다.

- Goal ID: `goal-dag-final-evidence`
- Plan ID: `plan-dag-final-evidence`
- Completion criteria (advisory): 재현 테스트와 예전 history 테스트 통과, `npm run check` 통과.
- Required goal evidence: `finalReview`
- Terminal state: `completed`, `paused`, `blocked`, or `cancelled`.

## Request Brief

- Original request: Pota DAG 패널이 완료된 작업의 증거 수를 0/2로 잘못 표시하는 버그를 고쳐줘. (재현 조건: `goal verify`, `goal task --status completed`, `goal finish`를 셸 명령 하나로 이어서 실행)
- Interpreted outcome: 목표가 끝날 때 작업별 최종 증거를 history에 남기고 두 패널이 그 값을 쓴다. 기록이 없으면 알 수 없다고 표시한다.
- End state: 릴리스. 커밋, dev·main PR 병합, 태그 `v2.12.3`, 이 컴퓨터의 Claude Code·Antigravity 설치본 업데이트.
- Scope: `scripts/pota-goal-history.mjs`, `hooks/dag-*.mjs`와 타입, `hooks/register.tsx`, `scripts/pota-dag-mcp-core.mjs`, `scripts/pota-dag-app-html.mjs`, 테스트, `docs/memory/goal-state.md`.
- Non-scope: 영수증의 명령·종료 코드를 history에 남기는 것.
- Prior records: `docs/memory/goal-state.md`(이력 규칙). 되풀이된 후속 요청: 해당 없음.
- Real-world observations: 사용자가 실제 목표에서 history에는 증거가 모두 있는데 패널이 0/2인 것을 보았다.
- Verification split:
  - Machine-verifiable (How open to AI): 단위 테스트, CLI로 이어서 실행한 통합 테스트
  - Human-judged (observation aid + approvalGate): none
- Assumptions:
  - A1 (evidence): `reduceDagState`는 끝난 목표의 task 상태만 바꾸고 증거는 마지막 스냅샷 값을 둔다. 출처: `hooks/dag-events.mjs`.
  - A2 (evidence): MCP 패널도 `reduceDagState`를 쓰므로 같은 문제가 있다. 출처: `scripts/pota-dag-mcp-core.mjs`.
  - A3 (inferred): 기록이 없어도 마지막 스냅샷에서 필요한 증거가 모두 확인됐으면 그 값은 그대로 표시한다.
- Implicit requirements: history schemaVersion 1 유지(예전 runtime과 예전 기록 모두 읽힘), 절대 경로를 남기지 않음, 메모리 노트 갱신.
- Open questions: none
- Steering log:
  - S1 (addition): "릴리즈까지 해" -> End state를 로컬 변경에서 릴리스로 바꾸고 `deliver` task를 더함
  - S2 (addition): "설치본도 업데이트 해줘" -> End state에 설치본 업데이트를 더함
- Current request (as of S2): 위 Interpreted outcome을 2.12.3으로 릴리스하고 이 컴퓨터의 설치본을 올린다.

## Complexity Triage

- Selected path: Light Path.
- Selection rationale: 기존 이력 레코드에 필드 하나를 더하고 기존 표시 함수를 고친다.
- Checkpoint ledger:
  - Request checkpoint: Light.
  - Planning checkpoint: Light.
  - Code checkpoint: 위 Scope의 파일과 호출부를 읽고 Light로 확정.
- Heavy Path signals checked: 모두 없음.

## Memory Inputs

- `docs/memory/goal-state.md`
- Related completed plans: none related

## Design

- history 레코드에 `taskEvidence: { <taskId>: { <kind>: 개수 } }`를 더하고 `stats --history`의 `recent`가 전달한다.
- `reduceDagState`는 목표가 끝나면 이 값으로 `evidence`와 `receipts`를 맞춘다. 값이 없고 마지막 스냅샷의 증거가 모자라면 `evidenceUnknown: true`를 단다.
- 표시 함수는 `evidenceUnknown`이면 개수 대신 알 수 없다고 쓴다.

## Model Guidance

- Applied model family: Claude. `pota://docs/model-guidance/claude.md`

## Agent Assignments

- 레코드·리듀서·표시가 한 값에 묶인 작은 변경이라 main이 직접 고친다(main takeover 기록).

## Tool Readiness

- Detected stack: Node.js ESM, `node --test`. 추가 도구 불필요.

## Module Tasks

### `implement`

- Files: 위 Scope
- Module acceptance verification: `node --test test/goal-history.test.mjs test/claude-mod.test.mjs`
- Surface integration verification: `node --test test/antigravity-dag-mcp.test.mjs`

### `deliver`

- Required evidence records: `endState`

## Evidence

- Tests: `test/dag-final-evidence.test.mjs` 3개가 수정 전 실패, 수정 후 통과. `claude plugin test .` 32개 통과, `tsc --noEmit` 오류 없음, `npm run check` 통과.
- 테스트 계약 변경: `test/goal-history.test.mjs`의 레코드 키 목록에 `taskEvidence`를 더했다.
- 화면 확인: 실제 MCP 서버 응답을 앱 HTML에 넣어 헤드리스 Chrome으로 작업 상세와 통계 탭을 열었다. 기록이 있으면 영수증 2개, 없으면 "알 수 없음"으로 나온다.
- 병합: dev PR comento/pota-harness#75(`58427f9`, CI 8개 통과), main PR comento/pota-harness#76(`8ae402a`, 태그 `v2.12.3`, CI 8개 통과).
- 설치본: Claude Code(user)와 Antigravity 2.12.2→2.12.3. 두 설치본 `pota doctor` 실패 없음.
- 호환: 2.12.2 CLI가 2.12.3이 쓴 history를 읽는다.
- Memory promotion: docs/memory/goal-state.md

## Status

- [x] Implemented
- [x] Module acceptance passed
- [x] Surface integration passed
- [x] Reviewed
