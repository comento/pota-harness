# Plan: plugin-auto-update

## Plan Phase

- Initial: decision-complete for `triage-plan`; not implementation-ready.
- Finalized: decision-complete for implementation after planned triage (`heavy-design`에서 세부 설계·인터페이스 확정 및 `planReview` 승인 후 구현 진입).
- Codex UI synchronization: Antigravity 호스트에는 Codex `update_plan`/`create_goal` 도구가 없어 대신 `update_steps`와 `open_pota_dag`로 동기화한다.

## Goal

Claude Code, Codex, Antigravity 세 호스트 중 **각각 실제로 Pota 플러그인이 설치된 호스트만** SessionStart 시 백그라운드로 안전하게 최신 버전을 확인·업데이트하고, opt-out·cooldown/backoff·lock·세션 알림·`pota doctor` 진단을 제공한다.

- Goal ID: `goal-990ddfb1-f7dc-4259-9878-5579d229198d`
- Plan ID: `docs/plan/plugin-auto-update.md`
- Runtime resources: `pota://` resources resolved by the installed Pota version; do not record a user-specific absolute plugin path.
- Completion criteria (advisory text; Pota does not enforce it — completion is gated only by required evidence): 3호스트 중 설치된 호스트의 Pota 플러그인만 안전하게 백그라운드 자동 업데이트되며 opt-out·backoff·lock·알림·테스트·문서가 검증됨
- Required goal evidence: `finalReview`
- Terminal state: `completed`, `paused`, `blocked`, or `cancelled` (an `active` goal is never complete).

## Request Brief

- Original request: "자동 업데이트가 되도록 해줘" → 선택: "Pota 플러그인 코드 자체에 자동 업데이트 기능 구현 (pota-harness 저장소에 기능 추가)" + "셋다" + "각각 설치된 것만 자동업데이트가 되게 되면 돼"
- Interpreted outcome: Claude Code, Codex, Antigravity 세 호스트 모두 Pota 2.x 호스트 네이티브 플러그인 자동 업데이트를 지원하되, 각 호스트의 SessionStart는 **자기 호스트에 Pota 플러그인이 실제로 설치되어 있을 때만** 백그라운드에서 해당 호스트의 공식 플러그인 명령으로 업데이트한다(미설치 호스트에 새로 설치하지 않으며, 로컬 개발 체크아웃에서 실행될 때도 건드리지 않는다).
- End state: verified local change (사용자 요청은 저장소 기능 구현까지이며 커밋·PR·릴리스는 명시적으로 요청하지 않음; `Prior records`의 릴리스는 별도 요청/스티어링 시 진행)
- Scope:
  - 신규 모듈 `scripts/pota-plugin-auto-update.mjs` (설치 여부 판별, 원격 최신 버전 확인, 호스트별 CLI 업데이트 실행, 상태/lock/cooldown/backoff, opt-out, 알림 생성)
  - SessionStart hook 배선 (`scripts/pota-state.mjs`, `scripts/pota-state-antigravity.mjs`, `scripts/pota-state-context.mjs`)
  - 진단 표시 (`scripts/pota-doctor.mjs`), `package.json` `check` 스크립트 등록
  - 자동화 테스트 (`test/plugin-auto-update.test.mjs` 및 기존 hook/README 테스트 정합성)
  - 동반 문서 (README 8개, `docs/memory/lifecycle-install.md`, `docs/memory/hook-context.md`)
- Non-scope:
  - 1.x npm 설치본 자동 업그레이드(`pota auto-upgrade`, `POTA_AUTO_UPGRADE`) 부활 — 2.0.0 제거 계약 유지
  - 플러그인 루트 디렉터리 내부에 파일 쓰기 (Codex hook 해시 신뢰 및 호스트 소유 원칙 준수; 상태는 `<POTA_HOME>` 아래에만 기록)
  - 미설치 호스트에 Pota 플러그인을 새로 설치하는 동작
  - 버전 범프, git 커밋/푸시, PR/릴리스 (별도 요청 시 진행)
- Prior records:
  - `pota plan steering` 확인: 과거 기능 계획에서 구현 후 릴리스·로컬 설치본 업그레이드가 별도 스티어링으로 추가된 이력(`request-brief-steering` S2/S3, `plugin-native-install` S2)과 호스트별 독립 버전 정책(`plugin-native-install` S1) 확인. 이번 요청은 "코드 자체에 구현"까지만 명시해 `End state`를 verified local change로 둔다.
  - `docs/memory/lifecycle-install.md`: 3호스트 설치 경로·업데이트 명령(`claude plugin marketplace update pota-harness && claude plugin update pota@pota-harness`, `codex plugin marketplace upgrade pota-harness`, `agy plugin install https://github.com/comento/pota-harness`), 플러그인 루트 쓰기 금지, `pota-lifecycle-lock.mjs` lock 규약, `POTA_COMMENT_CHECKER`와 같은 `config.json`+env opt-out 패턴 확인.
  - `docs/memory/hook-context.md`: SessionStart 캡슐 순서(`Pota CLI:` → `Pota model ceiling:` → `Pota main model:` → 이전 알림), 알림 240자 예산, 오류 삼킴(fail-open), 라이브러리 기본값은 env/네트워크 미사용 원칙 확인.
  - `docs/memory/policy-surfaces.md` & `test/readme-plugin-install.test.mjs`: README 8개에 `POTA_AUTO_UPGRADE`·`auto-upgrade`(1.x npm 용어) 금지 제약 확인 → 새 설정·문서는 `POTA_PLUGIN_AUTO_UPDATE` / `pluginAutoUpdate` / "auto-update" 용어를 사용해 1.x 제거 계약과 충돌하지 않게 설계한다.
  - `docs/plan/auto-upgrade-pota-home.md`: 1.x 자동 업그레이드의 체크 주기, detached runner, lock, backoff, 1회성 알림 설계 경험 참조.
