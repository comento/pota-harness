# Pota Work: Recovery

Reference for `pota-work`. Read only when a gate fails twice, a goal must be paused, blocked, or cancelled, another session owns the goal, or state and plan disagree.

## Bounded Loop Policy

- Run at most two verification passes per task by default.
- If a gate fails, diagnose the cause once, shrink the task or split it into sub-tasks, then rerun both gates.
- After two failed passes, stop implementation for the task, record the blocker in `docs/plan/<topic>.md`, and transition the task or goal to `blocked` with a concrete reason instead of continuing automatically.
- Do not imitate repeated red-green loops unless the plan explicitly records a risk-based reason.

## Truthful Goal States

```sh
node "<pluginRoot>/scripts/pota.mjs" goal task --quiet --root "<repoRoot>" --task "<task-id>" --status blocked --reason "<concrete blocker>"
node "<pluginRoot>/scripts/pota.mjs" goal block --quiet --root "<repoRoot>" --reason "<concrete blocker>"
node "<pluginRoot>/scripts/pota.mjs" goal pause --quiet --root "<repoRoot>"
node "<pluginRoot>/scripts/pota.mjs" goal resume --quiet --root "<repoRoot>"
node "<pluginRoot>/scripts/pota.mjs" goal cancel --quiet --root "<repoRoot>" --reason "<why>"
```

- Retry a blocked task: after fixing the cause, or when the user presses Retry in the DAG panel, `node "<pluginRoot>/scripts/pota.mjs" goal retry --quiet --root "<repoRoot>" --task "<task-id>"` returns the blocked task to `pending`, clears its dispatch record and receipts, and reactivates a goal that task blocking had blocked; a goal blocked by hand stays blocked (`goal resume`). Dispatch the retried task to a new worker, record `goal assign` again, and record both verifications again; never reuse the previous worker. If it blocks again for the same cause, follow the one-tier-up rule in `delegation.md`. Completed tasks are never rerun.
- `--reason` on `goal cancel` records why in the goal history; use it when triage shows no change is needed or the request cannot be decided, after reporting the evidence to the user.
- `active` is not a completion state. Successful completion or cancellation removes the user-home active state because completed evidence already lives in the plan document; paused and blocked state remains resumable.
- User steering: classify it as `correction`, `addition`, or `redirect` (`pota://skills/pota-plan/request-brief.md`). Run `goal steer --kind correction --reason <text>` for a correction, or `goal replan --steer <addition|redirect> --reason <text>` for new or invalidated tasks (`--drop-active` when they replace the active task); a correction after every task is completed also goes through `goal replan`; a redirect that touches completed work adds a re-verification task. First record `S<n>` in the plan's `## Request Brief` `Steering log`; from the second steering, or on a redirect, rewrite `Current request (as of S<n>)`. If the CLI refuses, fix the brief; never bypass it.
- Resume a paused or blocked goal before folding new work into it with `goal replan`. Start a separate goal only when the user explicitly switches work.
- Manual approval gates: when `pota goal task --status active` fails because a task has a manual approval gate (`approvalGate`), wait for explicit user approval before activating it, then clear or approve with `pota goal gate --task <id> --off` or `pota goal task --task <id> --status active --approve-gate`. Never bypass a manual approval gate without user confirmation.
- When only gated tasks remain (`goal ready` lists ids under `gated` but none under `active` or `ready`), report the gated task ids to the user and wait; the user approves in the DAG panel or tells you to. Never run `--approve-gate` or `goal gate --off` unless the user says so in this conversation or approves in the DAG panel.

## Ownership and State Conflicts

- When a hook reports that another session owns the goal and this session continues that same work, take ownership with `goal claim --quiet --root "<repoRoot>" --session "<session-id-shown-by-hook>"`. Never guess or invent a session ID.
- If the plan task, persisted current task, and worker assignment disagree, or a required reference is missing, unreadable, or inconsistent, do not edit, delegate, record completion evidence, or complete work; report a blocker to the orchestrator.
- If a `Pota CLI:` path stops working mid-session (`Cannot find module`), the host updated or removed that plugin copy: restart the session so SessionStart prints the new prefix; if it still fails, reinstall the plugin with the host's plugin command. No `Pota CLI:` line on Codex usually means Pota's hooks are not approved: ask the user to approve them in `/hooks`.
