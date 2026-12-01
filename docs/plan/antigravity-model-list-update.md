# Plan: Antigravity 변경된 모델 리스트 매핑 확인 및 수정

## Plan Phase

- Initial: decision-complete for `triage-plan`; not implementation-ready. (2026-12-01)
- Finalized: decision-complete for implementation after planned triage. (2026-12-01)
- Codex UI synchronization: Codex의 `update_plan` / `create_goal` 도구는 Antigravity 호스트에 없음 (unavailable). 대신 Antigravity의 `update_steps`로 단계 상태를 동기화한다.

## Goal

Antigravity의 변경된 모델 리스트(`Gemini 4 Carbon`, `Gemini 4 Neon`, `Gemini 4 Hydrogen`, `Orchestrator`, Enterprise `Gemini 4 Argon` / `Gemini 3.x Flash`, `Claude Opus/Sonnet 5.5`)가 `pota-harness`의 4-tier 모델 분류, 설계·메인 모델 게이트, 모델 상한, 트랜스크립트 effort 추출, 위임 정책 문서에서 정확히 매핑되도록 수정한다. Claude Code와 Codex의 기존 모델 테이블·게이트·훅에는 영향을 주지 않는다.

- Goal ID: `goal-df9b1a38-f56a-46e3-80b1-211abc007b6c`
- Plan ID: `docs/plan/antigravity-model-list-update.md`
- Runtime resources: `pota://` resources resolved by the installed Pota version; do not record a user-specific absolute plugin path.
- Completion criteria (advisory text; Pota does not enforce it — completion is gated only by required evidence): Antigravity 최신 모델 리스트가 4-tier 및 게이트/상한/문서에 정확히 매핑되고 `npm run check`가 통과한다.
- Required goal evidence: `finalReview`
- Terminal state: `completed`, `paused`, `blocked`, or `cancelled` (an `active` goal is never complete).

## Request Brief

- Original request: "antigravity의 모델 리스트가 싹 바뀌었어. 포타 하네스에서 지정한 모델로 호출할 때 제대로 매핑이 되는지 확인하고, 제대로 되지 않는다면 수정해야해" / "추가로, 코지트 세션에서 goal 설정 없이 작업을 시작했는데, 이게 혹시 새로 추가한 컨설트 모드 때문인지도 확인해줘." / "조건이 명확할 경우 플랜을 세우거나 트리아지 경로를 타든지 해야하는데, 이 세션의 경우도 그렇네"
- Interpreted outcome: Antigravity 변경 모델 리스트에 맞춰 `pota-harness`의 모델 분류(`gemini-4-carbon*` 추가, `gemini-4-hydrogen*`를 `balanced`로 재분류, `gemini-4-argon*` Enterprise 하위 호환 유지), 트랜스크립트 `-max` effort 파싱, 정책·메모리 문서 및 테스트를 갱신·검증하고, 코지트 세션 goal 미설정 원인을 사실 근거로 보고한다.
- End state: verified local change on `dev` branch (커밋·PR·릴리스는 별도 지시 시 진행).
- Scope: `scripts/pota-model-tier.mjs`, `scripts/pota-dag-transcript.mjs`, `test/main-model-gate.test.mjs`, `test/goal-effort.test.mjs`, `test/model-ceiling.test.mjs`, `test/dag-transcript.test.mjs`, `skills/pota-plan/delegation.md`, `skills/pota-work/delegation.md`, `docs/memory/delegation-model-routing.md`, `test/token-efficiency.test.mjs`.
- Non-scope: Claude Code / Codex 모델 테이블(`MODEL_TIER_BY_HOST["claude-code"]`, `MODEL_TIER_BY_HOST["codex"]`) 변경, `invoke_subagent` enum(`flash_lite`/`flash`/`pro`) 변경, `skills/*/SKILL.md` 바이트 예산 건드림, 버전 범프·PR·릴리스, 코지트 리포지토리 파일 수정.
- Prior records:
  - `pota plan steering --root /Users/wknam/workspace/pota-harness`: 총 16건 확인. 릴리스/버전 범프는 별도 요청 시 진행하며, 관련 메모리·정책 표면을 동반 갱신한다.
  - `docs/plan/antigravity-model-routing.md`: 2.2.1에서 도입된 Antigravity 모델 분류 패턴과 설계 게이트 규칙 확인.
  - `docs/memory/delegation-model-routing.md` & `docs/memory/policy-surfaces.md`: `MODEL_TIER_BY_HOST`가 정본이고 `delegation.md`와 테스트가 동기화됨, `skills/*/SKILL.md`는 9,000B 상한 유지.
