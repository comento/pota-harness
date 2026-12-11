# Plan: DAG 터미널 패널 압축 카드와 자식별 연결선

## Plan Phase

- Initial: decision-complete for `triage-plan`; not implementation-ready. (2026-12-11 작성)
- Finalized: decision-complete for implementation after planned triage. (2026-12-11, 아래 `## Complexity Triage`와 `## Module Tasks`)
- Codex UI synchronization: 이 CLI 세션에는 `update_plan`·`create_goal`이 없다. 저장소 goal만 쓴다.

## Goal

Claude Code CLI(터미널)의 DAG 패널을 같은 정보를 더 적은 줄에 더 읽기 쉽게 그린다. 노드 카드를 압축하고, wave 사이 연결선을 자식 카드마다 그린다. Claude 앱(데스크톱·모바일·VS Code)의 SVG 그래프 출력은 한 바이트도 바뀌지 않는다.

- Goal ID: `goal-0cba7522-55ef-423f-b7f7-f12352f8db82`
- Plan ID: `docs/plan/dag-terminal-compact.md`
- Runtime resources: 설치된 Pota 버전이 해석하는 `pota://` 리소스.
- Completion criteria (advisory): 터미널 패널이 압축 카드와 자식별 연결선으로 그려지고, SVG 출력 골든 테스트가 변경 전후 동일하며, 사용자가 전후 비교 미리보기를 승인하고, `npm run check`가 통과한다.
- Required goal evidence: `finalReview`
- Terminal state: `completed`, `paused`, `blocked`, `cancelled`.

## Request Brief

- Original request: "DAG의 TUI가 클로드 앱을 사용하는 것에 비해서 너무 못생겼습니다. 다양한 TUI에 대해서 시장조사를 진행하고 최소 5가지 이상 추천해주세요." 그 뒤 선택: "A안으로 현재 패널 안에서 개선을 하는데 클로드 앱에서 보여주는 DAG에는 영향을 주면 안됨."
- Interpreted outcome: 터미널 패널의 시각 품질을 높이되, 새 의존성 없이 현재 패널(`Box`·`Text`) 안에서 한다. 앱의 SVG 그래프는 그대로다.
- End state: PR(`dev` 대상). 처음에는 local change였고 S3로 확장됐다. 병합과 릴리스는 사용자가 따로 요청하면 한다.
- Scope: `hooks/dag-term.mjs`의 `termGraph`와 그 테스트. 타입 선언(`dag-term.d.mts`)은 공개 시그니처가 바뀔 때만.
- Non-scope: `hooks/dag-svg.mjs`, `dag-layout.mjs`, `dag-model.mjs`, `dag-text.mjs`, `register.tsx`(SVG 분기와 터미널 분기 모두), Codex·Antigravity 화면, 새 npm 의존성, `Raster`·`Image` 사용, 버전 올림과 릴리스, 평가에서 나온 다른 개선(도구 오류 표기, 컨텍스트 압축 증가).
- Prior records: `docs/plan/dag-terminal-graph.md`(현재 박스 그래프를 만든 계획, 텍스트 목록 폴백과 톤 체계를 정함), `docs/plan/claude-dag-panel.md`, `docs/plan/dag-final-evidence.md`. 반복된 후속 요구: 한국어 문구 일관성, 폭 56컬럼 제약.
- Real-world observations: 5개 작업을 현재 렌더러로 그리면 약 30줄이다(카드 4~5줄 + wave 머리글 + 연결선). 간선은 wave마다 `┆▼` 한 줄로 합쳐져 의존 관계를 선이 아니라 `← api, ui, docs` 문구로만 알 수 있다. 시장조사의 공통 패턴: 의미 토큰 색, 색·아이콘·위치 병용, 폭에 따른 폴백, 진행은 채움/빈 칸.
- Verification split:
  - Machine-verifiable (How open to AI): SVG 출력 골든 해시(변경 전후 동일), 공유 모듈과 `register.tsx`의 git diff 0, 터미널 렌더 테스트(폭 24·40·56·80, ko/en, 전각 문자, 노드 1개·0개·다수), `npm run check`.
  - Human-judged (observation aid + approvalGate): "더 예쁜가"는 사람이 판단한다. 관찰 도구는 변경 전후를 같은 시나리오로 ANSI 색까지 출력하는 비교 스크립트(저장소 밖 scratchpad). 판단 원칙은 아래 `Pre-implementation decisions`의 D1~D5. `preview-gate` task가 `approvalGate: true`다.