- Assumptions:
  - A1 (confirmed): 대상 호스트는 Claude Code, Codex, Antigravity 세 호스트 모두이며, 각 호스트에 실제로 설치된 것만 업데이트한다(사용자 응답: "셋다", "각각 설치된 것만 자동업데이트가 되게 되면 돼").
  - A2 (evidence): 1.x 제거 테스트(`test/readme-plugin-install.test.mjs:80-83`)가 `POTA_AUTO_UPGRADE`와 `auto-upgrade`를 금지하므로, 새 호스트 플러그인 자동 업데이트는 `POTA_PLUGIN_AUTO_UPDATE` env와 `config.json` `"pluginAutoUpdate": false`를 사용한다.
  - A3 (evidence): `runStateResult` 라이브러리 기본값은 네트워크/외부 프로세스를 시작하지 않으며, CLI 진입부(`scripts/pota-state.mjs`, host `claude|codex`)와 Antigravity 어댑터(`scripts/pota-state-antigravity.mjs`, host `antigravity`)만 명시적으로 활성화 옵션을 전달한다(`pota-comment-checker.mjs`의 `autoFetch` 패턴 동일).
  - A4 (inferred): `End state`는 로컬 구현 및 전체 검증(`npm run check`) 통과까지다. 커밋·PR·릴리스는 사용자가 별도로 요청할 때 진행한다.
- Implicit requirements:
  - **보안·무결성**: 원격 응답(GitHub `package.json` 또는 release/tag)은 엄격한 semver 검증 후에만 비교하며, 현재 설치 버전보다 높을 때만(다운그레이드 금지) 호스트 공식 CLI를 실행한다. 임의 셸 명령 실행(`shell: true`) 금지, 고정된 인자 배열(`execFile`/`spawn`)만 사용한다.
  - **설치 여부 확인(새로 설치 금지)**: 각 호스트의 설치 경로 및 호스트 CLI 목록/설정으로 해당 호스트에 Pota 플러그인이 실제로 설치되어 있는지 확인하고, 로컬 개발 체크아웃이나 미설치 상태에서는 아무것도 실행하지 않는다.
  - **동시성·lock·성능**: SessionStart hook은 10초 예산이므로 네트워크·호스트 CLI 실행은 반드시 detached 자식 프로세스로 분리한다. 다중 세션 동시 실행은 `<POTA_HOME>/plugin-update/` 아래 전용 lock과 체크 주기(예: 6시간)·실패 backoff(1시간~24시간)로 제어한다.
  - **플러그인 루트 무결성**: 플러그인 루트 안에는 어떤 파일도 쓰지 않는다(상태·lock·알림 claim은 모두 `<POTA_HOME>/plugin-update/`에 저장).
  - **Codex hook 재승인 안내**: Codex 업데이트 성공 알림에는 `/hooks` 재승인 필요 안내를 포함한다.
  - **테스트 격리**: 모든 테스트는 임시 `HOME`/`POTA_HOME`과 mock `fetch`/CLI 대역(`POTA_CLAUDE_CLI`, `POTA_CODEX_CLI`, `POTA_AGY_CLI` 등)으로 격리하며 실제 홈 디렉터리나 외부 네트워크를 건드리지 않는다. 기존 hook spawn 테스트들이 의도치 않은 네트워크/CLI 실행을 하지 않도록 보장한다.
  - **동반 산출물**: README 8개(`## Install` 절), `docs/memory/lifecycle-install.md`, `docs/memory/hook-context.md`, `package.json` `check` 스크립트, `pota doctor` 출력.
- Open questions: none
- Steering log:
- Current request (as of S0): Claude Code, Codex, Antigravity 세 호스트 모두에서 각각 실제로 설치된 Pota 2.x 플러그인만 SessionStart 시 백그라운드로 안전하게 자동 업데이트되도록 `pota-harness` 저장소에 구현하고 검증한다.

## Whole Work

- Outcome: 3호스트(Claude Code, Codex, Antigravity) 각각에 실제로 설치된 Pota 플러그인만 백그라운드로 최신 버전 확인 및 업데이트를 수행하고, 다음 세션에 1회성 알림을 제공하며, opt-out·backoff·lock·doctor 진단을 갖춘다.
- Affected surfaces:
  - `scripts/pota-plugin-auto-update.mjs` (신규)
  - `scripts/pota-state.mjs`
  - `scripts/pota-state-antigravity.mjs`
  - `scripts/pota-state-context.mjs`
  - `scripts/pota-doctor.mjs`
  - `package.json`
  - `test/plugin-auto-update.test.mjs` (신규)
  - `test/session-start-migration.test.mjs`, `test/antigravity-hooks.test.mjs`, `test/doctor.test.mjs`, `test/readme-plugin-install.test.mjs` (필요 시 보강)
  - `README.md`, `README.{ko,ja,zh,es,fr,de,pt}.md`
  - `docs/memory/lifecycle-install.md`, `docs/memory/hook-context.md`
- Task classification: Heavy Path.
- Sub-tasks: `triage-plan` → `heavy-design` → `auto-update-core` → `hook-wiring` → `docs-and-memory` → `verify`.

## Memory Inputs

- `MEMORY.md`
- `docs/memory/lifecycle-install.md`
- `docs/memory/hook-context.md`
- `docs/memory/policy-surfaces.md`
- `docs/memory/delegation-model-routing.md`
- Related completed plans: `docs/plan/auto-upgrade-pota-home.md`, `docs/plan/plugin-native-install.md`

## Model Guidance

- Applied model family: Antigravity (`flash_lite`/`flash`/`pro`).
- Referenced guidance:
  - `pota://docs/model-guidance/README.md`
- Rationale: 현재 호스트가 Antigravity CLI이다.
- Role-specific adjustment: `heavy-design`은 strongest(`pro`), `planReview`·구현(`worker`)·최종 검증(`verify`)은 stronger(`pro`)로 dispatch한다.
- User-visible response and artifact locale: 한국어 (`ko`).

## Reasoning Effort Profile