- Assumptions:
  - A1 (evidence): `agy models` 및 `https://antigravity.google/docs/models.md`·`enterprise.md` 기준 Pro/Ultra 모델은 `gemini-4-carbon-{low,medium,high}`, `gemini-4-neon-{low,medium,high,xhigh}`, `gemini-4-hydrogen-{low,medium,high,xhigh}`, `gemini-pro-orchestrator*`, `claude-opus-5-5-*`, `claude-sonnet-5-5-*`이며 `gemini-4-argon`·`gemini-3.8/3.7/3.6-flash`·`gemini-3.1-pro-preview`는 Enterprise 전용이다.
  - A2 (evidence): `invoke_subagent`의 `Model` enum은 여전히 `inherit | flash_lite | flash | pro`이다.
  - A3 (evidence): 공식 문서상 `Gemini 4 Carbon`은 `Argon` 기반 최상위 추론 모델(`strongest`), `Gemini 4 Neon`은 고판단 기본/플래너 모델(`stronger`), `Gemini 4 Hydrogen`은 Free/Plus 기본이자 Orchestrator 기본 Executor(`balanced`, Pro/Ultra 유일한 Gemini balanced 모델)이다.
  - A4 (evidence): 코지트 세션(`5d247439-7116-406e-91d2-6149b2315066`)은 `pota-consult`를 로드하지 않았고 `/issue-check-and-implement` 프로젝트 스킬을 따르느라 `pota-plan`을 생략한 것으로 트랜스크립트에서 확인됨.
- Implicit requirements: 기존 테스트 계약(`gemini-3-pro -> null`, `pro` ceiling 거부, Claude/Codex 게이트 문자열 일치, `SKILL.md` 9,000B 예산) 보존 및 `docs/memory/delegation-model-routing.md`·`skills/pota-{plan,work}/delegation.md` 동반 갱신.
- Open questions: none
- Steering log:
- Current request (as of S0): Antigravity 최신 모델 리스트가 `pota-harness`에서 정확히 매핑되도록 확인·수정하고, 코지트 세션의 goal 미설정 원인이 `pota-consult` 때문인지 사실 확인해 보고한다.

## Whole Work

- Outcome: Antigravity 최신 모델 리스트(`gemini-4-carbon-*` `strongest`, `gemini-4-neon-*` `stronger`, `gemini-4-hydrogen-*` `balanced`, Enterprise `gemini-4-argon-*` `strongest` 유지, `-max` effort 파싱 포함)가 4-tier 분류·설계/메인 모델 게이트·모델 상한·트랜스크립트·정책 문서에 정확히 매핑된다.
- Affected surfaces:
  - 코드·테스트: `scripts/pota-model-tier.mjs`, `scripts/pota-dag-transcript.mjs`, `test/main-model-gate.test.mjs`, `test/goal-effort.test.mjs`, `test/model-ceiling.test.mjs`, `test/dag-transcript.test.mjs`
  - 정책·메모리·계약 테스트: `skills/pota-plan/delegation.md`, `skills/pota-work/delegation.md`, `docs/memory/delegation-model-routing.md`, `test/token-efficiency.test.mjs`
- Task classification: Light Path — `triage-plan` → (`model-mapping` || `policy-docs`) → `verify`.

## Memory Inputs

- `MEMORY.md`
- `docs/memory/delegation-model-routing.md`
- `docs/memory/policy-surfaces.md`
- Related completed plans: `docs/plan/antigravity-model-routing.md`, `docs/plan/available-model-ceiling.md`, `docs/plan/main-model-gate-and-test-time.md`

## Model Guidance

- Applied model family: Gemini / Antigravity (common rules only).
- Referenced guidance:
  - `pota://docs/model-guidance/README.md`
