# Plan: pota-consult-mode

## Plan Phase

- Initial: decision-complete for `triage-plan`; not implementation-ready.
- Finalized: decision-complete for implementation after planned triage.
- Codex UI synchronization: unavailable on Antigravity (using `update_steps` and Pota DAG panel instead).

## Goal

코지트 495155 논의에서 도출된 방향에 따라 포타 하네스 컨설팅 모드(`pota-consult`)를 추가하고, 넓은 트리거로 자연스럽게 컨설팅 → 플랜(`pota-plan`) → 설계(`heavy-design`) → 구현(`pota-work`) → 검증(`pota-review`)으로 이어지는 흐름을 구축한다.

- Goal ID: `goal-pota-consult-mode`
- Plan ID: `docs/plan/pota-consult-mode.md`
- Runtime resources: `pota://` resources resolved by the installed Pota version; do not record a user-specific absolute plugin path.
- Completion criteria (advisory text; Pota does not enforce it — completion is gated only by required evidence): `skills/pota-consult/SKILL.md` 추가, `request-brief.md`·`templates/work-plan.md`·캡슐·문서·README 8개·테스트 동기화 및 전체 테스트 통과.
- Required goal evidence: `finalReview`
- Terminal state: `completed`, `paused`, `blocked`, or `cancelled` (an `active` goal is never complete).

## Request Brief

- Original request: "트리거 조건을 좀 더 넓게 잡으면 좋겠어. 자연스럽게 컨설팅이 될 수 있게끔. 이 흐름이 자연스럽게 플랜->설계->구현->검증 단계로 이어지면 좋아. 이 방향으로 하자." (이전 턴의 코지트 495155 기반 포타 하네스 컨설팅 모드 방향 검토 및 `pota-consult` 워크플로우·`Request Brief` 연결 규격 초안 승인)
- Interpreted outcome: 넓은 트리거를 가진 독립 스킬 `pota-consult`를 추가하고, `Anti-How` 필터·실세계 관측·검증 가능성 분리 결과를 `pota-plan` → 설계 → `pota-work` → `pota-review`로 자연스럽게 이어지게 구현한다.
  - 독립 스킬 `skills/pota-consult/SKILL.md` 추가(넓은 트리거, goal-free·read-only 경계, 4단계 워크플로우).
  - `skills/pota-plan/request-brief.md`, `templates/work-plan.md`, `scripts/pota-state-context.mjs`, `README*.md`(8개), `docs/memory/policy-surfaces.md`, 테스트 동기화.
- End state: verified local change (`npm test` 및 `pota plan check` / `pota memory check` 통과; 커밋·PR·릴리스는 미요청).
- Scope:
  - `skills/pota-consult/SKILL.md` 신규 작성
  - `skills/pota-plan/request-brief.md`, `templates/work-plan.md` 컨설팅 브리프 연결 슬롯(`Real-world observations`, `Verification split`) 및 `Human-judged` → `approvalGate` 매핑·`How` 과잉 고정 금지 규칙 추가
  - `scripts/pota-state-context.mjs` idle UPS 캡슐에 `pota-consult` 자연 유도 힌트 추가(EN 907자 ≤ 940자, KO 520자 내외 ≤ 940자)
  - `README.md` 및 7개 번역 README(`README.{ko,ja,zh,es,fr,de,pt}.md`), `docs/memory/policy-surfaces.md` 동기화
  - `test/docs-package-hardening.test.mjs`, `test/index-context.test.mjs`, `test/policy-additions.test.mjs` 갱신 및 계약 테스트 추가
- Non-scope:
  - `skills/pota-plan/SKILL.md` 수정(현재 8998바이트로 9000바이트 상한 여유 2바이트; 연결 규칙은 `request-brief.md`에 둔다)
  - `scripts/pota-goal-steering.mjs`의 필수 `REQUEST_BRIEF_LABELS` 6개 CLI 게이트 강제 변경
  - 버전 범프, 커밋, PR, 릴리스 배포
