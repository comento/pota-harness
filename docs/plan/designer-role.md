# Plan: designer-role

## Plan Phase

- Initial: decision-complete for `triage-plan`; not implementation-ready. (완료)
- Finalized: decision-complete for implementation after planned triage.

## Goal

`ui-designer`를 `designer`로 바꾸고, 화면 UI에 더해 SVG 아이콘·일러스트·캐릭터·모션과 비트맵 이미지까지 맡긴 뒤 2.18.0으로 릴리스한다.

- Plan ID: `docs/plan/designer-role.md`
- Runtime resources: `pota://` resources resolved by the installed Pota version; do not record a user-specific absolute plugin path.
- Required goal evidence: `finalReview`
- Terminal state: `completed`, `paused`, `blocked`, or `cancelled` (an `active` goal is never complete).

## Request Brief

- Original request: "ui-designer 역할을 좀 더 확대했으면 좋겠는데, 가능할까?" → "나노바나나3가 추가되면서 그래픽 디자이너 역할도 수동으로 할당해서 썼었거든" → "ui-designer -> designer 로 해도 될까 싶어서" → "실제로 pota-web-agent에서 만들었었어" → "릴리스까지 진행"
- Interpreted outcome: 에이전트 이름은 `designer`이고 화면 UI와 그래픽 제작을 함께 맡는다. 업무 로직·API·상태 계약과 구조 설계(`heavy-design`)는 맡지 않는다. Gemini 전송 동의 문장은 그래픽까지 넓히고, 옛 문장에만 동의한 사용자에게는 다시 묻는다.
- End state: `dev`·`main` 병합, `v2.18.0` 태그, 이 컴퓨터의 플러그인 업데이트
- Scope: 역할 3표면, Claude manifest, 두 `delegation.md`, `scripts/pota-agy-delegation.mjs`, `scripts/pota.mjs`, `scripts/pota-state.mjs`, `hooks/dag-events.mjs`, README 8개, 관련 테스트, memory 노트, 버전 표면.
- Non-scope: Gemini Helium 분류 추가(별도 제안, 답 없음), 모델 라우팅, hook 선언 파일, 사용자 설정을 에이전트가 직접 바꾸는 일.
- Prior records: `docs/plan/ui-designer-agent.md`, `docs/plan/ui-designer-agy-permissions.md`(셸은 `ls`·`git ls-files`만), `docs/plan/agy-consent.md`(한 번 묻고 기억). 이 결정들은 유지한다.
- Real-world observations: `pota-agent`에서 `ui-designer`가 `agy`로 캐릭터 모션(12-15, 12-18)과 파비콘 SVG(12-18)를 만들었다. 비트맵은 12-04에 Antigravity 앱에서만 만들었고 `agy` CLI로 만든 기록은 없다.
- Verification split:
  - Machine-verifiable (How open to AI): 집중 테스트, `npm run check`, `claude plugin validate .`, 임시 저장소의 실제 `agy` 실행
  - Human-judged (observation aid + approvalGate): none
- Assumptions:
  - A1 (confirmed): 이름은 `designer`다.
  - A2 (inferred): 옛 이름의 에이전트 파일은 남기지 않는다. 진행 표시와 동의 확인 코드만 옛 이름도 인식한다.
  - A3 (inferred): `pota agy allow`는 Pota가 넣었던 옛 문장을 새 문장으로 바꾼다. 사용자가 직접 쓴 다른 문장은 건드리지 않는다.
- Implicit requirements: 3표면 본문 동일, README 8개 같은 구조, `design` task와 혼동 방지 문장, 비트맵을 못 만들면 다른 결과물로 바꾸지 않고 보고.
- Open questions: none
- Steering log:
  - S1 (addition): "orca hook을 지우고 해봐" -> 이 컴퓨터의 전역 `agy` hook에서 Orca 항목을 지우고(백업 유지) 비트맵 시험을 다시 한다. 결과로 비트맵 지원 범위를 정한다.
- Current request (as of S1): 위 Interpreted outcome. 재시험에서 비트맵 생성이 되었으므로 비트맵도 `agy`로 맡긴다. hook이 막는 컴퓨터에서는 다른 결과물로 바꾸지 않고 이유와 이미지 지시문을 보고한다.

## Memory Inputs

- `MEMORY.md`, `docs/memory/policy-surfaces.md`, `docs/memory/release-process.md`, `docs/memory/delegation-model-routing.md`
- Related completed plans: `docs/plan/ui-designer-agent.md`, `docs/plan/ui-designer-agy-permissions.md`, `docs/plan/agy-consent.md`
- Design source: none

## Model Guidance

- Applied model family: Claude. 응답과 문서는 한국어, 에이전트가 읽는 정책 문구는 영어.

## Reasoning Effort Profile

- Light Path: planning=`medium`, implementation=`medium`, verification=`medium`.

## Complexity Triage

- Selected path: Light Path
- Selection rationale: 이미 있는 역할 문서, 위임 규칙, 동의 문장의 변경이다.
- Checkpoint ledger:
  - Request checkpoint: Light(잠정).
  - Planning checkpoint: Light. 이름이 박힌 코드는 세 곳뿐이고 새 파일이나 계층이 없다.
  - Code checkpoint: Light. `pota-agy-delegation.mjs` 전체, `implementerType`, `IMPLEMENTER_AGENT`와 고정 테스트를 확인했다.
- Heavy Path signals checked:
  - New directory/module/layer: none: 역할 파일 3개의 이름만 바뀐다.
  - New domain model/service/abstraction: none: 함수 추가 없이 문장 교체와 이름 판정만 바뀐다.
  - Security/auth/session: none: 사용자의 동의 범위 문장이 넓어지지만 동의 없이는 옛 동의도 통과하지 않는 더 엄격한 쪽이다.
  - External API/message queue/payment: none: 이미 있는 `agy` 호출이다.
  - DB schema/migration, concurrency: none: 저장 형식은 그대로다.
  - Cross-domain refactor: none.
  - Explicit extra-care signal: none.