- Rationale: 호스트가 Antigravity이며 Common Rules를 적용한다.
- User-visible response and artifact locale: 한국어 (OS locale). 코드·식별자·영문 고정 정책 문구는 저장소 관례를 따른다.

## Reasoning Effort Profile

- Model: Antigravity `invoke_subagent` `Model` enum 기준 — fast=`flash_lite`, balanced=`flash`, stronger=`pro`, strongest=`pro`.
- Light Path: planning=`medium`, implementation=`medium`, verification=`medium` (`Effective reasoning effort: inherited`).

## Complexity Triage

- Selected path: Light Path (Planning checkpoint 확정).
- Selection rationale: 기존 `pota-model-tier.mjs`, `pota-dag-transcript.mjs`, `delegation.md`, 테스트 표면 안의 좁은 갱신이며 새 레이어·아키텍처·보안·DB·동시성 신호가 없다.
- Checkpoint ledger:
  - Request checkpoint: Light Path 잠정. Antigravity 모델 목록 변경에 따른 매핑 확인 및 수정.
  - Planning checkpoint: Light Path 확정. 근거: `scripts/pota-model-tier.mjs:39-47`, `scripts/pota-dag-transcript.mjs:15`, `skills/pota-{plan,work}/delegation.md:64-67`, `test/main-model-gate.test.mjs:65-86`, `test/goal-effort.test.mjs:600-622`, `test/model-ceiling.test.mjs:54-62,377-385` 확인 완료.
  - Code checkpoint: 완료. `model-mapping`·`policy-docs` 워커가 첫 수정 전 대상 파일·호출처·계약 테스트를 확인하고 Light Path를 유지함.
- Heavy Path signals checked:
  - New directory/module/layer: 없음
  - New domain model/service/abstraction: 없음
  - Security/auth/session: 없음
  - External API/message queue/payment: 없음
  - DB schema/migration: 없음
  - Concurrency/transaction/cache invalidation: 없음
  - Cross-domain refactor: 없음
  - Explicit extra-care signal: 없음
- Omitted delegation in Light Path: `heavy-design` 생략.

## Agent Assignments

| Task | Agent | Route | model | dispatch effort |
| --- | --- | --- | --- | --- |
| `triage-plan` | main | `light` | session | `medium` (effective: `inherited`) |
| `model-mapping` | `worker` | `light` | `flash` | `medium` (effective: `inherited`) |
| `policy-docs` | `worker` | `light` | `flash` | `medium` (effective: `inherited`) |
| `verify` | main | `light` | session | `medium` (effective: `inherited`) |

## Tool Readiness

- Detected stack: `javascript`, `typescript`
- Toolcheck command: `node "/Users/wknam/.gemini/config/plugins/pota/scripts/pota.mjs" toolcheck --root "/Users/wknam/workspace/pota-harness"`
- Required LSP/symbol tools: `typescript-language-server` (OK)
- Required typecheck/lint/verification tools: `node` (OK), `npm` (OK), `tsc` (OK)
- Missing tools: none
- Install approval: not needed
- Tool blockers: none

## Execution Guardrails

- Test contract first: 기존 테스트 계약을 보존하면서 Antigravity 신규 모델 매핑(`gemini-4-carbon*` `strongest`, `gemini-4-hydrogen*` `balanced`, `gemini-4-argon*` `strongest`, `-max` effort 파싱)·게이트·상한·문서 계약 테스트를 추가·갱신한다.
- Verification ladder: 모듈별 집중 `node --test` → 최종 `npm run check`.
- Dry-run or check mode: `node --check` + `pota memory check --strict` + `pota plan check --strict`.

## Module Tasks

### Task 0: planned triage and plan finalization

- Task ID: `triage-plan`
- Initial status: `active`
- Requested model: stronger (`pro`)
- Effective model: session (main)
- Requested reasoning effort: `medium`
- Effective reasoning effort: `inherited`
- Contract: `pota plan steering`, `pota toolcheck`, 대상 파일 및 테스트 계약을 확인하고 Light Path 구현 계획을 확정한다.
- Required evidence records:
  - `planArtifact`
  - `triageDecision`

### Task 1: Antigravity model tier classifier and transcript effort parser

