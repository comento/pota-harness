# Plan: Claude Code에서 `/dag`가 패널을 열지 못하는 문제

## Plan Phase

- Initial: decision-complete for `triage-plan`; not implementation-ready.
- Finalized: decision-complete for implementation (2026-12-03).
- Codex UI synchronization: Claude Code 세션이라 unavailable.

## Goal

Claude Code에서 `/dag`를 입력하면 DAG 패널이 열린다.

- Goal ID: `goal-claude-dag-command`
- Plan ID: `plan-claude-dag-command`
- Completion criteria (advisory): 엔진 2.1.334에서 `/dag listed`, `npm run check` 통과, `v2.12.4` 배포.
- Required goal evidence: `finalReview`
- Terminal state: `completed`, `paused`, `blocked`, or `cancelled`.

## Request Brief

- Original request: 클로드 코드에서 dag가 안나오는 경우가 있다는 리포트가 있어. 원인이 뭐야? / 응, 수정하고 배포까지 해줘
- Interpreted outcome: `/dag`가 mod 명령으로 등록돼 패널을 연다. 등록이 거부되면 사용자가 그 사실을 안다. 자동 열림도 확인한다.
- End state: 배포. 커밋, dev·main PR 병합, 태그 `v2.12.4`, `main` 병합 커밋을 `dev`에 되합치기.
- Scope: `skills/dag` → `skills/pota-dag`, `hooks/register.tsx`와 문구, 이를 참조하는 테스트·doctor·README·메모리 노트, 버전 표면.
- Non-scope: 이 컴퓨터의 설치본 교체(자동 업데이트가 맡는다).
- Prior records: `docs/memory/release-process.md`, `docs/memory/lifecycle-install.md`. 되풀이된 후속 요청은 릴리스이며 이번 요청에 이미 들어 있다.
- Assumptions:
  - A1 (evidence): 엔진은 스킬 이름이 `dag`이면 `$.command.register`를 거부한다. 문구: `"/dag" refused: it is the plugin's /pota:dag`. 출처: 엔진 2.1.334 `-p "/dag all"` 실행.
  - A2 (evidence): 스킬 이름을 `pota-dag`로 바꾸면 `/dag listed`가 나오고 `/dag all`이 mod 명령으로 실행된다. 출처: 같은 실행.
  - A3 (evidence): Claude manifest의 `skills` 목록으로는 기본 `skills/`의 스킬을 뺄 수 없다. 출처: 같은 실행.
- Implicit requirements: README 8개 언어의 호출 이름, 메모리 노트, 버전 표면 네 곳, 바뀐 호출 이름(Codex `$pota-dag`, Antigravity `/pota-dag`)을 PR 본문에 적기.
- Open questions: none
- Steering log:
  - S1 (correction): "스킬의 이름을 바꾸든지" -> Claude에서만 스킬을 빼는 대신 세 호스트에서 이름을 바꾼다
- Current request (as of S1): 스킬 이름을 바꿔 Claude Code의 `/dag`를 되살리고 배포까지 한다.

## Complexity Triage

- Selected path: Light Path.
- Selection rationale: 기존 파일의 이름과 등록 처리만 바꾼다.
- Heavy Path signals checked: 새 계층·도메인 모델·보안·외부 API·DB·동시성 신호 없음.

## Memory Inputs

- `docs/memory/release-process.md`, `docs/memory/lifecycle-install.md`
- Related completed plans: `docs/plan/dag-final-evidence.md`

## Model Guidance

- Applied model family: Claude. `pota://docs/model-guidance/claude.md`

## Agent Assignments

- 원인 조사와 묶인 작은 변경이라 main이 직접 고친다(main takeover 기록).

## Tool Readiness

- Detected stack: Node.js ESM, `node --test`, `claude plugin test`. 추가 도구 불필요.

## Module Tasks

### `implement`

- Files: 위 Scope
- Module acceptance verification: `npm run check`
- Surface integration verification: 엔진 2.1.334에서 `-p "/dag all"` 실행 시 `/dag listed`

### `deliver`

- Required evidence records: `endState`

## Evidence

- Tests: `npm run check` 647개, `claude plugin test .` 33개, `tsc --noEmit`, `claude plugin validate .`, `agy plugin validate .` 통과.
- 실제 엔진: 앱 엔진 2.1.334와 터미널 CLI에서 `-p "/dag all"`이 수정 전 스킬로 실행되고 수정 후 `/dag listed`와 mod 응답이 나온다.
- 테스트 계약 변경: `test/docs-package-hardening.test.mjs`의 스킬 이름을 `dag`에서 `pota-dag`로 바꿨다.
- 화면 확인: 대화형 터미널에서 `/dag all`로 패널이 열리고, 이름이 겹치는 사본에서는 등록 실패 알림이 나왔다.
- 설치 경로: 격리된 설정에서 2.12.3→2.12.4 업데이트와 `agy plugin install` 뒤 스킬 6개(`pota-dag` 포함).
- 자동 열림: 업데이트된 앱에서 `goal start` 직후 패널이 열렸다. 코드 변경 없음.
- 병합: dev PR comento/pota-harness#78(`2f467be`), main PR comento/pota-harness#79(`9833d34`, 태그 `v2.12.4`). 둘 다 CI 8개 통과.
- 배포본: GitHub `main`에서 격리 설치한 2.12.4로 `/dag listed`를 확인했다.
- Memory promotion: docs/memory/lifecycle-install.md
- Rule candidates: none

## Status

- [x] Implemented
- [x] Module acceptance passed
- [x] Surface integration passed
- [x] Reviewed