- Assumptions:
  - A1 (confirmed): 앱의 SVG 그래프는 바뀌면 안 된다. 사용자 지시.
  - A2 (evidence): 터미널 분기는 `register.tsx:1013-1018`에서 `termGraph(...).rows`만 소비하므로 `termGraph`의 반환 형태(`{mode, rows}`, 행은 `TermSpan[]`)를 유지하면 `register.tsx`를 고치지 않아도 된다.
  - A3 (evidence): 색은 `toneProps`가 테마 키(`success`·`suggestion`·`warning`·`error`·`dimColor`)로 매핑한다. 헥스 색이 필요 없다.
  - A4 (evidence, 2026-12-11 확인): 2.1.345 타입 선언(`claude-code.d.ts`)에서 `Raster`는 `RasterProps`(14474행)로 존재하며 "Terminal only for now"이고, 셀 문자는 "one printable width-1 BMP character"만 허용하며 색은 1024쌍까지 그린다. 선언에는 도입 버전 표기가 없고, 2.1.326 선언에도 이미 있었으므로 최소 버전은 2.1.326 이하다. `Text`의 `color`는 `Color = ThemeKey | string`(2396행)이고 "a raw color (a name such as "red", or hex)"를 허용하지만 모르는 값을 어떻게 그리는지는 표면에 달렸다고 적혀 있어 헥스의 터미널 렌더링은 보장되지 않는다. 결론: 한글 제목은 폭 2라서 `Raster`에 넣을 수 없고, 헥스는 보장이 없으므로 이번 범위에서 `Raster`와 헥스 색을 쓰지 않고 테마 키만 쓴다.
- Implicit requirements: 한국어·영어 문구 유지(`messages`), 전각 폭 계산(`cellWidth`), 폭 24 미만의 목록 폴백 유지, 호출 빈도(초당 10회 redraw 한도) 안에서 순수 계산만 한다.
- Open questions: none. 시각 취향은 `preview-gate`에서 묻는다.
- Steering log:
  - S1 (addition): 평가 후 선택 -> "클로드 앱에서 보여주는 DAG에는 영향을 주면 안됨"을 Non-scope와 `svg-guard` task로 반영.
  - S2 (addition): `preview-gate` 응답 "둘째 줄 카드에도 화살표 추가" -> D2를 "첫 카드 줄에만"에서 "카드 줄마다"로 바꾸고 행 수 목표를 20줄에서 22줄로 완화, `term-arrows` task 추가, `preview-gate`는 미승인 상태 유지.
  - S3 (addition): goal 완료 뒤 "TUI 개선에 대해서만 PR 만들어서 올려주고" -> End state를 local change에서 PR(`dev` 대상)로 확장. 세션 평가에서 나온 다른 개선 후보는 이 PR에 넣지 않는다. 버전 올림은 여전히 범위 밖이라 릴리스 PR에서 함께 올린다.
- Current request (as of S0): 터미널 DAG 패널을 현재 패널 안에서 더 보기 좋게 개선한다. 앱의 SVG 그래프는 바꾸지 않는다. (S2: 한 wave의 둘째 줄 이후 카드에도 연결선과 화살표를 그린다.)

## Whole Work