- Model: Antigravity tier (`pro` for design/Heavy implementation/review/verify).
- Heavy Path: planning/review=`high`, implementation=`high`, final verification/review=`xhigh`.
- Host boundary: Antigravity `invoke_subagent`는 `Model` tier만 받고 effort 옵션이 없으므로 effort는 `inherited`로 기록하고 Heavy 완료 시 `--allow-inherited-effort` 사유를 명시한다.
- Route-change gate: synchronize the plan artifact, repository goal task roadmap through `goal replan`, native UI plan, and reasoning effort profile before edits resume.

## Complexity Triage

- Selected path: Heavy Path
- Selection rationale: 신규 자동 업데이트 모듈 추가, 외부 네트워크(GitHub 원격 버전 확인) 및 호스트 CLI(`claude`, `codex`, `agy`) 실행, 다중 세션 동시성·lock·backoff, 설치 여부 검증(미설치 호스트 보호·로컬 체크아웃 보호), 3호스트 SessionStart hook 배선 및 알림 예산 준수가 모두 포함된다.
- Checkpoint ledger:
  - Request checkpoint: provisional Heavy Path; 요청과 `lifecycle-install.md` 기준 새 모듈·외부 호출·동시성·보안 신호 확인.
  - Planning checkpoint: Heavy Path 확정; `scripts/pota-state.mjs`, `scripts/pota-state-antigravity.mjs`, `scripts/pota-comment-checker.mjs`, `test/readme-plugin-install.test.mjs` 탐색 결과 3호스트 hook 배선·원격 버전 체크·호스트 CLI 실행·1.x 제거 계약 호환성·동시성 lock이 필요함을 확인.
  - Code checkpoint: Heavy Path 유지 (2026-11-30). `heavy-design` 및 `planReview`가 대상 파일·호출부·기존 테스트(`doctor.test.mjs`, `session-start-migration.test.mjs`, `antigravity-hooks.test.mjs`, `readme-plugin-install.test.mjs`)를 실측 확인했고 새 경로 변경 사유 없음.
- Heavy Path signals checked:
  - New directory/module/layer: yes (`scripts/pota-plugin-auto-update.mjs`)
  - New domain model/service/abstraction: yes (3호스트 플러그인 자동 업데이트 상태/스케줄러/설치 판별기)
  - Security/auth/session: yes (원격 버전 검증, 고정 인자 호스트 CLI 실행, opt-out, 미설치/로컬 체크아웃 보호)
  - External API/message queue/payment: yes (GitHub raw/API 원격 버전 조회 + 호스트 CLI 실행)
  - DB schema/migration: no
  - Concurrency/transaction/cache invalidation: yes (전용 lock, check cooldown, failure backoff, 1회성 알림 claim)
  - Cross-domain refactor: yes (`lifecycle-install` + `hook-context` + `policy-surfaces`)
  - Explicit extra-care signal: no
- Heavy Path trigger, if selected: 신규 모듈, 외부 원격/CLI 실행, 동시성/lock, 보안/설치 경계, 다중 도메인 변경.
- Omitted delegation in Light Path, if applicable: N/A
- Pre-implementation decisions (`heavy-design`에서 확정):
  1. **설치 여부 판별(각각 설치된 것만)**: 실행 중인 `pluginRoot`가 각 호스트의 실제 플러그인 설치 위치인지 + 호스트별 설치 마커 확인 규칙(로컬 개발 체크아웃·테스트 임시 경로·미설치 호스트를 확실히 제외하는 조건).
  2. **원격 최신 버전 조회 및 semver 비교**: GitHub `main`의 `package.json` URL(테스트용 env override 포함), timeout, 응답 크기 상한, 엄격한 semver 비교(다운그레이드 금지, prerelease 처리).
  3. **호스트별 업데이트 실행 명령과 타임아웃**:
     - Claude Code: `claude plugin marketplace update pota-harness` → `claude plugin update pota@pota-harness` (`POTA_CLAUDE_CLI` override, `CLAUDE_HOME`→`CLAUDE_CONFIG_DIR` 전달)
     - Codex: `codex plugin marketplace upgrade pota-harness` (`POTA_CODEX_CLI` override)
     - Antigravity: `agy plugin install https://github.com/comento/pota-harness` (`POTA_AGY_CLI` override)
  4. **상태 파일·lock·cooldown·backoff 레이아웃**: `<POTA_HOME>/plugin-update/` 아래 호스트별 상태·lock·1회성 알림 claim 파일 구조, 6시간 체크 주기, 1시간~24시간 지수 backoff, 10분 stale lock 회수.
  5. **opt-out 및 테스트 격리**: `POTA_PLUGIN_AUTO_UPDATE=0|false|off|no`, `config.json` `"pluginAutoUpdate": false`, `runStateResult` 기본값 비활성화(`autoUpdate: { enabled: false }`), 기존 spawn 테스트 영향 분석.
  6. **SessionStart 알림(en/ko, 240자 이하) 및 `pota doctor` 출력**: 업데이트 완료 알림(Claude/Antigravity는 세션 재시작 안내, Codex는 `/hooks` 재승인 안내), 평상시/실패 시 조용한 동작(캡슐 불변).

## Agent Assignments

| Task | Agent | Route | model | dispatch effort |
| --- | --- | --- | --- | --- |
| `triage-plan` | local main session | `heavy` | `pro` (main) | `inherited` |
| `heavy-design` | `explorer` (read-only design) + `explorer` (read-only planReview) | `heavy` | `pro` | `inherited` |
| `auto-update-core` | `worker` | `heavy` | `pro` | `inherited` |
| `hook-wiring` | `worker` | `heavy` | `pro` | `inherited` |
| `docs-and-memory` | `worker` | `heavy` | `pro` | `inherited` |
| `verify` | `explorer` (read-only final review) + local main session (`npm run check`) | `heavy` | `pro` | `inherited` |

## Tool Readiness

- Detected stack: `javascript`, `typescript` (Node ESM, 의존성 없음).
- Toolcheck command: `node "/Users/wknam/.gemini/config/plugins/pota/scripts/pota.mjs" toolcheck --root "/Users/wknam/workspace/pota-harness"`
- Required LSP/symbol tools: `typescript-language-server` (OK)
- Required typecheck/lint/verification tools: `node` (OK), `npm` (OK), `tsc` (OK)
- Missing tools: none
- Install approval: not needed
- Install/bootstrap commands proposed or attempted: none
- Tool blockers: none

