# PLAN

작업 계획의 색인입니다. 각 줄은 `docs/plan/`의 계획 하나를 가리키며, 상세 내용과 증거는 계획에 있습니다. 계획 규칙은 `pota-plan` 스킬에 있습니다. `pota plan index`와 `pota plan check`로 관리합니다.

## Active Plans

- [github-issues-88-92](docs/plan/github-issues-88-92.md): 열린 GitHub 이슈 5건(#88~#92: 훅 주입량, 서브에이전트 Stop, 백그라운드 대기, 저장소 밖 주석 검사, `!` 명령 인용)을 확인하고 수정합니다.

## Superseded Plans

- [Pota 0.2.0 설치본 런타임 릴리스](docs/plan/release-0.2.0-installed-runtime.md): 후속 0.2.1·0.2.2 릴리스로 대체된 미완료 릴리스 계획입니다. 활성 작업으로 취급하지 않습니다.

## Completed Plans

최신 항목이 위에 오며 계획당 한 줄입니다. `pota plan index --archive`는 오래된 항목을 `docs/plan/ARCHIVE.md`로 옮깁니다.

- [stored-format-readers-question](docs/plan/stored-format-readers-question.md): 저장 파일 독자를 기본안이 아니라 질문으로 묻기
- [sibling-session-awareness](docs/plan/sibling-session-awareness.md): 같은 체크아웃의 다른 세션 알기와 저장 파일 독자 묻기
- [decision-record-followups](docs/plan/decision-record-followups.md): 재측정에서 남은 약점 수정(코드 전 확인 조건, 기록 일관성, 셸 편집 집계)
- [decision-record-and-objective-triage](docs/plan/decision-record-and-objective-triage.md): harness-eval 측정에서 나온 개선 5개(객관적 발동 신호, 결정 기록, 환경 교훈, 코드 전 확인, 계획 없는 다파일 편집 알림), 릴리스 없음
- [session-goal-other-worktree](docs/plan/session-goal-other-worktree.md): 세션 cwd와 다른 worktree에 있는 goal을 hook이 인식, `2.12.5` 릴리스
- [claude-dag-command](docs/plan/claude-dag-command.md): Claude Code의 `/dag`를 막던 스킬 이름 변경, `2.12.4` 릴리스
- [dag-final-evidence](docs/plan/dag-final-evidence.md): 끝난 목표의 DAG 패널에 작업별 최종 증거 표시, `2.12.3` 릴리스
- [design-gate-and-plan-index](docs/plan/design-gate-and-plan-index.md): 설계 게이트 과잉 차단 수정과 끝난 계획의 색인 이동, `2.12.2` 릴리스
- [model-fallback](docs/plan/model-fallback.md): 최상위 모델을 쓸 수 없을 때 한 단계 아래 모델로 자동 전환, `2.12.1` 릴리스
- [closing-report-and-eval-gaps](docs/plan/closing-report-and-eval-gaps.md): 재현 경로≠원인 규칙, 완료 보고 규칙, 비코드 과제·판정 수정, sonnet 확인, `2.12.0` 릴리스
- [noncode-verification-and-loop-check](docs/plan/noncode-verification-and-loop-check.md): 비코드 작업의 확인 방법과 반복 처리 규칙, goal 없는 Stop 문장은 측정 뒤 제외, `2.12.0` 릴리스
- [dormant-followups](docs/plan/dormant-followups.md): 계획 경로·측정 도구·긴 루프 측정·미확인 Stop 문장·지연 내려받기·hook 감지 확대·doctor 표시·저장소 밖 한 줄 생략, `2.12.0` 릴리스
- [comment-checker-defer](docs/plan/comment-checker-defer.md): 주석 검사를 코드 수정에만 적용하고 유사 도구가 있으면 물러남, `2.12.0` 릴리스
- [quiet-idle-capsule](docs/plan/quiet-idle-capsule.md): idle 캡슐 한 줄화, 기존 체계 존중, 발견한 이상 확인 규칙, `2.11.0` 릴리스
- [capsule-delivery-experiment-2](docs/plan/capsule-delivery-experiment-2.md): idle 캡슐 전달 방식 2차 실험(큰 요청·긴 세션)과 최종 수정 방안, 릴리스 없음
- [capsule-delivery-experiment](docs/plan/capsule-delivery-experiment.md): idle 캡슐 전달 방식(매 프롬프트 대 세션 시작 1회) 측정 실험, 릴리스 없음
- [progress-roadmap-evidence](docs/plan/progress-roadmap-evidence.md): 진행 보고를 로드맵·끝난 task·증거·다음 task 블록으로, `goal verify --artifact`, `2.10.1` 릴리스
- [progress-report-and-ownerless-goal](docs/plan/progress-report-and-ownerless-goal.md): 소유자 없는 goal의 Stop 완화, 요청 항목 축소 고지, `Pota progress:` 진행 줄과 UI 시연 규칙, `2.10.0` 릴리스
- [ui-designer-agent](docs/plan/ui-designer-agent.md): 프론트엔드 초안·UI 전담 `ui-designer` 에이전트 추가, 8개 README 갱신 및 `2.9.0` 릴리즈
- [release-2.8.1](docs/plan/release-2.8.1.md): Antigravity 모델 리스트 매핑 갱신 2.8.1 버전 범프 및 dev→main 배포·태그 릴리스
