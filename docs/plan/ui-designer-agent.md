# Plan: ui-designer-agent

## Plan Phase

- Initial: decision-complete for `triage-plan`; not implementation-ready. (완료)
- Finalized: **decision-complete for implementation** after planned triage.
- Codex UI synchronization: Antigravity 호스트 실행으로 Codex `update_plan`/`create_goal` 미사용(unavailable on Antigravity; `update_steps` 및 `open_pota_dag` 동기화 완료).

## Goal

프론트엔드 초안 및 UI 작업 전담 에이전트 `ui-designer`를 3개 호스트 표면(`claude/agents/ui-designer.md`, `agents/ui-designer.md`, `skills/pota-work/roles/ui-designer.md`)과 위임 정책·테스트·README(8개 언어)·메모리에 추가하고, 버전을 `2.9.0`으로 올려 `dev` → `main` PR 병합, `v2.9.0` 태그 생성, `main` → `dev` 역병합까지 릴리즈한다.

- Goal ID: `goal-46241fa4-feb8-40e9-9f31-9d672f2805a7`
- Plan ID: `docs/plan/ui-designer-agent.md`
- Runtime resources: `pota://` resources resolved by the installed Pota version; do not record a user-specific absolute plugin path.
- Completion criteria (advisory text; Pota does not enforce it — completion is gated only by required evidence): `ui-designer` 3개 표면 바이트 동일, `npm run check`·플러그인 검증 통과, README 8개 언어 갱신, 버전 4개 표면 `2.9.0` 일치, `dev`→`main` PR 병합·`v2.9.0` 태그·`main`→`dev` 역병합 완료.
- Required goal evidence: `finalReview`
- Terminal state: `completed`, `paused`, `blocked`, or `cancelled` (an `active` goal is never complete).

## Request Brief

- Original request: "계획 -> 구현 -> 버전 범프 & 릴리즈" + "추가로 README 문서도 갱신해" (직전 확정: `ui-designer` 프론트엔드 초안·UI 작업 전담 전문 에이전트, Claude Code/Codex에서 `agy` 미설치·미인증 시 현재 호스트 모델 자동 fallback + 사유 기록, CLI 변경 없이 에이전트 자체 preflight `command -v agy && agy models`만 수행)
- Interpreted outcome: `pota-harness` 본체에 호스트 중립 `ui-designer` 에이전트를 추가하고, README 8개 언어를 갱신하며, `2.9.0`으로 버전 범프한 뒤 `dev` PR → `main` PR 병합 → `v2.9.0` 태그 생성 → `main`→`dev` 역병합까지 완료한다.
- End state: merge to `main` + `v2.9.0` tag + `main` back-merge to `dev` (`docs/memory/release-process.md` 2.x 절차 기준)
- Scope:
  - 에이전트 3개 표면: `claude/agents/ui-designer.md`, `agents/ui-designer.md`, `skills/pota-work/roles/ui-designer.md`
  - 매니페스트 및 버전 4개 표면(`2.8.1` → `2.9.0`): `.claude-plugin/plugin.json`, `.codex-plugin/plugin.json`, `plugin.json`, `package.json`
  - 위임 규칙: `skills/pota-plan/delegation.md`, `skills/pota-work/delegation.md`
  - 테스트: `test/host-roles.test.mjs`, `test/docs-package-hardening.test.mjs`, `test/contract-parity.test.mjs`, `test/plugin-manifests.test.mjs`(필요 시)
  - 문서: `README.md`, `README.{ko,ja,zh,es,fr,de,pt}.md`(8개), `docs/memory/policy-surfaces.md`
  - 릴리즈: `feat/ui-designer-agent-2.9.0` → `dev` PR → `main` PR → `v2.9.0` 태그 → `main` → `dev` 역병합