- Omitted delegation in Light Path: `worker` 생략. 시험 결과와 사용자 결정이 이 대화에 있고 문구가 거기에 직접 의존한다.

## Tool Readiness

- Detected stack: JavaScript, TypeScript
- Toolcheck command: `node "<pluginRoot>/scripts/pota.mjs" toolcheck --root <repo>`
- Missing tools: none

## 실측 결과 (`agy` 1.6.0, 2026-12-21, 임시 저장소, `gemini-4-neon-medium`)

| 조건 | 결과 |
| --- | --- |
| Orca hook 있음, `image-generator` 서브에이전트 | 거부(`Subagent`), 종료 0, 빈 응답 |
| 같은 대화를 서브에이전트 없이 이어서 실행 | 메인 에이전트에 `generate_image`가 없어 만들 수 없음 |
| Orca hook 있음, `generate_image`만 가진 임시 에이전트를 `--agent`로 실행 | 거부(`GenerateImage`) |
| Orca hook 제거, 서브에이전트, 저장 위치까지 지시 | 이미지 생성 성공(흰 배경 JPG). 변환·복사는 셸 제한으로 거부 |
| Orca hook 제거, 투명 배경을 요청하고 파일은 그대로 두라고 지시 | 2/2 성공, 46~47초, 1024x1024 RGBA PNG(투명 61%, 82%) |
| Antigravity 네이티브 `designer`, `tools`에 `generate_image` 없음 | 도구가 없어 만들지 못하고 `Image needed:` 보고 |
| 같은 역할, `tools`에 `generate_image` 추가 | 2/2 성공, 60~73초, 저장 위치까지 복사, 1024x1024 RGBA PNG. 모델은 `gemini-nano-banana-3`(503 뒤 1회 재시도 포함) |

- 결과 파일은 저장소가 아니라 `~/.gemini/antigravity-cli/brain/<conversation>/`에 생긴다. 호스트가 옮긴다.

## Module Tasks

### Task 1: 구현

- Task ID: `implement`
- Module acceptance verification: `node --test test/host-roles.test.mjs test/agy-delegation.test.mjs test/doctor.test.mjs test/dispatch-sync.test.mjs`
- Surface integration verification: `npm run check`

### Task 2: 검증

- Task ID: `verify`
- Depends on (task ids): `implement`
- Module acceptance verification: `claude plugin validate .`
- Surface integration verification: 작업 사본 플러그인으로 `pota:designer`를 실제 실행

### Task 3: 배포

- Task ID: `deliver`
- Depends on (task ids): `verify`
- Required evidence records: `endState`

## Learnings

- Antigravity 커스텀 에이전트는 `tools`에 적은 도구만 받는다. 역할 본문에 새 도구를 쓰게 하면 `agents/*.md`의 `tools`도 같이 고친다.
- `agy -p`의 메인 에이전트에는 `generate_image`가 없다. 전역 hook이 `ask`를 답하면 이미지 경로가 모두 막힌다.
- 투명 배경은 지시문에서 `generate_image`에 요청하라고 적어야 PNG 알파로 나온다. 그러지 않으면 흰 배경 JPG가 나올 수 있다.
- Memory promotion: `docs/memory/policy-surfaces.md`(비트맵 규칙, 동의 문장 교체), `docs/memory/hook-context.md`(옛 이름 인식), `MEMORY.md` 결정 기록.

## Evidence

- `implement`: 집중 테스트 75개 중 이름 정렬 기대값 1개만 실패해 고쳤고, 이후 `npm run check` 742/742 통과.
- `verify`: `claude plugin validate .` 통과, `HOME=<임시> agy plugin validate .` 통과(기존 경고 1개: `hooks/hooks.json`은 agy가 읽지 않음), `plan check`·`memory check` 통과.
- 실제 실행(임시 저장소): 역할 명령으로 SVG 캐릭터 생성 성공(62초, 지정 색·`prefers-reduced-motion` 포함). 작업 사본 플러그인의 `pota:designer` 호출은 옛 동의 때문에 멈추고 다시 물었다. `AGY: unavailable`에서 비트맵을 시키면 파일을 만들지 않고 `Image needed:`를 보고했다.
- 독립 리뷰(`pota:explorer`, `opus`): 릴리스를 막을 결함 없음. 비트맵 실패 처리 문구 3건(모든 실패 사유 포함, 거절 안내의 비트맵 예외, `ESCALATE:`와의 충돌)을 고쳤다. 기존 결함 1건은 범위 밖으로 남겼다: `pota agy allow`가 설정 쓰기에 실패해도 거절 기록이 먼저 지워져 다시 묻게 된다. (2.18.1에서 수정, comento/pota-harness#118)
- 배포: comento/pota-harness#115 → `dev`(`f2e370b`), comento/pota-harness#116 → `main`(`cf8bdaa`), 태그 `v2.18.0`. 두 PR 모두 CI 8개 통과. 로컬 플러그인 2.17.1 → 2.18.0, `doctor` 정상.
- 릴리스 뒤 확인: 사용자가 새 동의를 허용한 다음 Claude Code의 `pota:designer`가 투명 PNG를 끝까지 만들었다(85초, 투명 88%).
- 확인하지 못한 것: Codex에서의 실행.

## Status

- [x] Planned
- [x] Implemented
- [x] Module acceptance passed
- [x] Surface integration passed
- [x] Reviewed
- [x] Delivered
