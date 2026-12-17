# Plan: dag-live-agents

## Plan Phase

- Finalized(2026-12-17): decision-complete for implementation after planned triage.
- Codex UI synchronization: 해당 없음(Claude Code 세션).

## Goal

DAG 패널이 goal 기록이 늦거나 거부돼도 실제로 일하는 에이전트를 카드에 맞게 보여 준다.

- Plan ID: `docs/plan/dag-live-agents.md`
- Completion criteria (advisory): 세 변경이 테스트로 고정되고, 문제가 난 세션의 실제 데이터로 6개가 모두 실행 중으로 그려지며, 2.16.0 릴리스와 로컬 업데이트까지 끝난다.
- Required goal evidence: `finalReview`
- Terminal state: `completed`

## Request Brief

- Original request: "에이전트 6개를 부른다고 했는데, 4개만 동작하는 것처럼 나오거든? 이외에 실제 동작과 DAG가 안맞는 문제가 아직 개선이 되지 않았어." → 수정안 보고 뒤 "동시 실행 상한을 12개까지로 올려. 그리고 나머지 수정안도 네가 추천한대로 수정해줘."
- Interpreted outcome: (1) 동시 active 상한 4 → 12. (2) 패널이 실제 에이전트 상태를 카드에 반영한다. (3) 에이전트를 부를 때 goal과 어긋나면 바로 알린다.
- End state: 기능 브랜치(권한 수정 포함) → `dev` PR 병합 → `main` PR 병합 → `v2.16.0` 태그 → 이 컴퓨터의 Claude 플러그인 업데이트 → `main`을 `dev`에 되돌려 합침.
- Scope: `hooks/dag-events.mjs`, `hooks/dag-model.mjs`, `hooks/dag-text.mjs`, `hooks/dag-svg.mjs`(대체 텍스트), `hooks/register.tsx`, `types/index.d.ts`, `scripts/pota-state.mjs`, `scripts/pota-state-context.mjs`, `scripts/pota-goal-state-validation.mjs`, `skills/pota-work/delegation.md`, 테스트, 메모리 노트, 버전 표면.
- Non-scope: goal 상태의 자동 전이, 완료 증거 규칙, `writeScope` 겹침 규칙, Codex·Antigravity 패널(엔진의 에이전트 이벤트가 없다), `hooks/codex.json`.
- Prior records: `docs/plan/claude-dag-panel.md`(에이전트 ↔ task 연결 규칙), `docs/plan/goal-list-sync.md`, `docs/plan/pota-overhead-reduction.md`(상한 4의 도입, 이유 기록 없음), `docs/plan/dag-terminal-compact.md`(앱 SVG 기준 유지).
- Real-world observations: 아래 "관찰".
- Assumptions:
  - A1 (evidence): `agent.spawn` 이벤트는 `name`, `description`, `subagentType`을 준다(엔진 `index.d.ts`).
  - A2 (evidence): 과거 세션의 dispatch는 이름이 task ID와 같거나(`card`) 설명이 task ID로 시작한다(`core-security 구현`).
  - A3 (confirmed): 상한 12는 사용자 결정이다(2026-12-17).
- Implicit requirements: 앱 그래프의 카드 배치·모양 유지, 기존 저장 상태(`agents-1`)와 호환, 캡슐 문자 예산 유지.
- Open questions: 없음.
- Steering log:
  - S1 (addition): ui-designer의 `agy` 위임 권한 문제 수정까지 포함해서 2.16.0으로 릴리스한다(2026-12-17).
- Current request (as of S1): 상한 12, DAG 표시 보정, 어긋남 알림에 `agy` 위임 권한 수정을 더해 2.16.0으로 릴리스한다. 권한 수정은 별도 세션이 worktree에서 구현하고 결과를 먼저 보고한다.

## 관찰 (ybm-mockup 세션 f772cde3, 2026-12-17, Pota 2.15.1, UTC)

- 00:33:16 `pota:ui-designer` 6개(`card`·`gangnam`·`dashboard`·`ops`·`docs`·`manage`) dispatch, 00:41에도 6개 모두 활동 중.
- 00:33:22 여섯 task를 모두 active로 바꾸려 했으나 `docs`·`manage`는 `Only at most 4 active tasks are allowed`. 에이전트는 다시 시도하지 않았다. `goal assign` 0회라 카드는 모두 `main`.
- 패널의 `resolveAgentTasks`에 이 데이터를 넣으면 `card` 에이전트가 프롬프트의 언급 때문에 `gangnam`에 붙고 나머지 5개는 연결되지 않았다.

## Design

1. `MAX_ACTIVE_TASKS` 12. 캡슐의 `Parallel active` 줄은 4개까지만 나열하고 나머지는 `+N`.
2. 연결 순서와 확실한 정도: `assignedAgentId`(기록) → 이름이 task ID와 같음, 구현 역할(`worker`·`ui-designer`)의 설명이 task ID로 시작하거나 제목과 같음(지명) → 부모 → 다른 유형의 설명 일치, 구현 역할의 프롬프트 언급(추정) → 그 밖의 언급과 남은 하나끼리(근처). goal 시작 전에 끝난 에이전트는 연결하지 않는다.
3. `overlayAgents(snapshot, agents, timeline)`: 렌더 직전에 표시용 snapshot을 만든다. goal 파일은 바꾸지 않고, 제어 버튼은 기록된 상태를 쓴다.
   - 실행 중인 에이전트가 기록·지명 수준이면 pending이어도 active와 `@이름`. 추정 수준은 선행이 끝난 pending이거나, 담당자 없는 active의 구현 역할일 때만. 근처 수준은 카드를 바꾸지 않는다.
   - 에이전트가 끝났고 완료 기록이 없으면 `작업 끝 · 증거 대기`(증거가 다 있으면 `완료 처리 대기`, 응답 없이 끝났으면 `에이전트 중단됨`). active task는 기록된 담당자가, 담당자가 없으면 구현 역할이 끝났을 때만 적용한다. 리뷰어가 끝나도 메인이 계속 일하기 때문이다.
   - 종료 시각은 재시도로 다시 열린 시각(`timeline.reopenedAt`)과 비교한다. 활성화 시각과 `updatedAt`은 dispatch보다 늦을 수 있어 쓰지 않는다.
   - 완료·막힘 task는 그대로다.
