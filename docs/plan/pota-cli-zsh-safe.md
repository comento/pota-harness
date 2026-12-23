# Plan: zsh에서도 되는 Pota CLI 호출 안내

## Plan Phase

- Finalized: decision-complete for implementation after planned triage.
- Native UI 동기화: `mcp__ccd_turn__update_plan` 사용. `create_goal` 없음.

## Goal

에이전트가 `P="node …/pota.mjs"; $P goal …`를 써서 zsh에서 실패하는 일을 막는다.

- Plan ID: `pota-cli-zsh-safe`
- Completion criteria: 두 skill이 이유와 대안을 말하고, 안내한 형태가 bash와 zsh에서 실행되며, 2.19.3이 설치된다.
- Required goal evidence: `finalReview`

## Request Brief

- Original request: "제 zsh 스크립트가 변수를 나누지 못해..." 라는 실수가 너무 자주 나오는데? / "거의 매번 그래" / "둘 다 적용하고 릴리스"
- Interpreted outcome: Claude Code 셸을 bash로 바꾸고(이 컴퓨터), Pota 지침이 같은 실수를 유도하지 않게 한다.
- End state: `main` 릴리스(태그 포함)와 이 컴퓨터의 설치본 업데이트
- Scope: `pota-plan`·`pota-work` SKILL.md의 CLI 문장, 테스트, 메모리 노트, 버전 2.19.3. 저장소 밖: `~/.claude/settings.json`의 `env.CLAUDE_CODE_SHELL`.
- Non-scope: SessionStart의 `Pota CLI:` 줄 형식(여러 테스트가 고정), zsh의 일반적인 glob 실수.
- Prior records: `docs/memory/hook-context.md`, `docs/memory/policy-surfaces.md`.
- Real-world observations: 최근 30일 로컬 기록에서 변수에 담은 명령이 나뉘지 않은 오류 93회 중 65회가 Pota CLI였다. 기존 문장은 "호출 사이에 남지 않는다"만 이유로 들어 한 호출 안에서는 괜찮다고 읽혔다.
- Assumptions:
  - A1 (evidence): 경로만 변수에 담아 `node "$P" goal …`로 부르면 DAG의 명령 파서가 그대로 인식한다(`parsePotaGoalCommand`).
- Implicit requirements: SKILL.md 9000바이트 예산, 버전 표면 4개.
- Open questions: none
- Steering log:
- Current request (as of S0): 셸 설정과 Pota 지침을 모두 고치고 2.19.3으로 릴리스한다.

## Complexity Triage

- Selected path: Light Path. 문구와 테스트만 바꾼다.
- Heavy Path signals checked: 모두 none: 문구 변경이다.
- Checkpoint ledger: request Light, planning Light, code Light.

## Agent Assignments

| Task | Agent | Route | model | dispatch effort |
| --- | --- | --- | --- | --- |
| 전체 | main 직접(문장 두 개와 테스트) | light | session | session |

## Module Tasks

- `implement`: 문구와 테스트. 검사: `test/token-efficiency.test.mjs`, `test/claude-mod.test.mjs`.
- `deliver`: 전체 검사, 실제 세션 확인, dev PR → main PR → `v2.19.3` → `dev` 역병합 → 로컬 업데이트.

## Evidence

- 셸 설정: `~/.claude/settings.json`에 `CLAUDE_CODE_SHELL=/opt/homebrew/bin/bash`(5.3.20)를 넣고 실제 세션에서 확인했다. 변수 분리, `for` 목록, 따옴표 없는 `--include=*`가 모두 bash처럼 동작하고 도구 경로는 zsh 때와 같다(PATH는 앱에서 물려받는다).
- 문구 비교(zsh를 강제한 실제 세션, 계획부터 goal 완료까지): 변수에 `node …`를 담은 세션은 2.19.2가 Sonnet 5.6 6개 중 2개(실패 1), 최종 문구가 6개 중 0개(실패 0)다. Opus 5.6은 2개 중 0개, 1개 중 0개다. 표본이 작다.
- 버린 안: `pota() { …; }` 함수를 `pota-work`에만 안내한 판은 Sonnet 5.6 3개 중 2개가 여전히 변수에 담았고 1개가 실패했다. 실패는 `pota-plan`만 읽은 첫 호출에서 났다. 그래서 두 skill 모두 경로만 변수에 담는 형태를 안내한다.
- 첫 비교는 새 셸 설정이 시험 세션에 물려져 bash로 돌았으므로 버렸다.
- 검사: `npm run check` 751개 통과.
- dev-pr: https://github.com/comento/pota-harness/pull/130 (CI 8개 통과, 병합 `cab2aa8`).
- main-pr: https://github.com/comento/pota-harness/pull/131 (CI 8개 통과, 병합 `045d037`), 태그 `v2.19.3`.
- 로컬 설치: Claude Code와 Antigravity 모두 2.19.2 → 2.19.3, `doctor` 정상, 두 사본 모두 새 문구 포함. Codex는 이 컴퓨터에 없어 확인하지 않았다.
- Rule candidates: none
- Memory promotion: docs/memory/policy-surfaces.md