- Outcome: 터미널 렌더러가 압축 카드(3줄)와 자식별 연결선으로 같은 정보를 더 적은 줄에 보여준다.
- Affected surfaces: `hooks/dag-term.mjs`, `test/claude-mod-term.test.mjs`, 신규 `test/dag-svg-golden.test.mjs`. 읽기만 하는 것: `dag-text.mjs`의 `STATE_GLYPH`·`STATE_TONE`·`cardLines`·`roleLine`.
- Task classification: Light 구현 1개, 보호 테스트 1개, 사람 승인 게이트 1개, 최종 검증 1개.
- Sub-tasks, if needed: none.

## Memory Inputs

- `MEMORY.md`
- `docs/memory/policy-surfaces.md`(문구를 바꾸면 함께 고칠 표면 지도. 이번에는 터미널 렌더링 문구만 다루고 정책 문구는 건드리지 않아 읽을 필요가 없었다. 판단 근거: 변경이 `hooks/dag-term.mjs`에 한정됨)
- Related completed plans: `docs/plan/dag-terminal-graph.md`, `docs/plan/claude-dag-panel.md`, `docs/plan/dag-final-evidence.md`
- Design source: `docs/plan/dag-terminal-graph.md`

## Model Guidance

- Applied model family: Claude.
- Referenced guidance:
  - `pota://docs/model-guidance/README.md`
  - `pota://docs/model-guidance/claude.md`
- Rationale: 변경 범위가 한 모듈이고 이미 만든 구조를 다듬는 일이라 Light Path의 `sonnet`·`medium`으로 충분하다.
- Role-specific adjustment: 시각 판단은 모델이 아니라 사람이 한다.
- User-visible response and artifact locale: OS locale(한국어).

## Reasoning Effort Profile

- Model: Light Path. 구현은 balanced `sonnet`, 검증은 메인에서 수행한다.
- Light Path: planning=`medium`, implementation=`medium`, verification=`medium`.
- Host boundary: 모든 dispatch는 Agent `model`과 `effort`를 명시한다(`fork` 금지).
- Route-change gate: 경로가 바뀌면 계획서·`goal replan`·실행 효과 프로파일을 함께 갱신한 뒤 편집을 재개한다.
- `triage-plan`: Requested model `sonnet`(메인), Effective model `claude-sonnet-5-5`, Requested effort `medium`, Effective effort inherited: 메인 세션.
- `svg-guard`·`term-cards`: Requested model `sonnet`, Requested effort `medium`. Effective 값은 dispatch 결과에 기록한다.
- `preview-gate`·`verify`: 메인 세션에서 수행한다. Effective model `claude-sonnet-5-5`.

## Complexity Triage

- Selected path: Light Path.
- Selection rationale: 기존 렌더러 한 모듈 안의 변경이고 새 모듈·추상화·저장 형식·공개 API 변경이 없다. 반환 형태 `{mode, rows}`를 유지한다.
- Checkpoint ledger:
  - Request checkpoint: Light(잠정). 근거: 사용자 요청과 평가 결과, 터미널 분기 격리 확인.
  - Planning checkpoint: Light. `dag-svg.mjs`가 `dag-model`·`dag-layout`·`dag-text`를 import하므로 이 셋은 공유 표면이다. 변경하지 않는 것으로 위험을 제거한다. 새 Heavy 신호 없음.
  - Code checkpoint: Light 확정(2026-12-11, `svg-guard` 편집 직전). `termGraph`는 `register.tsx:1013-1018`에서만 호출되고 `renderDagSvg`는 `register.tsx:1009`에서만 호출된다. 공유 모듈 변경 없이 진행 가능. 새 Heavy 신호 없음.
