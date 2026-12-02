# Plan: 주석 검사를 코드 수정에만 적용하고 유사 도구가 있으면 물러나기

## Plan Phase

- Finalized: decision-complete for implementation (2026-12-02, 직전 상담에서 방향 확정).
- Codex UI synchronization: Claude Code 세션이라 unavailable.

## Goal

Pota의 주석 검사가 설정 파일 편집에는 동작하지 않고, 같은 일을 하는 다른 hook이 있으면 그 도구에 맡긴다.

- Goal ID: `goal-comment-checker-defer`
- Plan ID: `plan-comment-checker-defer`
- Completion criteria (advisory): `npm run check` 통과, 이 컴퓨터의 실제 설정으로 물러남을 확인.
- Required goal evidence: `finalReview`
- Terminal state: `completed`, `paused`, `blocked`, or `cancelled`.

## Request Brief

- Original request: 포타의 주석검사는 코드 수정에 대해서만 동작하게 하고 유사한 도구가 있을 경우 그 도구를 우선하게 한다고 하면 될까? → 구현만, 릴리스는 나중에
- Interpreted outcome: 설정 파일(YAML 등) 편집을 검사에서 빼고, Claude Code 설정의 편집 후 hook에 다른 주석 검사 도구가 있으면 Pota 검사와 내려받기를 건너뛴다. `pota doctor`가 그 상태를 보여 준다.
- End state: local check (작업 트리 변경과 검증까지. 커밋·PR·버전 올리기·릴리스·설치본 교체는 하지 않는다).
- Scope: `scripts/pota-comment-checker.mjs`, `scripts/pota-state.mjs`(세션 시작의 내려받기 호출에 cwd 전달), `scripts/pota-doctor.mjs`, `test/comment-checker.test.mjs`, `test/doctor.test.mjs`, README 8개의 주석 검사 문단, `docs/memory/hook-context.md` 또는 해당 노트.
- Non-scope: 버전 표면, 릴리스, 다른 플러그인의 hook 파일 읽기, Codex·Antigravity의 hook 설정 감지, goal 활성 여부에 따른 검사 조건, 자동 업데이트(정책으로 유지).
- Prior records: `docs/plan/quiet-idle-capsule.md`(기존 체계 우선 방향), `docs/plan/capsule-delivery-experiment-2.md` 최종 수정 방안 5번. `pota plan steering`: 해당 없음.
- Real-world observations: 다른 팀이 "주석 검사가 이미 있는 장치와 겹친다"를 미설치 사유로 들었다. 이 컴퓨터의 `~/.claude/settings.json`에도 `~/.claude/hooks/comment-checker.sh`(PHP만 검사)가 있어 PHP 편집 때 두 검사가 함께 돈다. 검사기 0.8.2는 `.md`·`.json`은 건너뛰지만 `.yaml`·`.sh`·`.sql`은 검출한다(직접 실행해 확인).
- Assumptions:
  - A1 (confirmed): 구현만 하고 릴리스는 나중에 한다. 출처: 요청 원문.
  - A2 (confirmed): 유사 도구가 일부 언어만 봐도 Pota는 전부 물러난다. 출처: 직전 답변의 권고에 사용자가 구현을 지시.
  - A3 (inferred): 저장소 단위 선언은 새 파일을 만들지 않고 Claude Code `.claude/settings.json`의 `env.POTA_COMMENT_CHECKER=0`으로 한다(이미 동작하는 경로). 출처: `commentCheckerEnabled`.
  - A4 (inferred): 감지를 무시하고 항상 검사하려면 `POTA_COMMENT_CHECKER=always` 또는 `config.json` `"commentChecker": "always"`를 쓴다.
- Implicit requirements: 테스트가 실제 홈의 설정을 읽지 않게 격리, `pota doctor` 표시, README 8개 동일 반영.
- Open questions: none
- Steering log:
- Current request (as of S0): 설정 파일 제외와 유사 도구 감지 시 물러남을 구현하고 로컬 검증까지 한다.

## Complexity Triage