## Execution Guardrails

- Test contract first: 각 구현 task는 실패하는 테스트(요구사항·불변식·경계·실패 모드)를 먼저 작성하고 확인한 뒤 최소 구현한다.
- 격리: 모든 테스트는 임시 `HOME`/`POTA_HOME`과 mock `fetch`/CLI 대역을 사용하며 실제 `~/.pota`, `~/.claude`, `~/.codex`, `~/.gemini`와 외부 네트워크를 건드리지 않는다.
- 기존 테스트 약화·삭제 금지.
- Verification loop budget: two passes per task by default.

## Heavy Design

- 설계 모델 ID: `unreported` (읽기 전용 설계, Antigravity `explorer`, `Model: "pro"`)
- Plan review: approve (pro / unreported): 차단 사유 없음; 1.x 제거 계약·3호스트 설치 구조·hook/doctor 호환·검증 명령 모두 저장소 근거와 일치. 구현 시 리뷰 노트 4건 반영(`git add -N`으로 신규 스크립트 인덱스 등록, Claude `settings.json` `enabledPlugins` 및 scope 확인, spawn 전 `POTA_HOME` 생성, README 부수 절 정합성).
- 확인된 호스트 사실(실측 및 저장소 근거):
  - **Claude Code**: `~/.claude/plugins/installed_plugins.json`의 `plugins["pota@pota-harness"][].installPath`가 `~/.claude/plugins/cache/pota-harness/pota/<version>`을 가리키며(예전 버전 디렉터리도 캐시에 공존 가능), 캐시 사본 안에는 `.git` 디렉터리가 없다. `claude plugin list --json` / `claude plugin marketplace list --json`이 `id: "pota@pota-harness"`, `name: "pota-harness"`, `source`를 반환한다. `CLAUDE_CONFIG_DIR`이 실제 CLI 홈 override다(`scripts/pota-legacy-migration.mjs:760`, `.github/workflows/ci.yml:69`).
  - **Codex**: `$CODEX_HOME/plugins/cache/pota-harness/pota/<version>/` 아래에 설치되며(`.github/workflows/ci.yml:78`, `docs/memory/lifecycle-install.md:34`), 캐시 사본에는 `.git`이 없고 `$CODEX_HOME/config.toml`(`CODEX_CONFIG_PATH` override 가능, `scripts/pota-legacy-migration.mjs:113`)에 `[marketplaces.pota-harness]`·`[plugins."pota@pota-harness"]` 구획이 기록된다(`test/support/legacy-install.mjs:60,64`). `codex` 바이너리는 이 환경에 없어 CI 근거·문서 기준으로 설계한다(`docs/memory/lifecycle-install.md:110`).
  - **Antigravity CLI (`agy` 1.5.15)**: `agy plugin install <URL>`이 `<HOME>/.gemini/config/plugins/pota`에 `.git`을 포함한 저장소를 클론·복사해 설치한다(`agy plugin list --json` 실측 `path: "~/.gemini/config/plugins/pota"`, `docs/plan/plugin-native-install.md:661`). 따라서 **Antigravity 설치본에는 `.git` 디렉터리가 정상 존재**하므로, 단순히 `.git` 존재 여부로 로컬 체크아웃을 거부하면 Antigravity 실설치본이 오탐으로 막힌다. 대신 `pluginRoot` 경로 일치·심볼릭 링크 차단·`config.json` 비활성 여부·`agy plugin list --json`으로 판별한다.

### 결정 1 — 호스트별 설치 여부 판별과 로컬 체크아웃·symlink 보호

신규 모듈 `scripts/pota-plugin-auto-update.mjs`가 `detectInstalledPlugin(host, { pluginRoot, env })`를 제공한다.

1. **공통 사전 조건(Fail-closed)**:
   - `host`는 `["claude", "codex", "antigravity"]` 중 하나여야 한다. `"unknown"` 등 그 외 값은 `{ installed: false, reason: "unsupported-host" }`를 반환한다.
   - `pluginRoot`는 실제 존재하는 디렉터리여야 하며, `lstatSync(pluginRoot).isSymbolicLink()`가 참이면 거부한다(`symlink-escape`).
   - 각 호스트의 기준 홈(`claudeDir`, `codexHome`, `agyConfigHome`)부터 `pluginRoot`까지의 모든 경로 컴포넌트에 심볼릭 링크가 없어야 한다(`lstatSync`로 한 단계씩 검사해 개발자가 캐시 경로를 로컬 체크아웃으로 symlink한 경우를 차단; macOS `/var`→`/private/var` 등 기준 홈 상위 OS symlink만 `realpathSync` 비교 시 허용).
   - 현재 버전은 `<pluginRoot>/package.json`을 `readJsonFile`(`scripts/pota-safe-fs.mjs:16-21`, 64 KiB 상한·symlink 거부)로 읽어 `version` 문자열에 엄격한 semver 파서를 통과한 값만 채택한다(`name`은 `"@comento/pota-harness"` 또는 테스트 fixture 호환 `"pota"`).