- Prior records: `pota plan steering --root .` 조회(`defect-triage-exits`, `omo-inspired-gates`, `chatgpt-codex-dag-panel` — `dag` 스킬 추가 시 3호스트 README·인벤토리 테스트 동기화 패턴 확인), `docs/memory/policy-surfaces.md`, `docs/memory/hook-context.md`, `docs/memory/goal-state.md`, `docs/memory/delegation-model-routing.md`.
- Assumptions:
  - A1 (confirmed): `pota-consult`는 독립 스킬로 추가하고, `Real-world observations`와 `Verification split`은 `Request Brief`의 선택 슬롯으로 두어 기존 CLI 게이트와 충돌하지 않는다.
  - A2 (evidence): `scripts/pota-state-context.mjs` 실측 결과 EN idle UPS 캡슐은 835자(여유 105자), KO는 480자(여유 460자)이므로 940자 예산 안에서 `pota-consult` 힌트를 넣을 수 있다.
- Implicit requirements:
  - `docs/memory/policy-surfaces.md`의 파생 표면 규칙 준수(README 8개 구조 일관성, `pota://` 참조 규칙, 9000바이트 예산 유지, 스킬 인벤토리 테스트·캡슐 baseline 테스트 동기화).
- Open questions: none
- Steering log:
- Current request (as of S0): 넓은 트리거를 가진 `pota-consult` 스킬을 추가하고, 컨설팅 → 플랜 → 설계 → 구현 → 검증으로 자연스럽게 이어지는 연결 규격·캡슐 힌트·문서·테스트를 구현해 로컬 전체 검증까지 완료한다.

## Whole Work

- Outcome: `pota-consult` 스킬, `Request Brief` 확장 슬롯 및 연결 규칙, idle UPS 캡슐 힌트, README 8개·메모리 문서, 계약·인벤토리·캡슐 테스트 완료.
- Affected surfaces:
  - Task 1 (`consult-core`): `skills/pota-consult/SKILL.md`, `skills/pota-plan/request-brief.md`, `templates/work-plan.md`
  - Task 2 (`capsule-and-tests`): `scripts/pota-state-context.mjs`, `test/index-context.test.mjs`, `test/docs-package-hardening.test.mjs`, `test/policy-additions.test.mjs`
  - Task 3 (`docs-and-readmes`): `README.md`, `README.ko.md`, `README.ja.md`, `README.zh.md`, `README.es.md`, `README.fr.md`, `README.de.md`, `README.pt.md`, `docs/memory/policy-surfaces.md`
- Task classification: Light Path (confirmed).
- Sub-tasks, if needed: 3개 disjoint `writeScope` task로 병렬 실행.

## Memory Inputs

- `MEMORY.md`
- `docs/memory/policy-surfaces.md`
- `docs/memory/hook-context.md`
- `docs/memory/goal-state.md`
- `docs/memory/delegation-model-routing.md`
- Related completed plans: `docs/plan/triage-in-capsule.md`, `docs/plan/end-state-delivery.md`, `docs/plan/chatgpt-codex-dag-panel.md`

## Model Guidance

- Applied model family: Gemini (Antigravity host; Claude/Codex 전용 조정 미적용).
- Referenced guidance:
  - `pota://docs/model-guidance/README.md`
- Rationale: main 세션이 계획·조율·검증·증거 기록을 맡고, 3개 구현 task는 `worker`(`flash`)로 병렬 위임한다.
- Role-specific adjustment: Light Path 구현은 `worker`(`flash`), 최종 검증(`npm test`, `pota plan check`, `pota memory check`)은 main 세션이 수행한다.
- User-visible response and artifact locale: ko.

## Reasoning Effort Profile

- Model: Light Path(`worker`: `flash`, planning/final verification: main session).
- Light Path: planning=`medium`, implementation=`medium`, verification=`medium`.
- Host boundary: Antigravity `invoke_subagent`는 effort 옵션이 없으므로 `Effective reasoning effort`는 `inherited`.
- Route-change gate: 경로 변경 시 plan, `goal replan`, UI, effort profile 동시 동기화.

## Complexity Triage