- Route-change synchronization: 편집 전에는 양방향 변경 가능, 편집 후에는 Light→Heavy 승격만 가능. 변경 시 계획서·`goal replan`·UI 계획을 맞춘다.
- Late promotion: 편집 중 공유 모듈 변경이 필요해지면 Heavy 신호(여러 표면 영향)로 보고 편집을 멈춘 뒤 재계획한다.
- Heavy Path signals checked:
  - New directory/module/layer: 없음
  - New domain model/service/abstraction: 없음
  - Security/auth/session: 없음
  - External API/message queue/payment: 없음
  - DB schema/migration: 없음
  - Concurrency/transaction/cache invalidation: 없음. 단 `svgMemo`는 SVG 분기 전용이며 건드리지 않는다.
  - Cross-domain refactor: 없음
  - Explicit extra-care signal: 없음. "영향을 주면 안 됨"은 범위 제한으로 처리한다.
- Heavy Path trigger, if selected: not selected.
- Omitted delegation in Light Path, if applicable: 설계 검토자·독립 리뷰어 생략. 최종 검증은 메인이 수행한다.
- Pre-implementation decisions:
  - D1 카드: 3줄. 윗줄은 테두리에 `● id`(상태 글리프+id, 굵게, 상태 톤)를 넣고, 가운데는 제목(상태 톤, 최대 2줄), 아랫줄은 테두리에 `← 선행 id`(없으면 역할 줄)를 흐린 톤으로 넣는다. 상태 단어("실행 중" 등)는 카드에서 뺀다. 글리프가 상태를 구별하고 wave 머리글이 개수를 알려 준다.
  - D2 연결선(S2로 개정: 한 wave의 카드 줄마다 그린다. 둘째 줄 이후는 머리글 없이 앞 줄 카드 바로 아래에 연결선 2줄이 온다): wave 사이에 자식 카드 중심마다 `▼`(실행·완료 흐름) 또는 `▽`(대기·차단)를 카드 바로 위에 두고, 그 위 한 줄에 자식 중심들을 잇는 가로선(`─`, 분기 `┬`, 양 끝 `╭` `╮`)을 그린다. 색은 자식별로 그 자식으로 들어오는 간선 상태를 병합해(기존 `CONNECTOR` 우선순위) 정한다. 자식이 하나면 `│`만 쓴다.
  - D3 색: 새 톤을 만들지 않고 기존 `TermSpan.tone`(`plain`·`dim`·`ok`·`run`·`ready`·`bad`)만 쓴다. 테마 키 매핑은 `register.tsx`가 이미 한다.
  - D4 폭: `termBoxLayout`(최소 24, 최대 40, 간격 2)과 폭 24 미만의 목록 폴백(`textRows`)은 유지한다.
  - D5 보호: `dag-svg.mjs`·`dag-layout.mjs`·`dag-model.mjs`·`dag-text.mjs`·`register.tsx`는 diff 0이어야 한다. 신규 골든 테스트가 SVG 출력의 해시를 변경 전 값으로 고정한다.
- Plan review (Heavy only): not applicable.

### Path Criteria

- Light Path: narrow changes inside existing architecture layers.

## Agent Assignments

- `worker`: `svg-guard`, `term-cards`.
- Local main session: `preview-gate`(사용자 상호작용), `verify`.

| Task | Agent | Route | model | dispatch effort |
| --- | --- | --- | --- | --- |
| `svg-guard` | `worker` | `light` | `sonnet` | `medium` |
| `term-cards` | `worker` | `light` | `sonnet` | `medium` |
| `term-arrows` | `worker` | `light` | `sonnet` | `medium` |
| `preview-gate` | main | `light` | inherited | inherited |
| `verify` | main | `light` | inherited | inherited |

## Tool Readiness

- Detected stack: javascript, typescript
- Toolcheck command: `node "<pluginRoot>/scripts/pota.mjs" toolcheck`
- Required LSP/symbol tools: 없음. 변경이 `.mjs`에 한정되고 `.tsx`·`.ts`는 건드리지 않는다.
- Required typecheck/lint/verification tools: `node --check`, `node --test`(`npm run check`)
- Missing tools: `typescript-language-server`, `tsc`(자동 설치 불가: 버전 미고정)
- Install approval: not needed. 이번 변경이 TypeScript 표면을 건드리지 않는다. 필요해지면(예: `.d.mts` 시그니처 변경) 그때 한 번 묻는다.
- Install/bootstrap commands proposed or attempted: none
- Tool blockers: none