2. **호스트별 경로 및 마커 규칙**:
   - **Claude Code (`host === "claude"`)**:
     - 기준 디렉터리: `claudeDir = resolve(nonEmpty(env.CLAUDE_CONFIG_DIR) ?? nonEmpty(env.CLAUDE_HOME) ?? join(userHome(env), ".claude"))`.
     - 경로 조건: `realpathSync(pluginRoot)`가 `realpathSync(join(claudeDir, "plugins", "cache", "pota-harness", "pota"))`의 **직계 자식 디렉터리 1단계**(`<ver>`)여야 하고, `<pluginRoot>/.git`이 없어야 한다.
     - 설치 마커(`installed_plugins.json`): `<claudeDir>/plugins/installed_plugins.json`이 일반 JSON 파일로 존재해야 하며, `plugins["pota@pota-harness"]` 배열에 `installPath`의 `realpathSync`가 `realpathSync(pluginRoot)`와 일치하고 `enabled !== false`인 항목이 있어야 한다.
     - 로컬 marketplace 보호(`known_marketplaces.json`): `<claudeDir>/plugins/known_marketplaces.json`이 존재할 때 `"pota-harness".source?.source === "directory"`이면 로컬 개발용 marketplace이므로 `{ installed: false, reason: "local-marketplace" }`로 건너뛴다.
   - **Codex (`host === "codex"`)**:
     - 기준 디렉터리: `codexHome = resolve(nonEmpty(env.CODEX_HOME) ?? join(userHome(env), ".codex"))`, `codexConfig = resolve(nonEmpty(env.CODEX_CONFIG_PATH) ?? join(codexHome, "config.toml"))`.
     - 경로 조건: `realpathSync(pluginRoot)`가 `realpathSync(join(codexHome, "plugins", "cache", "pota-harness", "pota"))`의 **직계 자식 디렉터리 1단계**(`<ver>`)여야 하고, `<pluginRoot>/.git`이 없어야 한다.
     - `config.toml` 보호: `codexConfig`가 존재하면 일반 비-symlink 파일이어야 하며, `[plugins."pota@pota-harness"]`에 `enabled = false`가 있거나 `[marketplaces.pota-harness]`에 `source_type = "local"`이 있으면 건너뛴다.
     - 캐시 상위 버전 스캔: runner 실행 시 `<codexHome>/plugins/cache/pota-harness/pota/*` 중 이미 더 높은 유효 semver 디렉터리(`maxCacheVersion >= remoteVersion`)가 존재하면 열린 구세션 캐시이므로 중복 `upgrade`를 실행하지 않는다.
   - **Antigravity (`host === "antigravity"`)**:
     - 기준 디렉터리: `agyConfigHome = resolve(nonEmpty(env.ANTIGRAVITY_HOME) ?? join(userHome(env), ".gemini", "config"))`.
     - 경로 조건: `realpathSync(pluginRoot)`가 `realpathSync(join(agyConfigHome, "plugins", "pota"))`와 정확히 일치해야 한다.
     - `config.json` 비활성 확인: `<agyConfigHome>/config.json`이 존재하면 일반 비-symlink 파일이어야 하고 `plugins?.pota?.enabled === false`이면 건너뛴다.

### 결정 2 — 원격 최신 버전 조회 및 엄격한 semver 비교

- **원격 소스**:
  - 기본 URL: `DEFAULT_REMOTE_PACKAGE_URL = "https://raw.githubusercontent.com/comento/pota-harness/main/package.json"`
  - 테스트용 override: `env.POTA_PLUGIN_AUTO_UPDATE_URL` 및 함수 인자 `fetchImpl = globalThis.fetch`.
  - URL 허용 규칙: `https:` 또는 loopback(`127.0.0.1`, `localhost`, `[::1]`, `::1`) `http:`만 허용한다(최종 `response.url`도 동일 검사해 비-HTTPS 리다이렉트 다운그레이드 차단).
- **타임아웃·크기 상한·응답 검증**:
  - `FETCH_TIMEOUT_MS = 10_000` (`AbortSignal.timeout`).
  - `MAX_REMOTE_PACKAGE_BYTES = 64 * 1024` (64 KiB). `Content-Length` 헤더와 실제 수신 바이트 양쪽에서 초과 시 즉시 중단한다.
  - JSON 파싱 후 평범한 객체인지, `remote.name === "@comento/pota-harness"`인지, `typeof remote.version === "string"`인지 검증한다.
- **엄격한 semver 비교 (`parseSemver` / `compareSemver`)**:
  - 정규식: `/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?$/`
  - 원격 `prerelease`가 존재하면 자동 업데이트 대상으로 채택하지 않는다(안정 릴리스만 자동 적용).
  - 현재 설치 버전이 prerelease이고 원격이 동일/상위 core 안정 버전이면(`compareSemver(remote, current) > 0`) 업데이트한다.
  - `compareSemver(remote, current) <= 0`이면 다운그레이드 및 재설치를 절대 하지 않고 `up-to-date`로 기록한다.

### 결정 3 — 호스트별 업데이트 실행 명령, pre-flight 검증, 타임아웃

모든 호스트 CLI 실행은 고정된 인자 배열만 사용하며 임의 셸 문자열 결합을 금지한다.

- **CLI 바이너리 해석 & 실행 규약**:
  - `POTA_CLAUDE_CLI` (기본 `"claude"`), `POTA_CODEX_CLI` (기본 `"codex"`), `POTA_AGY_CLI` (기본 `"agy"`). 값이 `"none"`이면 CLI 없음으로 즉시 실패한다.
  - `/\.m?js$/i.test(cli)`이면 `spawnSync(process.execPath, [cli, ...args], { shell: false, ... })`로 실행한다.
  - 그 외 기본 명령은 POSIX에서 `shell: false`, Windows에서 `.cmd` shim 호환을 위해 `shell: process.platform === "win32"`만 허용하되 하드코딩 상수 인자만 전달한다.
  - 공통 실행 옵션: `cwd: potaHome(env)`, `encoding: "utf8"`, `stdio: ["ignore", "pipe", "pipe"]`, `windowsHide: true`, 호출당 타임아웃 `CLI_CALL_TIMEOUT_MS = 60_000`(사전 조회 `list --json`은 `15_000`ms).