- Non-scope: `pota toolcheck`·`pota doctor` CLI 변경, `hooks/hooks.json`·`hooks/codex.json` 변경, `skills/pota-{plan,work}/SKILL.md`(9000바이트 한계 근접) 변경, 로컬 설치본 교체.
- Prior records: `pota plan steering` 16건 조회 완료. 과거 `docs/plan/omo-inspired-gates.md`(3호스트 역할 정의 동일성), `docs/plan/release-2.8.1.md`(버전 4표면·`contract-parity`·`dev`→`main` PR·태그·역병합) 및 `docs/memory/policy-surfaces.md`·`docs/memory/release-process.md`를 참고했다.
- Real-world observations: Gemini 계열 모델이 프론트엔드 초안·단순 UI 작업에 강점이 있으며, Claude Code·Codex에서는 `agy` CLI가 설치·인증된 환경에서 `agy -p --model <gemini-model> --mode accept-edits --disable-slash-commands`로 위임하고 미가용 시 현재 호스트 모델로 자동 fallback해야 한다. Antigravity는 이미 Gemini 네이티브이므로 `agy` CLI 중복 호출을 금지한다.
- Verification split:
  - Machine-verifiable (How open to AI): `node --test test/host-roles.test.mjs test/docs-package-hardening.test.mjs test/plugin-manifests.test.mjs test/contract-parity.test.mjs`, `npm run check`, `node scripts/pota.mjs doctor`, `claude plugin validate .`, `HOME=<tmp> agy plugin validate .`, GitHub CI `check` 통과, `dev`/`main` PR MERGED 및 `v2.9.0` 태그 확인.
  - Human-judged (observation aid + approvalGate): none
- Assumptions:
  - A1 (confirmed): 에이전트 이름은 `ui-designer`, 역할은 프론트엔드 초안·UI 작업 전담이다.
  - A2 (confirmed): Claude Code·Codex에서 `agy` 미설치·미인증 시 현재 호스트 모델로 자동 fallback하고 최종 보고에 `Fallback: <reason>`을 남긴다.
  - A3 (confirmed): `toolcheck`/`doctor` CLI 변경 없이 에이전트 자체 preflight(`command -v agy && agy models`)만 수행한다.
  - A4 (confirmed): README 8개 언어를 함께 갱신한다.
  - A5 (inferred): 새 에이전트 기능 추가이므로 SemVer minor 범프(`2.8.1` → `2.9.0`)를 적용한다.
- Implicit requirements: 3개 에이전트 표면 본문 바이트 동일(`test/host-roles.test.mjs`), `SKILL.md` 9000바이트 예산 유지, README 8개 언어 구조·영문 제목 유지, `PLAN.md` 완료 목록 요약 120자 이하 및 `--strict` 인덱스 통과, `release-process.md`의 4개 버전 표면 일치·PR head SHA 고정 병합·`v2.9.0` 태그·`main`→`dev` 역병합.
- Open questions: none
- Steering log:
- Current request (as of S0): `pota-harness`에 호스트 중립 `ui-designer` 에이전트를 계획·구현하고 README 8개 언어를 갱신한 뒤, `2.9.0`으로 버전 범프하여 `dev`→`main` PR 병합·`v2.9.0` 태그·`main`→`dev` 역병합까지 릴리즈한다.

## Whole Work

- Outcome: `ui-designer` 에이전트 3호스트 추가 + README 8개 언어 갱신 + `2.9.0` 릴리즈 배포.
- Affected surfaces: `claude/agents/ui-designer.md`, `agents/ui-designer.md`, `skills/pota-work/roles/ui-designer.md`, `.claude-plugin/plugin.json`, `.codex-plugin/plugin.json`, `plugin.json`, `package.json`, `skills/pota-{plan,work}/delegation.md`, `test/{host-roles,docs-package-hardening,contract-parity,plugin-manifests}.test.mjs`, `README*.md`(8개), `docs/memory/policy-surfaces.md`.
- Task classification:
  1. `triage-plan`: 탐색·도구 점검·계획 확정 (완료 직전)
  2. `implement`: `ui-designer` 3표면 + 매니페스트 + `delegation.md` + 테스트 + README 8개 + `policy-surfaces.md` + `2.9.0` 버전 범프 구현 (`worker` 위임)
  3. `verify`: 전체 `npm run check`, `pota doctor`, `claude plugin validate .`, `agy plugin validate .`, `pota plan check` 최종 검증 및 리뷰
  4. `deliver`: 커밋/푸시 → `dev` PR(CI 통과 후 병합) → `main` PR(CI 통과 후 병합) → `v2.9.0` 태그 푸시 → `main`→`dev` 역병합