## Execution Guardrails

- Test contract first: `svg-guard`가 먼저 변경 전 SVG 해시를 고정한다. `term-cards`는 새 렌더 기대값을 테스트에 먼저 쓰고 기존 테스트의 낡은 기대(박스 5줄 등)를 새 규칙으로 바꾼다. 초기 실패는 새 기대값 테스트에서 난다.
- Token budget: 구현은 `dag-term.mjs`와 테스트만 읽고 쓴다.
- Verification ladder: 집중 테스트 → `npm run check` 1회 → 변경이 없으면 `npm pack --dry-run`(이번에는 패키지 내용 변경이 있으므로 생략하지 않고 정상 실행).
- Evidence freshness: 검증 뒤 변경이 있으면 해당 증거는 낡은 것이다.
- Dry-run or check mode before external-state mutation: 외부 상태 변경 없음. 로컬 파일만 수정.
- Verification loop budget: task당 두 번.
- Failure handling: 한 번 진단 → task 축소 또는 분할 → 두 게이트 재실행 → 두 번째 실패 시 blocker 기록.

## Module Tasks

### Task 0: planned triage and plan finalization

- Task ID: `triage-plan`
- Initial status: `active`
- Requested model: `sonnet`
- Effective model: `claude-sonnet-5-5`
- Requested reasoning effort: `medium`
- Effective reasoning effort: inherited: 메인 세션
- Contract: 조사 범위와 Heavy 기준을 이 파일에 반영해 구현 가능한 개정판으로 만든다.
- Required evidence records:
  - `planArtifact`
  - `triageDecision`

### Task 1: SVG 보호 골든 테스트

- Task ID: `svg-guard`
- Initial status: `pending`
- Requested model: `sonnet`
- Effective model: <dispatch 후 기록>
- Requested reasoning effort: `medium`
- Effective reasoning effort: <dispatch 후 기록>
- Contract: 변경 전 코드에서 `renderDagSvg`가 고정 입력(`ctx`·`epoch` 고정)의 대표 시나리오 3개(완료·실행·대기가 섞인 5개 작업, 8개 작업, 작업 0개 제외 시 노드 1개)에 내는 `source`와 `alt`의 sha256을 테스트에 박는다. 이 테스트는 이후 어떤 task에서도 해시를 갱신하지 않는다.
- Files: `test/dag-svg-golden.test.mjs`(신규)
- Depends on (task ids): `triage-plan`
- Write scope: `test/dag-svg-golden.test.mjs`
- Handoff files: none
- Tool readiness requirement: node
- Dry-run or check command: `node --check test/dag-svg-golden.test.mjs`
- Module acceptance verification: `node --test test/dag-svg-golden.test.mjs`가 변경 전 코드에서 통과한다.
- Surface integration verification: `git diff --quiet -- hooks/dag-svg.mjs hooks/dag-layout.mjs hooks/dag-model.mjs hooks/dag-text.mjs hooks/register.tsx`가 종료 코드 0이다.
- Required evidence records:
  - `moduleAcceptance`
  - `surfaceIntegration`

### Task 2: 압축 카드와 자식별 연결선

