# PLAN

작업 계획의 색인입니다. 각 줄은 `docs/plan/`의 계획 하나를 가리키며, 상세 내용과 증거는 계획에 있습니다. 계획 규칙은 `pota-plan` 스킬에 있습니다. `pota plan index`와 `pota plan check`로 관리합니다.

## Active Plans

- [model-fallback](docs/plan/model-fallback.md): 최상위 모델을 쓸 수 없을 때 한 단계 아래 모델로 자동 전환, `2.12.1` 릴리스





## Superseded Plans

- [Pota 0.2.0 설치본 런타임 릴리스](docs/plan/release-0.2.0-installed-runtime.md): 후속 0.2.1·0.2.2 릴리스로 대체된 미완료 릴리스 계획입니다. 활성 작업으로 취급하지 않습니다.

## Completed Plans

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
- [antigravity-model-list-update](docs/plan/antigravity-model-list-update.md): Antigravity 변경된 모델 리스트 매핑 확인 및 수정
- [release-2.8.0](docs/plan/release-2.8.0.md): `pota-consult` 컨설팅 모드 2.8.0 버전 범프 및 dev→main 배포·태그 릴리스
- [pota-consult-mode](docs/plan/pota-consult-mode.md): 넓은 트리거 컨설팅 모드(`pota-consult`)와 플랜→설계→구현→검증 연결 규격 구현
- [plugin-auto-update](docs/plan/plugin-auto-update.md): Claude Code·Codex·Antigravity 3호스트 플러그인 자동 업데이트 구현
- [end-state-delivery](docs/plan/end-state-delivery.md): 요청한 끝 지점까지 가기와 닫기 규칙, Pota 2.6.4 릴리스
최신 항목이 위에 오며 계획당 한 줄입니다. `pota plan index --archive`는 오래된 항목을 `docs/plan/ARCHIVE.md`로 옮깁니다.

- [결함 판정을 프롬프트 캡슐에 싣기와 도구 만들기, Pota 2.6.3 릴리스](docs/plan/triage-in-capsule.md): 판정 한 줄을 idle 캡슐에, 다시 쓸 조회·없는 지정 도구는 만들기.
- [같은 규칙 함께 고치기와 스크립트 활용, Pota 2.6.2 릴리스](docs/plan/same-rule-fix-and-scripts.md): 같은 규칙 위반은 함께 수정, 데이터 판단은 스크립트로.
- [지시의 사실 전제 확인, Pota 2.6.1 릴리스](docs/plan/verify-premise.md): 리포트·지시의 사실 주장을 규칙·테스트·로그·데이터로 확인.
- [결함 판정과 가벼운 경로 정리, Pota 2.6.0 릴리스](docs/plan/defect-triage-exits.md): main 모델 게이트 Heavy 한정, 결함 판정 문구, `goal cancel --reason` 출구, foreign 캡슐 완화.