## Memory Inputs

- `MEMORY.md`
- `docs/memory/policy-surfaces.md`
- `docs/memory/delegation-model-routing.md`
- `docs/memory/release-process.md`
- Related completed plans: `docs/plan/release-2.8.1.md`, `docs/plan/omo-inspired-gates.md`

## Model Guidance

- Applied model family: Antigravity (Gemini 4 Neon Medium).
- Referenced guidance: `pota://docs/model-guidance/README.md`
- Rationale: Antigravity 호스트에서 `explorer`(`flash_lite`)와 `worker`(`flash`)로 분업하고 main이 검증·릴리즈를 조율한다.
- Role-specific adjustment: 탐색 `flash_lite`, 구현 `flash`, 최종 검증/릴리즈 main 직접 확인.
- User-visible response and artifact locale: 한국어.

## Reasoning Effort Profile

- Light Path: planning=`medium`, implementation=`medium`, verification=`medium`.
- Host boundary: Antigravity `invoke_subagent`는 `Model` tier enum만 노출하므로 subagent effort는 `inherited`로 기록한다.

## Complexity Triage

- Selected path: **Light Path**.
- Selection rationale: 기존 플러그인 에이전트·위임 문서·테스트·README·버전 표면 안에서 새 에이전트 정의를 추가하는 변경이며, 새 런타임 레이어·CLI·보안·DB·동시성 변경이 없다.
- Checkpoint ledger:
  - Request checkpoint: Light Path (provisional), 요청 및 메모리 근거.
  - Planning checkpoint: Light Path 확정. `explorer` 탐색 결과 `claude/agents/`·`agents/`·`skills/pota-work/roles/` 3표면 바이트 동일 규약과 기존 인벤토리 테스트·버전 4표면만 갱신하면 됨을 확인. Heavy 신호 없음.
  - Code checkpoint: Light Path 확정. `worker`(`faae10a1-884d-4721-8b85-818dc378874a`)가 첫 편집 전 기존 에이전트 3표면·매니페스트 4종·`delegation.md` 2종·테스트 4종·8개 README를 확인, Heavy 신호 없음.
- Heavy Path signals checked:
  - New directory/module/layer: no
  - New domain model/service/abstraction: no
  - Security/auth/session: no
  - External API/message queue/payment: no
  - DB schema/migration: no
  - Concurrency/transaction/cache invalidation: no
  - Cross-domain refactor: no
  - Explicit extra-care signal: no
- Omitted delegation in Light Path, if applicable: 별도 `heavy-design` 생략 (Light Path).

## Agent Assignments

| Task | Agent | Route | model | dispatch effort |
| --- | --- | --- | --- | --- |
| `triage-plan` | `explorer` (`c2b7b992-c1e4-47e5-8375-7bfd11e35c68`) + main | `light` | `flash_lite` | `inherited` |
| `implement` | `worker` | `light` | `flash` | `inherited` |
| `verify` | main | `light` | `pro` (main session) | `inherited` |
| `deliver` | main | `light` | `pro` (main session) | `inherited` |

## Tool Readiness

- Detected stack: `javascript`, `typescript`
- Toolcheck command: `node "/Users/wknam/.gemini/config/plugins/pota/scripts/pota.mjs" toolcheck --root "/Users/wknam/workspace/pota-harness"`
- Required LSP/symbol tools: `typescript-language-server` (OK)
- Required typecheck/lint/verification tools: `node` (OK), `npm` (OK), `tsc` (OK)
- Missing tools: none
- Install approval: not needed
- Install/bootstrap commands proposed or attempted: none
- Tool blockers: none

## Execution Guardrails