- Task ID: `term-cards`
- Initial status: `pending`
- Requested model: `sonnet`
- Effective model: <dispatch 후 기록>
- Requested reasoning effort: `medium`
- Effective reasoning effort: <dispatch 후 기록>
- Contract: 위 D1~D5를 `termGraph`에 구현한다. 반환 형태와 목록 폴백은 유지한다. 예시 시나리오(5개 작업, 폭 56, ko)의 행 수가 현재 약 30줄에서 줄어든다(목표: 22줄 이하, S2 전에는 20줄 이하). 한 줄이 `columns` 셀을 넘지 않는다.
- Files: `hooks/dag-term.mjs`, `test/claude-mod-term.test.mjs`, (필요 시) `hooks/dag-term.d.mts`
- Depends on (task ids): `svg-guard`
- Write scope: `hooks/dag-term.mjs`, `hooks/dag-term.d.mts`, `test/claude-mod-term.test.mjs`
- Handoff files: none
- Tool readiness requirement: node
- Dry-run or check command: `node --check hooks/dag-term.mjs`
- Module acceptance verification: `node --test test/claude-mod-term.test.mjs`
- Surface integration verification: `node --test test/claude-mod.test.mjs test/dag-svg-golden.test.mjs`와 `git diff --quiet -- hooks/dag-svg.mjs hooks/dag-layout.mjs hooks/dag-model.mjs hooks/dag-text.mjs hooks/register.tsx`
- Required evidence records:
  - `moduleAcceptance`
  - `surfaceIntegration`

### Task 2b: 둘째 줄 이후 카드의 연결선 (S2)

- Task ID: `term-arrows`
- Initial status: `pending`
- Requested model: `sonnet`
- Effective model: <dispatch 후 기록>
- Requested reasoning effort: `medium`
- Effective reasoning effort: <dispatch 후 기록>
- Contract: 한 wave의 카드가 여러 줄이면 둘째 줄 이후 카드 줄마다도 같은 모양의 연결선 2줄(bus와 화살표)을 그 줄 바로 위에 그린다. 머리글은 wave당 한 번만 첫 줄 위에 둔다. 카드 중심 열, 자식별 톤, 자식이 하나일 때 `│`, 가운데 `┴`·`┼` 규칙은 첫 줄과 같다. 5개 작업 폭 56 ko 예시는 22줄 이하다.
- Files: `hooks/dag-term.mjs`, `test/claude-mod-term.test.mjs`
- Depends on (task ids): `term-cards`
- Write scope: `hooks/dag-term.mjs`, `hooks/dag-term.d.mts`, `test/claude-mod-term.test.mjs`
- Handoff files: none
- Tool readiness requirement: node
- Dry-run or check command: `node --check hooks/dag-term.mjs`
- Module acceptance verification: `node --test test/claude-mod-term.test.mjs`
- Surface integration verification: `node --test test/claude-mod.test.mjs test/dag-svg-golden.test.mjs`와 보호 파일 5개 `git diff --quiet`
- Required evidence records:
  - `moduleAcceptance`
  - `surfaceIntegration`

### Task 3: 사람 승인 게이트

- Task ID: `preview-gate`
- Initial status: `pending`
- `"approvalGate": true`
- Contract: 변경 전(`git show HEAD:hooks/dag-term.mjs`)과 변경 후 렌더러를 같은 시나리오(5개 작업 폭 56, 8개 작업 폭 56, 폭 40, 폭 80, en)로 ANSI 색까지 출력하는 비교를 사용자에게 보여 주고 승인 또는 수정 의견을 받는다. 거절 시 의견을 `Steering log`에 적고 `term-cards`를 다시 연다.
- Depends on (task ids): `term-arrows`
- Write scope: 없음(저장소 밖 scratchpad의 비교 스크립트만)
- Module acceptance verification: 비교 출력 캡처를 사용자에게 제시했고 승인 응답을 받았다.
- Surface integration verification: 비교 스크립트가 종료 코드 0이다.
- Required evidence records:
  - `moduleAcceptance`

### Task 4: 최종 검증

