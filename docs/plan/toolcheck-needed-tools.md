# Plan: toolcheck-needed-tools

## Plan Phase

- Initial: decision-complete for `triage-plan`; not implementation-ready. (완료)
- Finalized: decision-complete for implementation after planned triage.

## Goal

`toolcheck`가 저장소의 실제 코드만 보고 도구를 요구하고, 에이전트는 이번 작업에 필요한 도구가 없을 때만 설치 여부를 묻는다.

- Plan ID: `docs/plan/toolcheck-needed-tools.md`
- Runtime resources: `pota://` resources resolved by the installed Pota version; do not record a user-specific absolute plugin path.
- Required goal evidence: `finalReview`
- Terminal state: `completed`, `paused`, `blocked`, or `cancelled` (an `active` goal is never complete).

## Request Brief

- Original request: "고쳐줘"(`.claude/worktrees` 제외) → "여태까지 toolcheck가 나한테 뭘 설치하라고 하는걸 본 적이 없는데, 그 부분도 확인해줘" → 세 가지 제안 뒤 "고쳐서 릴리스"
- Interpreted outcome: 다른 worktree, git이 무시하는 파일, 도구 설정 폴더는 언어 감지에서 빠진다. 같은 역할의 도구가 있으면 누락이 아니다. 수정할 언어의 도구가 없을 때만 묻고 나머지는 최종 보고에 한 줄로 남긴다.
- End state: `dev`·`main` 병합, `v2.17.1` 태그, 이 컴퓨터의 플러그인 업데이트
- Scope: `scripts/pota-toolcheck{,-detect}.mjs`, `test/toolcheck.test.mjs`, `test/contract-parity.test.mjs`, 질문 규칙 문구(두 SKILL.md, `planning-rules.md`, `verification.md`, `docs/model-guidance/README.md`, README 8개), memory, 버전 표면.
- Non-scope: 설치 동작, 종료 코드, 요구 도구 목록 자체의 재구성.
- Prior records: 2026-11-18 `6185cde`(누락되면 한 번 묻는 규칙). 이번 사용자 결정이 그 범위를 좁힌다.
- Real-world observations: 2026-12-17까지 남은 세션 기록의 `toolcheck` 결과 111건 중 누락이 보인 것은 19건이고, 규칙이 들어간 뒤에도 실제 작업 세션에서 설치를 물은 기록은 찾지 못했다. 에이전트는 계획 문서에 "이번 작업과 무관"이라고만 적었다.
- Verification split:
  - Machine-verifiable (How open to AI): 단위 테스트, 실제 저장소 4곳의 `toolcheck` 출력
  - Human-judged (observation aid + approvalGate): none
- Assumptions:
  - A1 (inferred): 대체 도구는 실행이 확실히 안전한 Pint(`php-cs-fixer`)와 Psalm(`phpstan`)만 인정한다.
  - A2 (inferred): `--json`에는 필드(`stacks`, `satisfiedBy`)만 추가하고 기존 필드와 종료 코드는 유지한다.
- Implicit requirements: git이 없는 폴더에서도 동작, submodule은 계속 검사, 세션당 한 번 묻는 규칙 유지.
- Open questions: none
- Steering log: none
- Current request (as of S0): 위 Interpreted outcome.

## Memory Inputs

- `MEMORY.md`, `docs/memory/policy-surfaces.md`, `docs/memory/release-process.md`
- Related completed plans: none related
- Design source: none

## Model Guidance

- Applied model family: Claude. 응답과 문서는 한국어.

## Reasoning Effort Profile

- Light Path: planning=`medium`, implementation=`medium`, verification=`medium`.

## Complexity Triage

- Selected path: Light Path
- Selection rationale: 기존 감지·보고 함수와 문구 안의 변경이다.
- Checkpoint ledger:
  - Request checkpoint: Light.
  - Planning checkpoint: Light.
  - Code checkpoint: Light. `collectEntries`, `createReport`, `formatReport`와 고정 테스트를 확인했다.
- Heavy Path signals checked: 새 계층, 도메인 모델, 보안, 외부 API, 스키마, 동시성, 여러 도메인 변경, 별도 주의 요청 모두 none: 감지 조건과 문구만 바뀐다.
- Omitted delegation in Light Path: `worker` 생략. 조사 결과가 이 대화에 있다.

## Tool Readiness

- Toolcheck command: `node "<pluginRoot>/scripts/pota.mjs" toolcheck --root <repo>`
- Missing tools: none

## Module Tasks

### Task 1: 구현

- Task ID: `implement`
- Module acceptance verification: `node --test test/toolcheck.test.mjs test/contract-parity.test.mjs`
- Surface integration verification: `npm run check`

### Task 2: 배포

- Task ID: `deliver`
- Depends on (task ids): `implement`
- Required evidence records: `endState`

## Learnings

- 실제 Claude 세션 비교(`toolcheck`를 실행한 경우): 새 버전은 3번 모두 수정하는 언어(PHP)의 도구만 설치할지 묻고 Python은 이름만 적었다. 2.17.0은 3번 모두 묻지 않고 "설치하지 않아도 된다"고 넘어갔다.
- 남은 한계: 작은 작업에서는 에이전트가 `toolcheck` 실행 자체를 건너뛴다(같은 작업으로 시험한 10번 모두). 양식의 `Missing tools` 칸을 실행 결과로만 채우게 해서 확인 없이 `none`으로 적는 것은 줄었지만, 실행을 강제하지는 않는다.

## Evidence

- `npm run check`: 740 pass / 0 fail. 실제 저장소 확인: collabo 누락 0, laravel은 Pint 인정 뒤 phpactor·phpstan 2개, cogit은 추적되는 Python 파일 때문에 2개.
- comento/pota-harness#112 → `dev`(`9235e61`), comento/pota-harness#113 → `main`(`124ee6a`), 태그 `v2.17.1`. 두 PR 모두 CI 8개 통과.
- 로컬 플러그인 2.17.0 → 2.17.1, `doctor` 정상.
- 리뷰: 메인 에이전트가 전체 diff를 확인했다. 독립 리뷰는 하지 않았다.

## Status

- [x] Planned
- [x] Implemented
- [x] Module acceptance passed
- [x] Surface integration passed
- [x] Reviewed
- [x] Delivered