- Task ID: `model-mapping`
- Initial status: `pending`
- Route: `light`
- Requested model: balanced (`flash`)
- Effective model: `flash (unreported)`
- Requested reasoning effort: `medium`
- Effective reasoning effort: `inherited`
- Depends on (task ids): `triage-plan`
- Write scope: `scripts/pota-model-tier.mjs`, `scripts/pota-dag-transcript.mjs`, `test/main-model-gate.test.mjs`, `test/goal-effort.test.mjs`, `test/model-ceiling.test.mjs`, `test/dag-transcript.test.mjs`
- Contract:
  1. `scripts/pota-model-tier.mjs`: `MODEL_TIER_BY_HOST` 및 `claude-code`/`codex` 매처는 변경하지 않는다. `antigravityPatterns`를 다음으로 갱신한다:
     - `fast`: `/^gemini-[\d.]+-flash-lite(?:-[a-z0-9-]+)?$/`
     - `balanced`: `/^gemini-[\d.]+-flash(?:-(?:low|medium|high|xhigh))?$/`, `/^gpt-oss-\d+b(?:-(?:low|medium|high|xhigh))?$/`, `/^gemini-4-hydrogen(?:-(?:tiered-)?(?:low|medium|high|xhigh))?$/`
     - `stronger`: `/^gemini-4-neon(?:-(?:tiered-)?(?:low|medium|high|xhigh))?$/`, `/^gemini-pro-orchestrator(?:-[a-z0-9-]+)?$/`
     - `strongest`: `/^gemini-4-(?:argon|carbon)(?:-(?:tiered-)?(?:low|medium|high|xhigh))?$/`
     - 기존 계약(`gemini-3-pro -> null`, `parseModelCeiling("pro") -> invalid`, `claude-sonnet-* -> balanced`, `claude-opus-* -> stronger`)을 유지한다.
  2. `scripts/pota-dag-transcript.mjs`: `MODEL_EFFORT_PATTERN`을 `/-(low|medium|high|xhigh|max)$/i`로 확장해 Enterprise Claude `-max` thinking level도 추출하도록 한다.
  3. `test/main-model-gate.test.mjs`, `test/goal-effort.test.mjs`, `test/model-ceiling.test.mjs`, `test/dag-transcript.test.mjs`: `gemini-4-carbon-{low,medium,high}`(`strongest`, 설계 게이트 통과, ceiling `none`), `gemini-4-hydrogen-*`(`balanced`, ceiling `balanced`, Main Model Gate 발동), `gemini-pro-orchestrator` / `gemini-pro-orchestrator-argon`(`stronger`), `claude-opus-5-5-max` / `claude-sonnet-5-5-max` 및 `-max` effort 파싱을 검증하도록 테스트를 갱신·추가한다.
- Module acceptance verification: `node --test test/main-model-gate.test.mjs test/goal-effort.test.mjs test/model-ceiling.test.mjs test/dag-transcript.test.mjs`
- Surface integration verification: `node --check scripts/pota-model-tier.mjs scripts/pota-dag-transcript.mjs`
- Required evidence records:
  - `moduleAcceptance`
  - `surfaceIntegration`

### Task 2: Antigravity delegation policy and memory note update

- Task ID: `policy-docs`
- Initial status: `pending`
- Route: `light`
- Requested model: balanced (`flash`)
- Effective model: `flash (unreported)`
- Requested reasoning effort: `medium`
- Effective reasoning effort: `inherited`
- Depends on (task ids): `triage-plan`
- Write scope: `skills/pota-plan/delegation.md`, `skills/pota-work/delegation.md`, `docs/memory/delegation-model-routing.md`, `test/token-efficiency.test.mjs`
- Contract:
  1. `skills/pota-plan/delegation.md`, `skills/pota-work/delegation.md`: 기존 Antigravity 4-tier enum 문구(`fast \`flash_lite\``, `balanced \`flash\``, `stronger \`pro\``, `strongest \`pro\``)와 `invoke_subagent`/`swarm` 계약을 유지하면서, Heavy design 예시를 `gemini-4-carbon-*` / `gemini-4-argon-*`로 갱신하고 4-tier 분류 목록을 `fast`: `gemini-*-flash-lite`; `balanced`: `gemini-4-hydrogen*`, `gemini-*-flash`, `gpt-oss-*`, `claude-sonnet-*`; `stronger`: `gemini-4-neon*`, `gemini-pro-orchestrator*`, `claude-opus-*`; `strongest`: `gemini-4-carbon*`, `gemini-4-argon*`로 동기화한다(`skills/*/SKILL.md`는 수정 금지).
  2. `docs/memory/delegation-model-routing.md`: 기존 `Summary:`와 `Paths:`를 유지하며 Antigravity 모델 분류 및 설계 게이트 설명을 최신화한다.
  3. `test/token-efficiency.test.mjs`: 정책 계약 테스트가 최신 문구와 일치하는지 확인하고 필요 시 보강한다.