- Selected path: Light Path (confirmed).
- Selection rationale: 기존 플러그인 스킬·템플릿·캡슐 문구·문서·테스트 레이어 내 확장이며 신규 도메인 모델/보안/DB/외부 API/동시성 신호가 없다.
- Checkpoint ledger:
  - Request checkpoint: Light Path (provisional).
  - Planning checkpoint: Light Path (confirmed); `pota-plan/SKILL.md` 8998바이트, EN idle UPS 835/940자(여유 105자), KO 480/940자(여유 460자), `toolcheck` 4개 도구 모두 verified 확인.
  - Code checkpoint: Light Path (confirmed before first edit).
- Heavy Path signals checked:
  - New directory/module/layer: `skills/pota-consult/` (기존 `skills/` 플러그인 스킬 추가, `skills/dag/`와 동일 패턴)
  - New domain model/service/abstraction: none
  - Security/auth/session: none
  - External API/message queue/payment: none
  - DB schema/migration: none
  - Concurrency/transaction/cache invalidation: none
  - Cross-domain refactor: none
  - Explicit extra-care signal: none
- Heavy Path trigger, if selected: none
- Omitted delegation in Light Path, if applicable: `heavy-design` 및 `planReview` 생략 (Light Path).
- Pre-implementation decisions:
  1. `pota-plan/SKILL.md`는 8998바이트로 수정하지 않고 연결 규칙을 `skills/pota-plan/request-brief.md`에 둔다.
  2. `scripts/pota-state-context.mjs`의 idle UPS 캡슐은 EN 907자(≤940자), KO ~520자(≤940자)로 유지한다.
  3. `Real-world observations`, `Verification split`은 `templates/work-plan.md`의 선택 슬롯으로 두고 `REQUEST_BRIEF_LABELS` 6개 CLI 게이트는 그대로 유지한다.

## Agent Assignments

| Task | Agent | Route | model | dispatch effort |
| --- | --- | --- | --- | --- |
| `triage-plan` | main | `light` | main | `inherited` |
| `consult-core` | `worker` | `light` | `flash` | `inherited` |
| `capsule-and-tests` | `worker` | `light` | `flash` | `inherited` |
| `docs-and-readmes` | `worker` | `light` | `flash` | `inherited` |

## Tool Readiness

- Detected stack: `javascript`, `typescript`
- Toolcheck command: `node "/Users/wknam/.gemini/config/plugins/pota/scripts/pota.mjs" toolcheck --root . --json`
- Required LSP/symbol tools: `typescript-language-server` (verified)
- Required typecheck/lint/verification tools: `node`, `npm`, `tsc` (all verified)
- Missing tools: none
- Install approval: not needed
- Install/bootstrap commands proposed or attempted: none
- Tool blockers: none

## Execution Guardrails

- Test contract first:
  - `test/docs-package-hardening.test.mjs`: 6 skills (`dag`, `pota-consult`, `pota-memory`, `pota-plan`, `pota-review`, `pota-work`)
  - `test/index-context.test.mjs` & `test/token-efficiency.test.mjs`: EN/KO idle UPS 캡슐 ≤ 940자, baseline 일치, `pota-consult` 안내 포함
  - `test/policy-additions.test.mjs`: `pota-consult`의 넓은 트리거, goal-free/read-only, Anti-How 필터, `Real-world observations`, `Verification split`, `approvalGate`, consult→plan→design→work→review 핸드오프 계약 검증
  - `test/plugin-manifests.test.mjs`: `pota-consult/SKILL.md`에 대상 저장소 상대 경로 없음
- Verification ladder: focused tests (`docs-package-hardening`, `index-context`, `policy-additions`, `token-efficiency`, `plugin-manifests`, `contract-parity`) → `npm test` → `pota plan check` & `pota memory check`.
- Dry-run or check mode before external-state mutation: 로컬 파일 변경만 수행(외부 상태 변경 없음).

## Module Tasks

### Task 0: planned triage and plan finalization

- Task ID: `triage-plan`
- Initial status: `active`
- Requested model: stronger (main)
- Effective model: main session
- Requested reasoning effort: medium
- Effective reasoning effort: inherited
- Contract: `toolcheck` 실행, 캡슐 예산·영향 표면 확인 후 계획을 구현 가능 상태로 확정한다.
- Required evidence records:
  - `planArtifact`: `pota plan check` exit 0
  - `triageDecision`: `pota plan check` exit 0