- **호스트별 실행 절차(설치 확인 후 업데이트, 미설치 시 신규 설치 금지)**:
  1. **Claude Code (`claude`)**:
     - `childEnv`: `nonEmpty(env.CLAUDE_HOME) && !nonEmpty(env.CLAUDE_CONFIG_DIR)`이면 `{ ...env, CLAUDE_CONFIG_DIR: claudeDir }`, 아니면 `env`.
     - Pre-flight: `claude plugin list --json`에서 `id === "pota@pota-harness"` && `enabled !== false` 확인, `claude plugin marketplace list --json`에서 `name === "pota-harness"` && `source !== "directory"` 확인. 없으면 설치하지 않고 `not-installed`로 종료.
     - 실행: `claude plugin marketplace update pota-harness` → 성공 시 `claude plugin update pota@pota-harness`.
     - Post-check: `claude plugin list --json`(또는 `installed_plugins.json`)을 다시 읽어 `pota@pota-harness`의 새 버전이 `currentVersion`보다 커졌을 때만 `updated` + 알림 기록; 그대로면 `unchanged`.
  2. **Codex (`codex`)**:
     - Pre-flight: lock 획득 후 `detectInstalledPlugin("codex", ...)` 재검증 및 캐시 내 `maxCacheVersion < remoteVersion` 확인.
     - 실행: `codex plugin marketplace upgrade pota-harness`.
     - Post-check: `<codexHome>/plugins/cache/pota-harness/pota/*` 재스캔해 최고 semver가 `currentVersion`보다 커졌으면 `updated` + 알림 기록; 그대로면 `unchanged`.
  3. **Antigravity (`antigravity`)**:
     - Pre-flight: lock 획득 후 `agy plugin list --json` 실행 → 배열 내 `entry.name === "pota"` 및 `entry.enabled !== false` 확인. 없거나 비활성이면 `agy plugin install`을 절대 호출하지 않고 `not-installed`로 종료.
     - 실행: `agy plugin install https://github.com/comento/pota-harness`.
     - Post-check: `<agyConfigHome>/plugins/pota/package.json`을 다시 읽어 버전이 `currentVersion`보다 커졌으면 `updated` + 알림 기록; 그대로면 `unchanged`.

### 결정 4 — `<POTA_HOME>/plugin-update/` 상태·lock·cooldown·backoff·1회성 알림 규약

플러그인 루트 내부에는 어떤 파일도 쓰지 않는다. 모든 상태는 `<POTA_HOME>/plugin-update/` 아래 호스트별로 분리해 저장한다:
- `state-<host>.json`, `<host>.lock`, `notice-<host>.json`, `notice-<host>.claim.<hash>`
- 상수: `SCHEMA_VERSION = 1`, `CHECK_INTERVAL_MS = 6h`, `SPAWN_THROTTLE_MS = 10m`, `BACKOFF_BASE_MS = 1h`, `BACKOFF_MAX_MS = 24h`, `LOCK_MAX_AGE_MS = 10m`, `CLAIM_KEEP_MS = 10m`, `NOTICE_MAX_AGE_MS = 14d`.
- SessionStart가 detached runner(`node "<pluginRoot>/scripts/pota-plugin-auto-update.mjs" run --host <host>`)를 `cwd: potaHome(env)`, `detached: true`, `stdio: "ignore"`, `windowsHide: true` + `child.on("error", () => {})` + `child.unref()`로 띄우고 `lastSpawnedAt`·`lastStatus: "checking"`만 동기 기록한다.
- `notice-<host>.json`은 `notice-<host>.claim.<sha256(previousText).slice(0,16)>`의 배타적 `wx` 생성으로 정확히 1회만 표시하고 `shownAt`을 기록한다.

### 결정 5 — Opt-out, 라이브러리 순수성, 기존 spawn 테스트 격리

- `isPluginAutoUpdateEnabled(env)`: `POTA_PLUGIN_AUTO_UPDATE=0|false|off|no` 또는 `<POTA_HOME>/config.json` `"pluginAutoUpdate": false`면 비활성. 1.x의 `POTA_AUTO_UPGRADE`·`"autoUpgrade"`는 무시.
- `runStateResult` 기본값은 `autoUpdate = {}` (비활성). `scripts/pota-state.mjs` CLI 진입부(`host !== "unknown"`)와 `scripts/pota-state-antigravity.mjs` `session-start`만 `{ enabled: true }`를 넘긴다.
- 기존 spawn 테스트 전수 감사 결과: 모두 `host === "unknown"`이거나 저장소 체크아웃/임시 복사본 경로이므로 `detectInstalledPlugin`이 동기 `false`를 반환하고 `<POTA_HOME>/plugin-update/`를 만들지 않는다.
- `scripts/pota-doctor.mjs`는 `test/doctor.test.mjs`의 `DOCTOR_SCRIPTS` 호환을 위해 `pota-plugin-auto-update.mjs`를 import하지 않고 자체 읽기 전용 헬퍼로 요약한다.

### 결정 6 — SessionStart 알림(en/ko <= 240자), `pota doctor` 줄, README·테스트 계약

- 캡슐 순서: `Pota CLI:` → `Pota model ceiling:` → `Pota main model:` → legacy-migration 알림 → **plugin-auto-update 알림**(`appendNotice(result, line, line)`).
- 알림 문구 (UTF-16 <= 240자):
  - Claude Code / Antigravity:
    - `en`: `Pota: updated the <HostLabel> plugin (<fromVersion> -> <toVersion>). Restart the session to apply the new version.`
    - `ko`: `Pota: <HostLabel> 플러그인을 업데이트했습니다(<fromVersion> -> <toVersion>). 새 버전을 적용하려면 세션을 다시 시작하세요.`
  - Codex:
    - `en`: `Pota: updated the Codex plugin (<fromVersion> -> <toVersion>). Restart the session and re-approve hooks in /hooks if needed.`
    - `ko`: `Pota: Codex 플러그인을 업데이트했습니다(<fromVersion> -> <toVersion>). 세션을 다시 시작하고 필요하면 /hooks에서 hook을 다시 승인하세요.`
- `pota doctor`: 비차단 JSON 필드 `pluginAutoUpdate` 추가, `formatDoctor`에서 `comment-checker:` 줄 **바로 앞**에 `plugin-auto-update: <status>` 출력(`test/doctor.test.mjs:65` 유지).
- README 8개: `POTA_PLUGIN_AUTO_UPDATE=0`, `"pluginAutoUpdate": false`, `auto-update` 용어만 사용(`POTA_AUTO_UPGRADE`, `auto-upgrade` 금지 유지).
- `package.json` `scripts.check`에 `node --check scripts/pota-plugin-auto-update.mjs` 추가.