- Module acceptance verification: `node --test test/token-efficiency.test.mjs test/contract-parity.test.mjs`
- Surface integration verification: `node "/Users/wknam/.gemini/config/plugins/pota/scripts/pota.mjs" memory check --strict --root "/Users/wknam/workspace/pota-harness"`
- Required evidence records:
  - `moduleAcceptance`
  - `surfaceIntegration`

### Task 3: Final verification

- Task ID: `verify`
- Initial status: `pending`
- Route: `light`
- Requested model: balanced (`flash`) / main
- Effective model: session (main)
- Requested reasoning effort: `medium`
- Effective reasoning effort: `inherited`
- Depends on (task ids): `model-mapping`, `policy-docs`
- Write scope: `docs/plan/antigravity-model-list-update.md`, `PLAN.md`
- Contract: `pota plan check --strict`, `pota memory check --strict`, 전체 `npm run check`를 실행하고 `goal finish`로 완료한다.
- Module acceptance verification: `npm run check`
- Surface integration verification: `node "/Users/wknam/.gemini/config/plugins/pota/scripts/pota.mjs" plan check --strict --root "/Users/wknam/workspace/pota-harness"`
- Required evidence records:
  - `moduleAcceptance`
  - `surfaceIntegration`

## Learnings

- L1 (`model-mapping`): `test/dag-transcript.test.mjs` 3번·7번 테스트가 `gemini-4-hydrogen-tiered-xhigh`의 `resolvedTier`를 직접 검증하므로, hydrogen 티어가 `balanced`로 이동하면 해당 어서션도 함께 `"balanced"`로 맞춰야 한다.

## Evidence

- Dry-run or check: `node --check scripts/pota-model-tier.mjs scripts/pota-dag-transcript.mjs` 통과, `pota memory check --strict` 통과 (`ok: true`), `pota plan check --strict` 통과 (`ok: true`).
- Tool readiness: `node`, `npm`, `typescript-language-server`, `tsc` 모두 OK (`pota toolcheck`).
- Tests:
  - `model-mapping`: `node --test test/main-model-gate.test.mjs test/goal-effort.test.mjs test/model-ceiling.test.mjs test/dag-transcript.test.mjs` (78/78 pass).
  - `policy-docs`: `node --test test/token-efficiency.test.mjs test/contract-parity.test.mjs` (34/34 pass).
  - Final full check: `npm run check` (`verify` `moduleAcceptance` 게이트로 바인딩).
- Module acceptance: 전 태스크 `goal verify --kind moduleAcceptance` exit 0 통과.
- Surface integration: 전 태스크 `goal verify --kind surfaceIntegration` exit 0 통과.
- Goal final review evidence record: `goal finish` (`pota memory check --strict` + `verify` `npm run check` fresh 바인딩)으로 완료.
- Memory promotion: `docs/memory/delegation-model-routing.md` (Antigravity `gemini-4-carbon*` `strongest`, `gemini-4-hydrogen*` `balanced`, `gemini-4-argon*` Enterprise `strongest` 유지 반영).
- Rule candidates: none
- Verification pass count: 1
- Blocker after two failed passes: none

## Status

- [x] Planned
- [x] Dry-run or check passed, or not applicable was recorded
- [x] Implemented
- [x] Module acceptance passed
- [x] Surface integration passed
- [x] Reviewed
- [x] Goal completed, or an explicit paused/blocked/cancelled reason was recorded