- Task ID: `verify`
- Initial status: `pending`
- Contract: 전체 점검을 한 번 돌리고 보호 조건을 재확인한다.
- Depends on (task ids): `preview-gate`
- Write scope: 없음
- Module acceptance verification: `npm run check`가 종료 코드 0이다.
- Surface integration verification: `git diff --stat`에 허용 파일(`hooks/dag-term.mjs`, `hooks/dag-term.d.mts`, `test/claude-mod-term.test.mjs`, `test/dag-svg-golden.test.mjs`, `MEMORY.md`, `PLAN.md`, `docs/plan/dag-terminal-compact.md`) 외의 파일이 없다.
- Required evidence records:
  - `moduleAcceptance`
  - `surfaceIntegration`

## Learnings

- L1 (svg-guard): `worker`는 `goal verify`를 호출하지 않으므로 워커가 직접 돌린 검증은 Pota 증거가 아니다. 오케스트레이터가 `goal verify -- <argv>`로 다시 실행해 영수증을 만들어야 한다. 출처: 워커 보고와 `goal status` 영수증.
- L2 (term-cards): `Raster`는 폭 1짜리 BMP 문자만 받으므로 폭 2인 한글 제목을 그릴 수 없다. `Text`의 `color`는 헥스를 허용하지만 터미널 렌더링은 보장되지 않는다. 출처: 2.1.345 `claude-code.d.ts`의 `RasterProps`(14474행)와 `Color`(2396행).
- L3 (preview-gate): 승인 게이트에서 "수정 요청"이 오면 계약이 바뀐다. 계획서의 Steering log와 계약을 먼저 고치고 `goal replan --steer`로 task를 추가한 뒤 구현한다. 이번에는 `term-arrows`가 그렇게 추가됐다.

## Evidence

- Dry-run or check: `node --check hooks/dag-term.mjs` 종료 코드 0(워커 실행). 외부 상태 변경이 없어 별도 dry-run 없음.
- Tool readiness: toolcheck에서 `typescript-language-server`·`tsc` 누락 확인, 이번 변경이 `.mjs`에 한정돼 불필요로 기록
- Tests: `node --test test/claude-mod-term.test.mjs` 18개 통과, `node --test test/claude-mod.test.mjs test/dag-svg-golden.test.mjs` 34개 통과, `npm run check` 종료 코드 0.
- Module acceptance: `svg-guard`, `term-cards`, `term-arrows`, `verify` 각각 `goal verify` 영수증 종료 코드 0. `preview-gate`는 사용자 "승인"(2026-12-11, S2 반영 뒤 두 번째 미리보기)과 비교 스크립트 종료 코드 0.
- Surface integration: 보호 파일 5개(`dag-svg.mjs`, `dag-layout.mjs`, `dag-model.mjs`, `dag-text.mjs`, `register.tsx`) `git diff --quiet` 0, SVG 골든 해시 4쌍 불변, 변경 파일이 허용 목록(`hooks/dag-term.mjs`, `test/claude-mod-term.test.mjs`, `test/dag-svg-golden.test.mjs`, `MEMORY.md`, `PLAN.md`, 이 계획서)뿐임을 음성 대조까지 확인.
- Goal final review evidence record: `goal finish`가 `npm pack --dry-run` 종료 코드 0을 `finalReview`로 기록했다.
- Memory promotion: none: 시각 설계 결정은 이 계획서에 남고, 재발견 비용이 큰 사실만 `MEMORY.md` `## Decisions`에 기록
- Rule candidates: "앱 SVG 그래프는 바꾸지 않는다"를 `MEMORY.md` `## Decisions`에 기록
- Verification pass count: task마다 1회(실패 없음).
- Blocker after two failed passes: none

## Status

- [x] Planned
- [x] Dry-run or check passed, or not applicable was recorded
- [x] Implemented
- [x] Module acceptance passed
- [x] Surface integration passed
- [x] Reviewed (Light Path: 독립 리뷰어는 생략하고, 메인이 워커의 코드·테스트 diff를 직접 읽고 단언 수와 허용 변경을 확인했다)
- [x] Goal completed, or an explicit paused/blocked/cancelled reason was recorded (2026-12-11, `finalReview`: `npm pack --dry-run` 종료 코드 0)