- Test contract first:
  - `claude/agents/ui-designer.md`, `agents/ui-designer.md`, `skills/pota-work/roles/ui-designer.md` 본문 바이트 동일, Antigravity frontmatter array-tools 규약 준수(`no model`).
  - `.claude-plugin/plugin.json` `agents`에 `./claude/agents/ui-designer.md` 포함, `.codex-plugin/plugin.json`은 `agents` 키 없음 유지.
  - `skills/pota-plan/delegation.md`와 `skills/pota-work/delegation.md`의 `- Role definitions per host:` 불릿 일치 및 `ui-designer` 포함.
  - 버전 4개 표면(`package.json`, `.claude-plugin/plugin.json`, `.codex-plugin/plugin.json`, `plugin.json`) 및 `test/contract-parity.test.mjs` 모두 `2.9.0` 일치.
  - README 8개 언어 모두 `ui-designer` 반영 및 기존 필수 테스트 문구 유지.
- Verification ladder: 집중 테스트(`node --test test/host-roles.test.mjs test/docs-package-hardening.test.mjs test/plugin-manifests.test.mjs test/contract-parity.test.mjs`) → 전체 `npm run check` → `node scripts/pota.mjs doctor` + `claude plugin validate .` + `HOME=<tmp> agy plugin validate .`.
- Dry-run or check mode before external-state mutation: `git diff --stat`, `npm run check`, `claude plugin validate .`, `HOME=<tmp> agy plugin validate .` 통과 후 push/PR/merge 진행.

## Module Tasks

### Task 0: planned triage and plan finalization

- Task ID: `triage-plan`
- Initial status: `active`
- Requested model: `flash_lite` (`explorer`) + main
- Effective model: `flash_lite (unreported)` + `gemini-4-neon-medium`
- Requested reasoning effort: `medium`
- Effective reasoning effort: `inherited`
- Contract: `pota toolcheck`, `pota plan steering`, 영향 표면 탐색을 완료하고 본 계획을 `decision-complete for implementation`으로 확정한다.
- Required evidence records:
  - `planArtifact`: `node "/Users/wknam/.gemini/config/plugins/pota/scripts/pota.mjs" plan check --root "/Users/wknam/workspace/pota-harness"`
  - `triageDecision`: `node "/Users/wknam/.gemini/config/plugins/pota/scripts/pota.mjs" toolcheck --root "/Users/wknam/workspace/pota-harness"`

### Task 1: implement `ui-designer` agent, delegation rules, tests, README, and `2.9.0` bump

- Task ID: `implement`
- Initial status: `pending`
- Requested model: `flash` (`worker`)
- Effective model: pending
- Requested reasoning effort: `medium`
- Effective reasoning effort: `inherited`
- Contract:
  1. `claude/agents/ui-designer.md`, `agents/ui-designer.md`, `skills/pota-work/roles/ui-designer.md` 생성 (본문 바이트 동일, Antigravity frontmatter array-tools 규약 준수, Antigravity 네이티브 실행 / Claude Code·Codex `command -v agy && agy models` preflight 후 `agy -p --model gemini-4-neon-medium --mode accept-edits --disable-slash-commands --print-timeout 5m` 위임 및 미가용 시 현재 호스트 모델 자동 fallback + `Fallback: <reason>` 기록, `MEMORY.md`/`writeScope`/비즈니스 로직 비변경/`ESCALATE:`/`LEARNINGS:` 규칙 포함).
  2. `.claude-plugin/plugin.json`에 `"./claude/agents/ui-designer.md"` 등록.
  3. `skills/pota-plan/delegation.md`와 `skills/pota-work/delegation.md`에 `ui-designer` 역할 정의(두 파일의 `- Role definitions per host:` 불릿 동일) 및 UI 작업 위임 규칙 추가.
  4. `package.json`, `.claude-plugin/plugin.json`, `.codex-plugin/plugin.json`, `plugin.json` 버전을 `2.9.0`으로 범프.
  5. `test/host-roles.test.mjs`, `test/docs-package-hardening.test.mjs`, `test/contract-parity.test.mjs` 및 필요 시 `test/plugin-manifests.test.mjs` 갱신.
  6. `README.md`, `README.{ko,ja,zh,es,fr,de,pt}.md` 8개 언어에 `ui-designer` 반영.
  7. `docs/memory/policy-surfaces.md`의 agent 목록 표에 `ui-designer` 반영.
