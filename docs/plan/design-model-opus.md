# Plan: Claude Code Heavy 설계를 `opus`로, 5.2보다 새로운 Fable부터 `fable`로

## Plan Phase

- Finalized: decision-complete for implementation after planned triage.
- Native UI 동기화: 이 세션에 `update_plan`·`create_goal` 없음.

## Goal

Claude Code의 Heavy 설계를 `opus`로 위임하고, Fable 5.2보다 새로운 Fable이 나오면 Pota 릴리스 없이 `fable`로 돌아간다.

- Plan ID: `design-model-opus`
- Completion criteria: 정책 표면이 같은 규칙을 말하고, 설계 게이트가 `claude-code`에서 `opus`와 `fable`을 받으며, `npm run check`가 통과하고, 2.19.0이 릴리스·로컬 설치됨.
- Required goal evidence: `finalReview`

## Request Brief

- Original request: "fable 5.2 다음 버전이 나올 때까지 fable로 할당하는걸 Opus로 할당해도 될 거 같아. 다만 Fable 5.2 이후 버전이 나오면 그 모델로 할당하도록 수정해줘."
- Interpreted outcome: Claude Code Heavy 설계의 기본 모델이 `opus`이고, 새 Fable이 확인되면 `fable`이다.
- End state: `main` 릴리스(태그 포함)와 이 컴퓨터의 설치본 업데이트(사용자 선택).
- Scope: 설계 모델 규칙, 설계 게이트, 문서, 테스트, 버전.
- Non-scope: tier 표, effort 값, Codex·Antigravity 열.
- Prior records: `heavy-design-model-routing`, `available-model-ceiling`, `model-fallback`.
- Real-world observations: 시스템 카드 기준 FrontierCode 2.0에서 Opus 5.6 57.6%($3.12), Fable 5.2 50.2%($14.19). GDPval-AA·AA-Briefcase는 Fable 5.2가 높다. 소프트웨어 설계만 잰 점수는 없다.
- Assumptions:
  - A1 (confirmed): 새 버전 판별은 에이전트가 자기 시스템 프롬프트의 Fable 모델 ID로 한다. ID가 없으면 `opus`다.
  - A2 (evidence): CLI는 호스트의 `fable` 버전을 알 수 없으므로 게이트는 `opus`와 `fable`을 모두 받는다.
- Implicit requirements: README 8개, 메모리 노트, 결정 기록, 버전 표면 4개.
- Open questions: none
- Steering log: none
- Current request (as of S0): 위 결과를 릴리스와 로컬 업데이트까지 진행한다.

## Memory Inputs

- `MEMORY.md`, `docs/memory/delegation-model-routing.md`, `docs/memory/policy-surfaces.md`, `docs/memory/release-process.md`
- Related completed plans: `docs/plan/heavy-design-model-routing.md`, `docs/plan/available-model-ceiling.md`, `docs/plan/model-fallback.md`
- Design source: none

## Complexity Triage

- Selected path: Light Path. 기존 게이트의 허용 기준과 문구만 바꾼다.
- Heavy Path signals checked: 새 디렉터리·추상화·인증·외부 API·DB·동시성·다중 도메인 리팩터·추가 신중 요청 모두 none: 기존 tier 모듈에 호스트별 상수 하나를 더한다.
- Checkpoint ledger: request Light, planning Light(게이트·상한·하향 코드 확인), code Light(`ensureHeavyDesignRecorded`, `designTarget`과 테스트 확인).

## Design Decisions

1. `MODEL_TIER_BY_HOST`는 바꾸지 않는다. `strongest`를 `opus`로 바꾸면 `fable`이 미분류가 되고, 상한값 `opus`가 "상한 없음"이 되며, 자동 하향이 거부된 `opus`를 다시 고른다.
2. `DESIGN_FLOOR_BY_HOST`(`claude-code`: `stronger`, 나머지: `strongest`)를 두고 설계 게이트가 호스트별 최저 tier로 쓴다.
3. 규칙의 정본은 두 `delegation.md`의 `Claude Code design model` bullet이다.

## Agent Assignments

| Task | Agent | Route | model | dispatch effort |
| --- | --- | --- | --- | --- |
| 전체 | main 직접(작고 서로 의존하는 변경) | light | session | session |

## Tool Readiness

- JavaScript(`node --test`)와 Markdown만 수정한다.

## Module Tasks

- `implement`: 게이트·문서·테스트·버전. 검사: 관련 테스트, `git grep`으로 옛 문구가 없음.
- `verify`: `npm run check`, diff 재검토.
- `deliver`: dev PR → main PR → `v2.19.0` 태그 → `dev` 역병합 → 로컬 업데이트와 `doctor`.

## Evidence

- 기준선(변경 전 게이트): `opus` 설계는 `expected fable for host claude-code`로 거부됐다. 변경 뒤 `opus`·`fable` 통과, `sonnet` 거부, `codex`의 `gpt-6-sol` 거부를 `test/goal-effort.test.mjs`가 확인한다.
- 상한·자동 하향 테스트는 상한이 실제로 효과를 내는 `codex`(`gpt-6-sol`)로 옮겼다. `claude-code` 설계는 이미 `stronger`부터라 `stronger` 상한에서 달라지지 않는다.
- Memory promotion: `docs/memory/delegation-model-routing.md`, `MEMORY.md` `## Decisions`.
- dev-pr: https://github.com/comento/pota-harness/pull/121 (CI 8개 통과, 병합 `f2a00ed`).
- main-pr: https://github.com/comento/pota-harness/pull/122 (CI 8개 통과, 병합 `21aa4c6`), 태그 `v2.19.0`.
- 로컬 설치: Claude Code와 Antigravity 모두 2.18.1 → 2.19.0, `doctor` 정상. 설치된 사본에서 `--host claude-code` 설계가 `opus`는 완료되고 `sonnet`은 거부됐다. Codex는 이 컴퓨터에 없어 확인하지 않았다.
