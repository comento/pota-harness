# Plan: Claude 5.6 공식 가이드에 맞춘 지침 정리

## Plan Phase

- Finalized: decision-complete for implementation after planned triage.
- Native UI 동기화: `mcp__ccd_turn__update_plan` 사용. `create_goal` 없음.

## Goal

Opus 5.6·Sonnet 5.6이 요청 항목이나 동반 산출물을 빠뜨리게 만드는 Pota 문구를 공식 가이드에 맞춘다.

- Plan ID: `claude-5-6-guidance`
- Completion criteria: 충돌 문구가 없고, 새 규칙이 정본과 파생 표면에 같은 뜻으로 있으며, `npm run check`가 통과한다.
- Required goal evidence: `finalReview`

## Request Brief

- Original request: "claude의 to opus 5.6, sonnet 5.6 모델은 뭔가를 하나씩 빼먹거나 제대로 코드를 작성하지 않는 경향이 있는 것 같아. 앤트로픽이 Opus 5.6을 제대로 쓰는 방법을 공개했다고 했는데, 현재 하네스에서 claude 모델에 대해 설정된 내용 및 충돌이 발생할 수 있는 부분을 찾아보고 검토한 뒤 고쳐보자. sns에서의 반응이 미묘한게 그런 영향인가 싶기도 하고?"
- Interpreted outcome: Pota의 Claude 관련 지침을 공식 가이드와 대조하고 충돌과 빈틈을 고친다.
- End state: `main` 릴리스(태그 포함)와 이 컴퓨터의 설치본 업데이트
- Scope: worker·explorer·designer 본문, 두 `delegation.md`, `pota-work` 4단계, 모델 가이드, idle SessionStart 캡슐, `verification.md`, 테스트, 메모리 노트.
- Non-scope: effort 값, `MUST` 표기 일괄 제거, 사용자 전역 설정. 최종 보고에서 알린다.
- Prior records: `design-model-opus`, `closing-report-and-eval-gaps`, `quiet-idle-capsule`.
- Real-world observations: 최근 30일 로컬 기록에서 `claude-opus-5-6` 메인 세션 13개는 모두 effort `medium`이고, `claude-sonnet-5-6`은 0개다. 확인한 누락은 후속 수정 뒤 `DESIGN.md` 미반영, iPhone(WebKit) 미확인, 병합 뒤 정리 누락이다. 모두 계획 없는 후속 수정이나 마무리에서 나왔다.
- Assumptions:
  - A1 (inferred): 빠뜨림을 줄이는 데는 effort 상향보다 보고 전 항목 대조가 먼저다. 공식 권고의 시작값이 `medium`이다.
- Implicit requirements: 세 역할 본문 바이트 동일, 캡슐 3100자와 SKILL.md 9000바이트 예산, `docs/memory/policy-surfaces.md`.
- Open questions: none
- Steering log:
  - S1 (addition): "릴리스까지 진행" -> End state를 로컬 변경에서 2.19.1 릴리스와 로컬 업데이트로 넓힘
- Current request (as of S1): 위 결과를 2.19.1로 릴리스하고 이 컴퓨터의 설치본을 업데이트한다.

## Memory Inputs

- `MEMORY.md`, `docs/memory/policy-surfaces.md`, `docs/memory/delegation-model-routing.md`, `docs/memory/hook-context.md`
- Related completed plans: `docs/plan/design-model-opus.md`, `docs/plan/closing-report-and-eval-gaps.md`
- Design source: none

## Complexity Triage

- Selected path: Light Path. 기존 문구와 그 고정 테스트만 바꾼다.
- Heavy Path signals checked: 새 디렉터리·추상화·인증·외부 API·DB·동시성·다중 도메인 리팩터·추가 신중 요청 모두 none: 문구 변경이다.
- Checkpoint ledger: request Light, planning Light, code Light(문구를 고정한 테스트와 예산 확인).

## Sources

- https://claude.dev/blog/getting-the-most-out-of-opus-5-6/ (2026-12-21)
- https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-opus-5-6
- https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-sonnet-5-6
- https://claude.dev/blog/rethinking-claude-code-best-practices/ (2026-12-16)

## Agent Assignments

| Task | Agent | Route | model | dispatch effort |
| --- | --- | --- | --- | --- |
| 전체 | main 직접(작고 서로 의존하는 문구 변경) | light | session | session |

## Module Tasks

- `implement`: 문구와 테스트 변경. 검사: `test/policy-additions.test.mjs`, `test/index-context.test.mjs`, `test/host-roles.test.mjs`.
- `verify`: `npm run check`, 5.6으로 변경 전후 행동 비교.
- `deliver`: dev PR → main PR → `v2.19.1` 태그 → `dev` 역병합 → 로컬 업데이트와 `doctor`.

## Evidence

- 행동 비교(`tools/behavior-eval/run-session.mjs`, 임시 fixture, effort 기본값, 49세션, 환산 비용 $12.90):
  - 누락: 화면 색·문구를 바꾸는 3턴 작업에서 Opus 5.6(전 3, 후 2세션)과 Sonnet 5.6(전 3, 후 3세션) 모두 문서·터치 화면 누락이 0건이다. 짧은 작업에서는 변경 효과를 구분하지 못한다. 긴 세션은 재지 않았다.
  - 과잉 기록: Sonnet 5.6이 일반 수정 요청을 규칙으로 `MEMORY.md`에 기록한 세션은 변경 전 4/4, 최종본 0/6이다. 실제 규칙은 전후 모두 매번 기록했다. Opus 5.6은 최종본 0/2다.
  - `not a one-off request`는 2/4에서 과잉 기록이 남았고, `not a one-time change request`는 세 판에서 0/6, 0/10, 0/6이었다.
- 로컬 기록 비교(30일): 짧은 후속 메시지 중 지적·의문 표현 비율은 Opus 5.6 6/53, Opus 5.5 52/742, Fable 5.2 74/1215. 5.6 표본이 작고 낱말 검색이라 차이를 단정하지 않는다. 자동 압축은 assistant 메시지 1,000개당 Opus 5.6 6.1회, Opus 5.5 2.9회다.
- 바꾸지 않은 것: effort 값(5.6에서 재측정한 근거 없음), `MUST` 표기(여러 테스트가 고정, 부작용을 관찰하지 못함).
- 검사: `npm run check` exit 0, 745개 통과.
- dev-pr: https://github.com/comento/pota-harness/pull/124 (CI 8개 통과, 병합 `6913272`).
- main-pr: https://github.com/comento/pota-harness/pull/125 (CI 8개 통과, 병합 `6de0850`), 태그 `v2.19.1`.
- 로컬 설치: Claude Code와 Antigravity 모두 2.19.0 → 2.19.1, `doctor` 정상, 두 사본 모두 새 문구 포함. Codex는 이 컴퓨터에 없어 확인하지 않았다.
- Rule candidates: none
- Memory promotion: docs/memory/policy-surfaces.md