### Task 1: pota-consult 스킬 및 Request Brief 연결 규격 구현

- Task ID: `consult-core`
- Initial status: `pending`
- Requested model: `flash`
- Effective model: pending
- Requested reasoning effort: medium
- Effective reasoning effort: inherited
- Contract:
  - `skills/pota-consult/SKILL.md` 신규 작성: 넓은 트리거 조건, goal-free·read-only 경계, 4단계 워크플로우(레포 선탐색 → 3축 압축 인터뷰 → 브리프 정제 → 명시적 핸드오프), `Anti-How` 필터(관성적 How vs 불변 제약), `Real-world observations`, `Verification split`(`Machine-verifiable` vs `Human-judged` + 비교/관측 장치 + `approvalGate`), 자연스러운 `pota-consult` → `pota-plan` → 설계(`heavy-design`) → `pota-work` → `pota-review` 흐름 명시. `pota://` 참조만 사용.
  - `skills/pota-plan/request-brief.md`: 컨설팅 브리프 승계 규칙(`Real-world observations`의 `CONTEXT:` 전달, `Machine-verifiable` 영역의 `How` 과잉 고정 금지, `Human-judged` 항목의 `approvalGate: true` 매핑) 추가.
  - `templates/work-plan.md`: `## Request Brief`에 선택 슬롯 `Real-world observations`, `Verification split` 추가(기존 6개 필수 라벨 유지).
- Files: `skills/pota-consult/SKILL.md`, `skills/pota-plan/request-brief.md`, `templates/work-plan.md`
- Depends on (task ids): `triage-plan`
- Write scope: `skills/pota-consult`, `skills/pota-plan/request-brief.md`, `templates/work-plan.md`
- Module acceptance verification: `node --test test/plugin-manifests.test.mjs test/contract-parity.test.mjs test/request-brief.test.mjs`
- Surface integration verification: `node --test test/token-efficiency.test.mjs`

### Task 2: idle 캡슐 힌트 및 계약·인벤토리·예산 테스트 갱신

- Task ID: `capsule-and-tests`
- Initial status: `pending`
- Requested model: `flash`
- Effective model: pending
- Requested reasoning effort: medium
- Effective reasoning effort: inherited
- Contract:
  - `scripts/pota-state-context.mjs`: idle UPS 캡슐(EN/KO)의 상담 문구에 `pota-consult` 자연 유도 힌트 추가(EN ≤ 940자, KO ≤ 940자 유지, 기존 `/상담·설명·계획 전용도 goal 없이/` 매치 유지).
  - `test/index-context.test.mjs`: EN/KO idle UPS baseline 갱신.
  - `test/docs-package-hardening.test.mjs`: `expectedSkillNames`에 `"pota-consult"` 추가 및 `pota-consult/SKILL.md` 기본 계약 검증.
  - `test/policy-additions.test.mjs`: `pota-consult` 워크플로우·Anti-How·`Real-world observations`·`Verification split`·`approvalGate`·consult→plan→design→work→review 핸드오프 및 캡슐 힌트 토큰 검증 추가.
- Files: `scripts/pota-state-context.mjs`, `test/index-context.test.mjs`, `test/docs-package-hardening.test.mjs`, `test/policy-additions.test.mjs`
- Depends on (task ids): `triage-plan`
- Write scope: `scripts/pota-state-context.mjs`, `test/index-context.test.mjs`, `test/docs-package-hardening.test.mjs`, `test/policy-additions.test.mjs`
- Module acceptance verification: `node --test test/index-context.test.mjs test/docs-package-hardening.test.mjs`
- Surface integration verification: `node --test test/token-efficiency.test.mjs test/goal-state.test.mjs test/policy-additions.test.mjs`

### Task 3: README 8개 및 policy-surfaces 문서 동기화

