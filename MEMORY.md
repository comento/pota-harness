# MEMORY

저장소 지식의 색인입니다. Domain Knowledge 아래의 각 줄은 `docs/memory/`의 노트 하나를 가리키며, 지식 자체는 노트에 있습니다. `pota memory index`와 `pota memory check`로 관리합니다.

## Domain Knowledge

- [delegation-model-routing](docs/memory/delegation-model-routing.md): 작업별 모델 4-tier·호스트별 값, effort 라우팅, dispatch 기록과 완료 게이트(effort·설계 모델). 위임 규칙이나 goal assign을 바꿀 때 읽는다.
- [goal-state](docs/memory/goal-state.md): goal 상태 파일 위치·전이·lock·증거 freshness·요청 계약 게이트·스티어링 기록·이력과 cleanup 규칙. goal CLI나 완료 게이트를 바꿀 때 읽는다.
- [hook-context](docs/memory/hook-context.md): hook 캡슐의 상태별 내용·문자 예산, 호스트별 hook 배선, SessionStart 이전 알림, MEMORY.md/PLAN.md 인덱스 형식·검사. hook 문구나 인덱스 CLI를 바꿀 때 읽는다.
- [lifecycle-install](docs/memory/lifecycle-install.md): 호스트별 플러그인 배치·hook 파일, runtime 위치 규칙, 1.x npm 설치본 이전(상태·사유·fail-closed), 한계, CLI exit 규약. 설치·CLI를 바꿀 때 읽는다.
- [policy-surfaces](docs/memory/policy-surfaces.md): 정책 문구를 바꿀 때 함께 고칠 표면 지도(skill·agent·template·manifest·defaultPrompt·README)와 바이트 예산. 문구 변경 전에 읽는다.
- [release-process](docs/memory/release-process.md): 버전 표면 4개, dev→main PR 승격(main 병합이 배포), 병합 뒤 호스트별 확인, 1.5.0 안내 릴리스와 npm 인증. 릴리스 전에 읽는다.

## Decisions

- DAG 터미널 패널(`hooks/dag-term.mjs`) 개선은 Claude 앱(데스크톱·모바일·VS Code)의 SVG 그래프 출력을 바꾸지 않는다. 이유: 사용자가 앱 그래프를 기준으로 삼고 있고 터미널만 투박하다고 판단했다(2026-12-11, `docs/plan/dag-terminal-compact.md`).
- triage 완료 게이트는 차단하되 `--allow-triage-gap <reason>`으로 우회할 수 있게 한다(2.15.0). 이유: 권고만으로는 collabo 세션처럼 로드맵·route가 비어 있는 채 구현이 진행됐고, 우회 없이 막으면 계획 형식이 다른 저장소에서 작업이 멈춘다(사용자 결정, 2026-12-14, `docs/plan/state-sync-steer-triage-gates.md`).
- 계획 task가 열린 채 구현이 시작됐으면 백그라운드 에이전트 대기 Stop을 한 번 차단한다(2.15.0). 이유: 대기 안내는 사용자 화면에만 보여 모델이 상태를 맞추지 않았고(51분 지연), 매번 막으면 완료 알림을 못 받고 헛돈다(사용자 결정, 2026-12-14, 같은 계획).
- 동시에 active일 수 있는 task는 12개까지다(2.16.0, 이전 4개). 이유: 에이전트 6개를 동시에 부른 세션에서 2개의 활성화가 거부돼 DAG가 실제보다 적게 보였다. `writeScope` 겹침 금지는 그대로다(사용자 결정, 2026-12-17, `docs/plan/dag-live-agents.md`).
- `designer`(2.18.0 전 이름 `ui-designer`)의 `agy` 위임은 셸을 `ls`·`git ls-files`만 허용한다. 이유: 읽기·편집·생성은 전용 도구로 되고, `command(*)`를 열면 읽기 금지 파일과 저장소 밖 쓰기가 셸로 우회된다(사용자 결정, 2026-12-17, `docs/plan/ui-designer-agy-permissions.md`).
- `agy`가 자체 서브에이전트를 띄우는 것은 막지 않고, 전역 `PreToolUse` hook(예: Orca)이 있든 없든 위임이 끝까지 동작해야 한다. 이유: 사용자 요구다. hook이 `ask`를 답하면 headless에서 거부되므로 같은 대화를 한 번 이어서 끝낸다(2026-12-17, 같은 계획). 비트맵 이미지는 예외다: 이미지 도구가 서브에이전트에만 있어 이어서 실행해도 만들 수 없으므로 `Image needed:`로 보고한다(2026-12-21, `docs/plan/designer-role.md`).
- `designer`의 Gemini 위임은 Claude Code에서 처음 쓰기 직전에 한 번 묻고, 동의하면 `autoMode.allow`에 한 문장만 추가하며, 거절은 기록해 다시 묻지 않는다(2.17.0). 이유: 사용자가 설정을 직접 고치지 않게 하되, 동의 없이 저장소 파일이 외부로 전송되게 하지 않는다(사용자 결정, 2026-12-17, `docs/plan/agy-consent.md`).
- `ui-designer`를 `designer`로 바꾸고 화면 UI에 더해 SVG·일러스트·캐릭터·모션·비트맵 이미지까지 맡긴다(2.18.0). 이유: 사용자가 이미 그래픽 작업을 이 역할에 맡겨 왔고 Nano Banana 3가 추가됐다. 업무 로직과 구조 설계(`heavy-design`)는 맡지 않는다. UI 편집만 허용한 옛 동의는 다시 묻는다(사용자 결정, 2026-12-21, `docs/plan/designer-role.md`).
- 누락 도구는 이번 작업이 수정하는 언어의 것만 한 번 묻고, 나머지는 최종 보고에 한 줄로 적는다(2.17.1, 2026-11-18의 "누락되면 모두 묻기"를 대체). 이유: 파일 하나만 있어도 그 언어의 도구를 모두 요구해 에이전트들이 질문을 통째로 건너뛰었고, 물어야 할 것까지 묻혔다(사용자 결정, 2026-12-17, `docs/plan/toolcheck-needed-tools.md`).
- Claude Code의 Heavy 설계는 `opus`로 보내고, Fable 5.2보다 새로운 Fable이 에이전트의 시스템 프롬프트에 보이면 `fable`로 보낸다(2.19.0). 이유: 시스템 카드의 FrontierCode 2.0에서 Opus 5.6이 Fable 5.2보다 높고 비용은 약 1/5이다. 전환은 에이전트가 판별해 Pota 릴리스가 필요 없다(사용자 결정, 2026-12-22, `docs/plan/design-model-opus.md`).

## Policy

- Always start work from the `dev` branch.
- Prefer precise repository exploration before implementation.
- Preserve proper nouns, file names, variable names, service names, alert names, MCP tool names, and agent names exactly as written.
- Read only the detailed memory files needed for the current task.
- Write user-visible responses and generated or updated documentation, plans, and memory artifacts in the OS locale unless the user asks for another language.