### 구현 Task별 Test Contract

- **`auto-update-core`**: 3호스트 설치 감지(경로·마커·symlink·로컬 체크아웃·로컬 marketplace 차단), 원격 semver 검증(안정 릴리스만, 다운그레이드 금지, 64 KiB/HTTPS/패키지명 검증), 호스트별 CLI 실행 및 pre-flight/post-check, 미설치 호스트 보호, lock/cooldown(6h)/throttle(10m)/backoff(1h~24h), 1회성 `wx` claim 알림(en/ko <= 240자), opt-out(`POTA_PLUGIN_AUTO_UPDATE`, `pluginAutoUpdate`), `pota doctor` 요약 줄(`comment-checker:` 직전).
- **`hook-wiring`**: `pota-state.mjs`(claude/codex) 및 `pota-state-antigravity.mjs`(antigravity) SessionStart detached spawn + 알림 순서(`legacy-migration` 뒤) + Antigravity 중복 제거, 라이브러리 기본값 비활성, UPS/PostToolUse/Stop/`unknown` 미실행, 평상시/오류 시 바이트 동일·exit 0, 기존 spawn 테스트 무영향.
- **`docs-and-memory`**: README 8개에 `POTA_PLUGIN_AUTO_UPDATE=0`·`pluginAutoUpdate`·자동 업데이트 반영(금지 용어 `POTA_AUTO_UPGRADE`/`auto-upgrade` 부재 유지), `docs/memory/lifecycle-install.md`·`docs/memory/hook-context.md` 갱신, `pota memory check`·`pota plan check` 통과.

## Module Tasks

### Task 0: planned triage and plan finalization

- Task ID: `triage-plan`
- Initial status: `active`
- Requested model: `pro`
- Effective model: `inherited` (main session)
- Requested reasoning effort: `high`
- Effective reasoning effort: `inherited` (main session)
- Contract: 저장소 메모리·과거 계획·코드베이스 탐색 및 `toolcheck` 실행 후 구현 로드맵을 확정한다.
- Required evidence records:
  - `planArtifact`: `pota plan check` exit 0
  - `triageDecision`: `pota toolcheck` exit 0

### Task 1: heavy design and plan review

- Task ID: `heavy-design`
- Initial status: `pending`
- Requested model: `pro` (strongest)
- Effective model: pending
- Requested reasoning effort: `high`
- Effective reasoning effort: `inherited` (Antigravity `invoke_subagent` has no effort option)
- Contract: Pre-implementation decisions 1~6을 저장소 코드 근거로 확정해 `## Heavy Design`에 기록하고, 별도 읽기 전용 리뷰어의 `planReview` 승인을 받는다.
- Depends on (task ids): `triage-plan`
- Write scope: `docs/plan/plugin-auto-update.md`
- Required evidence records:
  - `designRecord`: `pota plan check` exit 0
  - `planReview`: `pota plan check` exit 0

### Task 2: plugin auto-update core module and doctor integration

- Task ID: `auto-update-core`
- Initial status: `pending`
- Requested model: `pro`
- Effective model: pending
- Requested reasoning effort: `high`
- Effective reasoning effort: `inherited`
- Contract: `scripts/pota-plugin-auto-update.mjs` 신규 구현(3호스트 설치 판별, 원격 semver 비교, 호스트별 CLI 실행, lock/cooldown/backoff, opt-out, 1회성 알림), `scripts/pota-doctor.mjs` 상태 줄 추가, `package.json` `check` 등록, `test/plugin-auto-update.test.mjs` 작성.
- Files: `scripts/pota-plugin-auto-update.mjs`, `scripts/pota-doctor.mjs`, `package.json`, `test/plugin-auto-update.test.mjs`, `test/doctor.test.mjs`
- Depends on (task ids): `heavy-design`
- Write scope: `scripts/pota-plugin-auto-update.mjs`, `scripts/pota-doctor.mjs`, `package.json`, `test/plugin-auto-update.test.mjs`, `test/doctor.test.mjs`
- Handoff files: none
- Tool readiness requirement: `node`, `npm`
- Dry-run or check command: `node --check scripts/pota-plugin-auto-update.mjs && node --check scripts/pota-doctor.mjs`
- Module acceptance verification: `node --test test/plugin-auto-update.test.mjs test/doctor.test.mjs`
- Surface integration verification: `node scripts/pota.mjs doctor --json` (임시 `POTA_HOME` 격리)
- Required evidence records:
  - `moduleAcceptance`
  - `surfaceIntegration`

### Task 3: 3-host SessionStart hook wiring and notice integration

- Task ID: `hook-wiring`
- Initial status: `pending`
- Requested model: `pro`
- Effective model: pending
- Requested reasoning effort: `high`
- Effective reasoning effort: `inherited`
- Contract: `scripts/pota-state.mjs`와 `scripts/pota-state-antigravity.mjs`의 SessionStart에 비차단 자동 업데이트 트리거와 1회성 알림을 배선하고, 라이브러리 기본값 비활성화 및 기존 hook 스냅샷/예산 불변을 보장한다.
- Files: `scripts/pota-state.mjs`, `scripts/pota-state-antigravity.mjs`, `scripts/pota-state-context.mjs`, `test/plugin-auto-update.test.mjs`, `test/session-start-migration.test.mjs`, `test/antigravity-hooks.test.mjs`
- Depends on (task ids): `auto-update-core`
- Write scope: `scripts/pota-state.mjs`, `scripts/pota-state-antigravity.mjs`, `scripts/pota-state-context.mjs`, `test/plugin-auto-update.test.mjs`, `test/session-start-migration.test.mjs`, `test/antigravity-hooks.test.mjs`
- Handoff files: none
- Tool readiness requirement: `node`
- Dry-run or check command: `node --check scripts/pota-state.mjs && node --check scripts/pota-state-antigravity.mjs && node --check scripts/pota-state-context.mjs`
- Module acceptance verification: `node --test test/plugin-auto-update.test.mjs test/session-start-migration.test.mjs test/antigravity-hooks.test.mjs`
- Surface integration verification: `node --test test/token-efficiency.test.mjs test/index-context.test.mjs test/main-model-gate.test.mjs test/model-ceiling.test.mjs`
- Required evidence records:
  - `moduleAcceptance`
  - `surfaceIntegration`