4. 에이전트 dispatch 직후 PostToolUse에서 그 task가 active가 아니거나 담당자가 없으면 실행할 명령과 활성화가 거부될 이유를 알린다. 계획 단계 권고는 `ui-designer`에도 적용한다.

## Complexity Triage

- Selected path: Light Path.
- Selection rationale: 기존 파일의 순수 함수 추가와 상수·문구 변경이다.
- Checkpoint ledger: Request Light(잠정) → Planning Light → Code Light(2026-12-17, 첫 수정 직전. 연결 함수, 모델, 문구, SVG, 패널 렌더, 상태 hook을 읽었다).
- Heavy Path signals checked: 새 모듈·계층 없음, 도메인 모델 없음(표시용 선택 필드), 인증·세션 없음, 외부 API 없음, 저장 스키마 없음(상태 검증 상수만), 동시성: 상한만 바뀌고 `writeScope` 겹침 규칙은 그대로, 여러 도메인 변경 없음, 추가 주의 요청 없음.
- Omitted delegation in Light Path: 진단 맥락이 메인 세션에 있어 직접 구현하고 최종 리뷰만 독립 에이전트에 맡긴다.

## Agent Assignments

| Task | Agent | Route | model | dispatch effort |
| --- | --- | --- | --- | --- |
| `active-cap` | 메인 세션 | light | 세션 모델 | not-applied: 직접 구현 |
| `live-overlay` | 메인 세션 | light | 세션 모델 | not-applied: 직접 구현 |
| `dispatch-notice` | 메인 세션 | light | 세션 모델 | not-applied: 직접 구현 |
| `verify` | 메인 세션 + 독립 리뷰 | light | opus | xhigh |
| `agy-permissions` | 별도 세션 | light | 세션 모델 | inherited |
| `deliver` | 메인 세션 | light | 세션 모델 | not-applied: 직접 실행 |

## Tool Readiness

- Detected stack: Node ESM, `node --test`, TypeScript(`tsc`, 엔진 타입은 로컬 복사본). Missing tools: 없음.

## Module Tasks

- Task ID: `active-cap` — `node --test test/goal-dag.test.mjs`, `node --test test/token-efficiency.test.mjs`
- Task ID: `live-overlay` — `node --test test/dag-live-agents.test.mjs test/claude-mod.test.mjs`, SVG golden과 `tsc` 타입 검사
- Task ID: `dispatch-notice` — `node --test test/dispatch-sync.test.mjs test/triage-drift.test.mjs`, 실제 세션 dispatch
- Task ID: `verify` — 실제 세션 데이터 렌더, 독립 리뷰 뒤 `npm run check`
- Task ID: `agy-permissions` — 별도 세션의 결과와 diff 확인 뒤 이 브랜치에 합치고(사용자 승인 2026-12-17: 끝나면 합치고 릴리스까지 진행) `npm run check`·`claude plugin validate .`
- Task ID: `deliver` — `endState`(`claude plugin list --json`의 pota 버전 2.16.0)

## Learnings

- dispatch 이름이 task ID와 같아도 리뷰어일 수 있다. 종료를 작업 끝으로 읽으려면 기록된 담당자나 구현 역할이어야 한다(독립 리뷰 H1).
- 활성화 시각은 dispatch보다 늦을 수 있어 종료 시각의 기준으로 쓸 수 없다(독립 리뷰 M1).

## Evidence

- 실제 세션 f772cde3 데이터 렌더: 실행 중 4 → 6, 여섯 카드가 모두 자기 `@이름`.
- 실제 Claude Code 2.1.327 터미널 패널: 실행 중 2 → `작업 끝 · 증거 대기` 2. 헤드리스 세션에서 dispatch 알림 전달 확인.
- 독립 리뷰(opus, xhigh, claude-opus-5-5): 높음 2, 중간 6, 낮음 3. 동시 dispatch의 알림 중복 가능성과 이전 버전 호환은 문서에 적고, 나머지는 수정하고 회귀 테스트를 추가했다.
- agy 권한 수정: `11bba97`을 합치고(`2d6f0ef`) 판정 문구에서 `denied_actions`가 `null`인 정상 실행을 실패로 읽지 않게 고쳤다. 합친 상태 `npm run check` 728개 통과.
- 릴리스: comento/pota-harness#105(dev, `da24767`), comento/pota-harness#107(main, `05db167`), CI 8개씩 통과, 태그 `v2.16.0` → `05db167`, `claude plugin list` 2.16.0, `doctor` 정상.
- 확인하지 못한 것: 데스크톱 앱 패널의 실제 클릭(터미널 패널과 SVG 렌더로 확인), Orca hook이 없는 환경의 `agy` 서브에이전트 실행.
- Memory promotion: `docs/memory/hook-context.md`, `docs/memory/goal-state.md`, `MEMORY.md` Decisions

## Status

- [x] Planned
- [x] Delivered