- Selected path: Light Path.
- Selection rationale: 기존 검사 모듈의 조건 추가다. 새 계층·외부 API 없음.
- Checkpoint ledger:
  - Request checkpoint: Light.
  - Planning checkpoint: Light. 검사 진입점은 `checkPostToolUse`와 `startFetchWhenNeeded` 둘이고 on/off 판단은 `commentCheckerEnabled` 하나다. doctor는 같은 규칙을 import 없이 따로 구현한다(`pota-doctor.mjs` `commentCheckerStatus`).
  - Code checkpoint: 위 Scope의 파일. Light 유지.
- Heavy Path signals checked: 모두 없음.

## Design

- 설정 파일 제외: 확장자 `.yaml .yml .toml .ini .cfg .conf .properties`와 이름이 `.env`로 시작하는 파일은 검사기에 넘기지 않는다.
- 유사 도구 감지: Claude Code 설정 파일 3개(`<CLAUDE_CONFIG_DIR 또는 HOME/.claude>/settings.json`, `<project>/.claude/settings.json`, `<project>/.claude/settings.local.json`)의 `hooks.PostToolUse[].hooks[].command`에 `comment` 뒤 `check`가 이어지는 이름이 있으면 물러난다. project는 `CLAUDE_PROJECT_DIR`, 없으면 payload `cwd`에서 찾은 저장소 루트다. 읽을 수 없는 파일은 없는 것으로 본다.
- 물러나면 검사와 내려받기를 모두 건너뛴다. `always` 설정은 감지를 무시한다.
- doctor: `comment-checker: deferred (another comment check hook in <파일>)`.

## Agent Assignments

- 한 모듈의 조건과 그 테스트가 묶여 있어 main이 직접 고친다(main takeover 기록).

## Tool Readiness

- Detected stack: javascript. `pota toolcheck` 통과(같은 세션).

## Module Tasks

### Task 0: `triage-plan`

- Required evidence records: `planArtifact`, `triageDecision`

### Task 1: `implement`

- Contract: 설정 파일 제외, 유사 도구 감지와 물러남, `always` 우선, doctor 표시, 테스트.
- Module acceptance verification: `node --test test/comment-checker.test.mjs test/doctor.test.mjs`
- Surface integration verification: `node --test test/goal-state.test.mjs test/antigravity-hooks.test.mjs test/plugin-manifests.test.mjs`

### Task 2: `docs`

- Contract: README 8개와 메모리 노트 반영.
- Module acceptance verification: `node --test test/contract-parity.test.mjs test/readme-plugin-install.test.mjs test/docs-package-hardening.test.mjs test/repo-index.test.mjs`
- Surface integration verification: `npm run check`

## Learnings

- `pota-doctor.mjs`는 테스트가 일부 스크립트만 복사한 사본에서 실행하므로 `pota-comment-checker.mjs`를 import하면 깨진다. 같은 규칙을 doctor 안에 따로 둔다.
- 테스트 환경이 `process.env`를 그대로 물려받으면 개발자의 실제 `~/.claude/settings.json`을 읽는다. 이 컴퓨터에는 주석 검사 hook이 있어 기존 테스트 7개가 실패했고, 테스트 홈을 격리해 고쳤다.

## Evidence

- `implement`: `node --test test/comment-checker.test.mjs test/doctor.test.mjs` 통과(새 테스트 2개와 doctor 단언 추가), surface 묶음 통과.
- 실제 hook 진입점 확인(이 컴퓨터의 실제 설정): `.js`에 주석을 쓴 편집이 기본값에서는 통과(`{}`), `POTA_COMMENT_CHECKER=always`에서는 `decision: "block"`, 같은 설정에서 `.yaml`은 통과. `pota doctor`는 `comment-checker: deferred (another comment check hook in ~/.claude/settings.json)`.
- `docs`: `npm run check` 통과.
- Memory promotion: `docs/memory/hook-context.md`.
- 커밋·PR·버전 올리기·릴리스는 요청에 따라 하지 않았다. 변경은 브랜치 `feat/comment-checker-defer`의 작업 트리에 있다.

## Status

- [x] Planned
- [x] Implemented
- [x] Goal completed (릴리스는 요청에 따라 다음으로 미룸)
