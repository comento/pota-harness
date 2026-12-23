# PLAN

작업 계획의 색인입니다. 각 줄은 `docs/plan/`의 계획 하나를 가리키며, 상세 내용과 증거는 계획에 있습니다. 계획 규칙은 `pota-plan` 스킬에 있습니다. `pota plan index`와 `pota plan check`로 관리합니다.

## Active Plans

- [sibling-notice-state](docs/plan/sibling-notice-state.md): 형제 세션 알림이 끝난 세션을 작업 중이라고 말하지 않게 하기

## Superseded Plans

- [Pota 0.2.0 설치본 런타임 릴리스](docs/plan/release-0.2.0-installed-runtime.md): 후속 0.2.1·0.2.2 릴리스로 대체된 미완료 릴리스 계획입니다. 활성 작업으로 취급하지 않습니다.

## Completed Plans

최신 항목이 위에 오며 계획당 한 줄입니다. `pota plan index --archive`는 오래된 항목을 `docs/plan/ARCHIVE.md`로 옮깁니다.

- [pota-cli-zsh-safe](docs/plan/pota-cli-zsh-safe.md): zsh에서도 되는 Pota CLI 호출 안내, 2.19.3 릴리스
- [steering-updates-roadmap](docs/plan/steering-updates-roadmap.md): 스티어링이 goal 로드맵과 DAG에 반영되게 하기, 2.19.2 릴리스
- [claude-5-6-guidance](docs/plan/claude-5-6-guidance.md): Claude 5.6 공식 가이드와 충돌하는 지침 정리, 빠뜨림 방지, 2.19.1 릴리스
- [design-model-opus](docs/plan/design-model-opus.md): Claude Code Heavy 설계를 `opus`로, 5.2보다 새로운 Fable부터 `fable`로, 2.19.0 릴리스
- [designer-role](docs/plan/designer-role.md): `ui-designer`를 `designer`로 바꾸고 그래픽 제작까지 확대, 2.18.0 릴리스
- [toolcheck-needed-tools](docs/plan/toolcheck-needed-tools.md): `toolcheck` 감지 범위 축소, 작업에 필요한 도구만 설치 질문, 2.17.1 릴리스
- [agy-consent](docs/plan/agy-consent.md): `ui-designer`를 처음 쓸 때 Gemini 위임을 한 번 묻고 설정, 2.17.0 릴리스
- [dag-live-agents](docs/plan/dag-live-agents.md): DAG 카드에 실제 에이전트 상태 반영, 동시 실행 상한 12, 2.16.0 릴리스
- [ui-designer-agy-permissions](docs/plan/ui-designer-agy-permissions.md): ui-designer의 agy 위임 권한 실패 수정(세션 전용 설정, 실패 판정, doctor·README 안내)
- [goal-list-sync](docs/plan/goal-list-sync.md): 앱 작업 목록만 진행되고 goal이 멈춘 세션을 턴 중간에 알리기, 2.15.1 릴리스
- [state-sync-steer-triage-gates](docs/plan/state-sync-steer-triage-gates.md): 2.15.0 릴리스. goal 하위 명령 도움말, triage 완료 게이트, 계획 단계 구현 권고·Stop 1회 차단, 스티어 캡슐
- [release-2.14.0](docs/plan/release-2.14.0.md): dev PR #87(DAG 터미널 압축 카드) 병합과 2.14.0 릴리스
- [dag-terminal-compact](docs/plan/dag-terminal-compact.md): DAG 터미널 패널 압축 카드와 자식별 연결선(앱 SVG 불변)
- [github-issues-88-92](docs/plan/github-issues-88-92.md): 열린 GitHub 이슈 5건(#88~#92: 훅 주입량, 서브에이전트 Stop, 백그라운드 대기, 저장소 밖 주석 검사, `!` 명령 인용)을 확인해 2.13.1로 반영했습니다.
- [stored-format-readers-question](docs/plan/stored-format-readers-question.md): 저장 파일 독자를 기본안이 아니라 질문으로 묻기
- [sibling-session-awareness](docs/plan/sibling-session-awareness.md): 같은 체크아웃의 다른 세션 알기와 저장 파일 독자 묻기
- [decision-record-followups](docs/plan/decision-record-followups.md): 재측정에서 남은 약점 수정(코드 전 확인 조건, 기록 일관성, 셸 편집 집계)
- [decision-record-and-objective-triage](docs/plan/decision-record-and-objective-triage.md): harness-eval 측정에서 나온 개선 5개(객관적 발동 신호, 결정 기록, 환경 교훈, 코드 전 확인, 계획 없는 다파일 편집 알림), 릴리스 없음
- [session-goal-other-worktree](docs/plan/session-goal-other-worktree.md): 세션 cwd와 다른 worktree에 있는 goal을 hook이 인식, `2.12.5` 릴리스
- [claude-dag-command](docs/plan/claude-dag-command.md): Claude Code의 `/dag`를 막던 스킬 이름 변경, `2.12.4` 릴리스