- Task ID: `docs-and-readmes`
- Initial status: `pending`
- Requested model: `flash`
- Effective model: pending
- Requested reasoning effort: medium
- Effective reasoning effort: inherited
- Contract:
  - `README.md` 및 7개 번역본(`README.{ko,ja,zh,es,fr,de,pt}.md`)의 `### What each host gets` 표와 `## Commands` 스킬 목록에 `pota-consult`(`/pota:pota-consult`, `$pota-consult`, `/pota-consult`)와 역할 설명 추가(구조·영문 제목·식별자 유지).
  - `docs/memory/policy-surfaces.md`에 `skills/pota-consult/SKILL.md` 표면과 계약 설명 추가.
- Files: `README.md`, `README.ko.md`, `README.ja.md`, `README.zh.md`, `README.es.md`, `README.fr.md`, `README.de.md`, `README.pt.md`, `docs/memory/policy-surfaces.md`
- Depends on (task ids): `triage-plan`
- Write scope: `README.md`, `README.ko.md`, `README.ja.md`, `README.zh.md`, `README.es.md`, `README.fr.md`, `README.de.md`, `README.pt.md`, `docs/memory/policy-surfaces.md`
- Module acceptance verification: `node --test test/readme-plugin-install.test.mjs test/docs-package-hardening.test.mjs`
- Surface integration verification: `node "/Users/wknam/.gemini/config/plugins/pota/scripts/pota.mjs" memory check --root .`

## Learnings

- L1 (`consult-core`): `test/contract-parity.test.mjs`는 `templates/work-plan.md`의 `## Request Brief`에서 `- Prior records:`가 `- Assumptions:`보다 앞에 오는 순서를 검사하므로, 선택 컨설팅 슬롯은 `- Prior records:` 바로 아래와 `- Assumptions:` 위에 배치한다.
- L2 (`capsule-and-tests`): EN idle UserPromptSubmit 캡슐은 9999개 노트 문장(80자)을 포함해 940자 예산으로 검사되므로, `(load pota-consult)` 형태로 축약해 935자(≤940자)와 `test/goal-state.test.mjs:567` 정규식을 동시에 충족했다.
- L3 (`docs-and-readmes`): `README.ko.md`의 `### What each host gets` 표 첫 행 라벨은 다른 7개 README(`| Skills |`)와 달리 `| Skill |`이다.

## Evidence

- Dry-run or check: 로컬 파일 변경만 수행(외부 상태 변경 없음); `pota plan check --root .` 및 `pota memory check --root .` 통과.
- Tool readiness: `node`, `npm`, `typescript-language-server`, `tsc` all verified (2026-11-30).
- Escalation: `capsule-and-tests` `balanced` -> `stronger`: 9999-note EN idle UPS가 987자로 940자 예산 초과; `(load pota-consult)` 축약으로 935자(≤940자) 해결.
- Tests: `consult-core`(plugin-manifests, contract-parity, request-brief, token-efficiency), `capsule-and-tests`(index-context, docs-package-hardening, policy-additions, goal-state, antigravity-hooks), `docs-and-readmes`(readme-plugin-install, docs-package-hardening) 모두 통과.
- Module acceptance: 3개 task 모두 `goal verify --watch <writeScope>`로 바인딩 완료 (`receipt-3ff13754`, `receipt-c2af0620`, `receipt-2d952c29`).
- Surface integration: 3개 task 모두 `goal verify --watch <writeScope>`로 바인딩 완료 (`receipt-eaffc3a2`, `receipt-8f862910`, `receipt-96223577`).
- Goal final review evidence record: `pota goal finish -- npm run check` (전체 syntax check + `npm test`).
- Memory promotion: docs/memory/policy-surfaces.md
- Rule candidates: none
- Verification pass count: `consult-core` 1, `capsule-and-tests` 2 (1회 에스컬레이션 후 통과), `docs-and-readmes` 1.
- Blocker after two failed passes: none

## Status

- [x] Planned
- [x] Dry-run or check passed, or not applicable was recorded
- [x] Implemented
- [x] Module acceptance passed
- [x] Surface integration passed
- [x] Reviewed
- [x] Goal completed, or an explicit paused/blocked/cancelled reason was recorded