### Task 4: documentation and repository memory sync

- Task ID: `docs-and-memory`
- Initial status: `pending`
- Requested model: `pro`
- Effective model: pending
- Requested reasoning effort: `high`
- Effective reasoning effort: `inherited`
- Contract: README 8개에 3호스트 플러그인 자동 업데이트 동작·opt-out(`POTA_PLUGIN_AUTO_UPDATE=0`, `config.json` `"pluginAutoUpdate": false`)을 반영하고(1.x 제거 계약 준수), `docs/memory/lifecycle-install.md`·`docs/memory/hook-context.md` 및 `test/readme-plugin-install.test.mjs`를 갱신한다.
- Files: `README.md`, `README.ko.md`, `README.ja.md`, `README.zh.md`, `README.es.md`, `README.fr.md`, `README.de.md`, `README.pt.md`, `docs/memory/lifecycle-install.md`, `docs/memory/hook-context.md`, `test/readme-plugin-install.test.mjs`
- Depends on (task ids): `hook-wiring`
- Write scope: `README*.md`, `docs/memory/lifecycle-install.md`, `docs/memory/hook-context.md`, `test/readme-plugin-install.test.mjs`
- Handoff files: none
- Tool readiness requirement: `node`
- Dry-run or check command: `node scripts/pota.mjs memory check --root . && node scripts/pota.mjs plan check --root .`
- Module acceptance verification: `node --test test/readme-plugin-install.test.mjs test/docs-package-hardening.test.mjs test/contract-parity.test.mjs`
- Surface integration verification: `node --test test/plugin-manifests.test.mjs test/cli-contract-hardening.test.mjs`
- Required evidence records:
  - `moduleAcceptance`
  - `surfaceIntegration`

### Task 5: final verification and independent review

- Task ID: `verify`
- Initial status: `pending`
- Requested model: `pro`
- Effective model: pending
- Requested reasoning effort: `xhigh`
- Effective reasoning effort: `inherited`
- Contract: 독립 읽기 전용 리뷰(`kind: "review"`)와 전체 저장소 검증(`npm run check`)을 수행하고 goal을 완료한다.
- Depends on (task ids): `docs-and-memory`
- Write scope: `docs/plan/plugin-auto-update.md`
- Tool readiness requirement: `node`, `npm`
- Dry-run or check command: `npm pack --dry-run`
- Module acceptance verification: `node --test test/plugin-auto-update.test.mjs`
- Surface integration verification: `npm run check`
- Required evidence records:
  - `moduleAcceptance`
  - `surfaceIntegration`

## Learnings

- L1 (`auto-update-core`): `git ls-files --cached` 기반 hook 복사 테스트(`test/session-start-migration.test.mjs:193-200`)가 미커밋 신규 스크립트를 포함하려면 `git add -N scripts/pota-plugin-auto-update.mjs`로 인덱스에 등록해야 한다.
- L2 (`verify`): 실제 `claude` CLI에서 `project`/`local` scope 설치본은 `cwd = <projectPath>`에서 `claude plugin list`/`update`를 실행해야 `"enabled": true`와 대상 프로젝트 갱신이 정상 동작하며, `cwd = ~/.pota`에서는 `"enabled": false`를 반환한다. macOS `tmpdir()`의 `/var`→`/private/var` 차이를 고려해 `projectPath` 비교와 반환은 `realpathSync` 정규화를 거쳐야 한다.
- L3 (`docs-and-memory`): `test/readme-plugin-install.test.mjs:80-83`의 1.x 제거 계약(`POTA_AUTO_UPGRADE`, `/auto-upgrade/i` 금지)과 충돌하지 않도록 2.x 호스트 플러그인 자동 업데이트는 `POTA_PLUGIN_AUTO_UPDATE`, `pluginAutoUpdate`, `auto-update` 용어를 사용한다.

## Evidence

- Dry-run or check: `node --check` 19개 스크립트 통과, `node scripts/pota.mjs memory check --root .` OK, `node scripts/pota.mjs plan check --root .` OK, `npm pack --dry-run` OK (239 files).
- Tool readiness: `pota toolcheck --root .` OK (`node`, `npm`, `typescript-language-server`, `tsc` 모두 OK)
- Tests: `npm run check` 통과 (`node --test` 601/601 pass, fail 0, skipped 0); `node --test test/plugin-auto-update.test.mjs` 20/20 pass.
- Module acceptance: `auto-update-core`, `hook-wiring`, `docs-and-memory`, `verify` 모두 `goal verify --kind moduleAcceptance` exit 0.
- Surface integration: `auto-update-core`(`doctor --json`), `hook-wiring`(토큰/인덱스/게이트 테스트), `docs-and-memory`(manifest/CLI 계약 테스트), `verify`(`npm run check`) 모두 `goal verify --kind surfaceIntegration` exit 0.
- Goal final review evidence record: 독립 읽기 전용 최종 리뷰어(`pro` / `unreported`, `aa04d57d-e16a-475b-84d6-a1e436aa75cb`) 1차 리뷰에서 Claude `project`/`local` scope `cwd` 결함 및 Codex 구세션 중복 알림 개선점을 발견(`reject`) → 수정 및 테스트 보강 후 2차 재검토 `VERDICT: approve` → `goal finish` (`finalReview`) 통과.
- Memory promotion: `docs/memory/lifecycle-install.md`, `docs/memory/hook-context.md` 갱신 완료.
- Rule candidates: none
- Verification pass count: 2 (1차 리뷰 결함 수정 후 2차 재검토 통과)
- Blocker after two failed passes: none

## Status

- [x] Planned
- [x] Dry-run or check passed, or not applicable was recorded
- [x] Implemented
- [x] Module acceptance passed
- [x] Surface integration passed
- [x] Reviewed
- [x] Goal completed, or an explicit paused/blocked/cancelled reason was recorded