- Files: 위 Contract에 열거된 파일 전체.
- Depends on (task ids): `triage-plan`
- Write scope: `claude/agents/ui-designer.md`, `agents/ui-designer.md`, `skills/pota-work/roles/ui-designer.md`, `.claude-plugin/plugin.json`, `.codex-plugin/plugin.json`, `plugin.json`, `package.json`, `skills/pota-plan/delegation.md`, `skills/pota-work/delegation.md`, `test/*.test.mjs`, `README*.md`, `docs/memory/policy-surfaces.md`
- Tool readiness requirement: `node`, `npm`, `tsc` (OK)
- Dry-run or check command: `node --test test/host-roles.test.mjs test/docs-package-hardening.test.mjs test/plugin-manifests.test.mjs test/contract-parity.test.mjs`
- Module acceptance verification: `node --test test/host-roles.test.mjs test/docs-package-hardening.test.mjs test/plugin-manifests.test.mjs test/contract-parity.test.mjs`
- Surface integration verification: `npm run check`
- Required evidence records: `moduleAcceptance`, `surfaceIntegration`

### Task 2: verify full check, manifests, and plugin validation

- Task ID: `verify`
- Initial status: `pending`
- Requested model: `pro` (main session)
- Effective model: `gemini-4-neon-medium`
- Requested reasoning effort: `medium`
- Effective reasoning effort: `inherited`
- Contract: 전체 테스트(`npm run check`), `node scripts/pota.mjs doctor`, `claude plugin validate .`, `HOME=<tmp> agy plugin validate .`, `PLAN.md` 완료 목록 이동 및 `pota plan check --strict` 검증을 수행한다.
- Depends on (task ids): `implement`
- Module acceptance verification: `npm run check`
- Surface integration verification: `node scripts/pota.mjs doctor` 및 호스트 플러그인 validate (`claude`, `agy`)
- Required evidence records: `moduleAcceptance`, `surfaceIntegration`

### Task 3: release `2.9.0` to `dev` and `main`, tag `v2.9.0`, and back-merge to `dev`

- Task ID: `deliver`
- Initial status: `pending`
- Requested model: `pro` (main session)
- Effective model: `gemini-4-neon-medium`
- Requested reasoning effort: `medium`
- Effective reasoning effort: `inherited`
- Contract: `feat/ui-designer-agent-2.9.0` 커밋·푸시 → `dev` PR 생성·CI `check` 통과·head SHA 고정 병합 → `dev`→`main` PR 생성·CI `check` 통과·head SHA 고정 병합 → 병합 커밋에 `v2.9.0` 태그 생성 및 푸시 → `main`을 `dev`로 역병합하여 동기화.
- Depends on (task ids): `verify`
- Required evidence records: `endState` (`origin/main`에 커밋 반영 및 `v2.9.0` 태그·`origin/dev` 동기화 확인)

## Learnings

- L1 (`implement`): `test/plugin-manifests.test.mjs`는 `manifest.agents` 목록을 하드코딩하고 `git ls-files --cached -z`로 추적 여부를 검사하므로, `.claude-plugin/plugin.json`에 새 에이전트를 추가하면 `git add` 후 `npm run check`가 통과한다.

## Evidence

- Dry-run or check: `git add` 후 집중 테스트(35/35) 및 `npm run check`(603/603) 통과, `node scripts/pota.mjs doctor`, `claude plugin validate .`, `HOME=<tmp> agy plugin validate .` 통과
- Tool readiness: `node`, `npm`, `typescript-language-server`, `tsc` 모두 OK (`pota toolcheck` exit 0)
- Tests: `node --test test/host-roles.test.mjs test/docs-package-hardening.test.mjs test/plugin-manifests.test.mjs test/contract-parity.test.mjs` (35/35 pass), `npm run check` (603/603 pass)
- Module acceptance: `goal verify` 통과 (`implement`, `verify`)
- Surface integration: `goal verify` 통과 (`implement`, `verify`)
- Goal final review evidence record: `goal finish`로 기록 예정 (`deliver` 완료 시)
- Memory promotion: `docs/memory/policy-surfaces.md` (표면 지도 agent 열 `{explorer,ui-designer,worker}` 갱신 완료)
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
- [ ] Goal completed, or an explicit paused/blocked/cancelled reason was recorded
