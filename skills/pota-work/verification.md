# Pota Work: Verification Detail

Reference for `pota-work`. Read when a gate needs more than the evidence rules in `SKILL.md`: watch sets, timeouts, freshness, defect investigation, missing tools, or external-state dry-runs, and before `goal finish` for the memory promotion decision.

## Goal Verify Semantics

- `goal verify --task "<task-id>" --kind "<kind>[|<kind>]" [--watch "<path|path>"] [--timeout-ms N] -- <argv>` executes the argv without a shell and records exit code, bounded tool output, output digest, and watched-workspace fingerprint. With several kinds, one run records one receipt per kind.
- Evidence scopes are only `task` and `goal`. Goal scope is normally recorded by `goal finish`; the long form is `goal task --status completed` → `goal verify --scope goal --kind finalReview -- <argv>` → `goal complete`.
- Verification defaults to 600,000 ms (10 minutes), accepts a shorter `--timeout-ms`, and is capped at 3,600,000 ms (1 hour).
- The external command never holds the state lock. A receipt is committed only when the starting goal/task identity and the pre/post watched fingerprint still match.
- Choose the watch set and verification command at the semantic boundary that proves the claimed behavior. With no explicit watch, Git-ignored files are excluded; pass each ignored artifact required by the claim with `--watch <path>` or watch its containing directory.
- The legacy `goal receipt` command imports declared evidence for compatibility; declared evidence does not satisfy a default tool-bound goal.

## Freshness

- A task's required evidence must be fresh when that task is completed. Any relevant mutation after a gate makes that result stale evidence: rerun the affected focused gate and, when integration could change, the full gate.
- At goal completion, task evidence fingerprints are not rechecked when a fresh goal-scope receipt for every goal requiredEvidence kind was recorded after every task receipt. Do not rerun earlier tasks' checks after later edits; run one final goal-level check instead (`goal finish`).
- If goal requiredEvidence is empty, task freshness is still rechecked at goal completion.
- `goal stats` prints JSON with verify receipt counts (total, by kind), reruns (repeated scope+task+kind), and currently stale receipts. Use it to measure verification overhead.
- The PostToolUse evidence reminder is emitted once per goal/task/session, not after every edit; its absence is not evidence.

## Token-Efficient Test Contract

1. Run the focused contract tests.
2. Implement the minimum change and rerun only those tests while diagnosing.
3. Run the full repository check once after the final change.
4. Before package verification, inspect lifecycle scripts such as `prepack`, `prepare`, and `prepublishOnly` and classify whether they produce package contents.
5. Run normal `npm pack --dry-run` by default. Content-producing or unknown lifecycle scripts must never be skipped with `--ignore-scripts`; their generated contents are part of the package contract.
6. Only when lifecycle scripts are absent or proven content-neutral, the full check is still fresh, and the dry-run only checks the file list may package verification use `npm pack --dry-run --ignore-scripts`.

On success retain only the command, exit code, and pass count needed for evidence. Do not reread unrelated files or replay successful output.

## Verification Integrity

- The implementer must not be able to change the judge. Never edit, weaken, skip, or delete existing tests, fixtures, snapshots, or recorded verification commands to make a gate pass. When a contract genuinely changes, record the reason in `docs/plan/<topic>.md` before that edit; review rejects any judge change without a recorded reason.
- Prefer executable checks (test, lint, script, hook) for machine-checkable rules; keep prose only for rules that need judgment.

## Memory Promotion

Decide once per goal, before `goal finish`, whether the goal produced repository knowledge the next agent should reuse, and record the decision in the plan's `## Evidence` as exactly one of:

- `Memory promotion: docs/memory/<domain>.md`: the note written or updated for this goal.
- `Memory promotion: none: <reason>`: nothing worth promoting, with the reason.

The decision line is required; the note is optional. When nothing qualifies, do not create a note; record `none: <reason>`.

- Promote: non-obvious constraints or invariants the next task would have to rediscover, decisions with their rejected alternatives, recurring failures and their fixes, and verification recipes.
- Promote a rule candidate: a correction the user had to make in this goal that would apply to later work (a steering that recurred, or one that states a standing rule). Record it under `Rule candidates` in `## Evidence` and name it in the final report with the proposed home; write `docs/memory` yourself and leave project instruction files to the user's word.
- Read the plan's `## Learnings` as input to this decision and promote only entries that also apply to the next goal.
- Do not promote: what the code or tests already state, details that apply only to this task, or a restatement of the plan.
- When promoting, write or update `docs/memory/<domain>.md` with its `Summary:` line (`pota-memory`), then run `node "<pluginRoot>/scripts/pota.mjs" memory index --root "<repoRoot>"` and `memory check --root "<repoRoot>"`.
- The `Memory promotion:` key and the `none` value are fixed English tokens. When a goal completes through `goal finish` or `goal complete` and its plan file has no filled `Memory promotion:` line, Pota prints a one-line reminder on stderr; exit code and stdout are unchanged and completion is never blocked. `goal stats --history` counts the decisions across goals.

## Defect Investigation

- Reproduce a reported defect with repository tools before fixing it; do not wait for more detail when a local reproduction is possible. A reproduction shows the behavior, not that it is a defect: check the expected behavior against documented rules and existing tests first, and when it contradicts them change nothing and report the evidence. The same holds for a factual claim in any request, a user instruction included ("X is broken", "Y is unused"): verify it against documented rules, existing tests, logs, or real data before acting; where no rule is documented, use logs or real data. Doubt the claim, not the user's intent or decision; if the evidence contradicts it, change nothing, show the evidence, and let the user decide.
- For unclear or non-reproducible failures, test one hypothesis at a time and close it with a measurement before changing code. Never fix on speculation.
- Answer feasibility questions with a bounded experiment or measurement instead of an unverified "not possible". Stop and ask only when the experiment would bypass a security policy or mutate external state without approval.
- After fixing a defect, search the repository for other implementations of the same rule or pattern. Fix the ones that break the same rule in the same change, also when the report names only one of them; outside the assigned write scope, record them as follow-up instead. Reporting a found violation without fixing or recording it is not a completed sweep.
- When data decides a question (logs, records, a pattern across many files, a reproduction), write and run a short throwaway script rather than read by hand or guess, and quote its output as the evidence. Keep the script out of the repository unless the task asks for a tool or the same query will be needed again; then build it as a small tool where the project keeps tools and report it. Where project instructions restrict a data source to a named tool, use that tool instead of bypassing the restriction; when the tool is missing, build it unless project instructions forbid creating tools, and otherwise report the blocker.
- A path you can reproduce is not the reported cause until evidence from the report (the affected records, a log line, the actual input) ties the case to that path. Without that tie, do not ship a fix for the path you found as the fix for the report: change nothing, name the path as a candidate, and say which evidence would decide.

## Anomalies Found While Working

- An anomaly you notice while working is part of the task: an unexpected count, a failed or skipped item, output that contradicts what you just did or reported, a warning you cannot explain. When the tools you have can check it, check it before the next step or the end of the turn and report what the check showed.
- Report it as unverified only when no means to check exists, or the check needs the user's decision, a credential, or a destructive action. Say which, and what would settle it.
- Never defer a check you can run now ("I did not verify", "worth checking later"), and never ask whether to run it. A report that names an anomaly without its check or that reason is not a finished report.
- In a repeated run (batches, pages, rows, files), an item whose output differs from the rest is an anomaly even when the command exits 0: a skipped or replaced item, a null where the others have values, a count that does not add up. Read that item's source before the next step and name the item (its id, row, or file) and the cause in the report. "Please check this row before deploying" hands your check to the user; it is not a report.

## Decisions and Environment Lessons

These apply on every path, Quick Path and plan-free work included; none of them needs a plan or a goal.

- Ask before code by what the change touches, not by whether you see an open question: before the first edit of a change to a stored format or schema, a public CLI/API contract, a limit or validation rule, or a data migration, list the choices the request does not state (storage shape, limits, compatibility, error behavior) with your defaults, and ask once whether to proceed before the first edit. For a stored format, also ask outright which other programs read the file and what they need unchanged, and record the answer: the repository cannot tell you, so no default stands in for it. When the user leaves a stored-format choice to you, take the one that changes the file's existing structure least (data inside existing entries, no new top-level key or version) and say so. Write no code until the reply. Everything else is decided from the repository without asking.
- A rule the user states in conversation (a decision or correction: a limit, a format, a compatibility rule, a rejected approach), even one the code already satisfies, is recorded in the same change, in one line with its reason: `- <YYYY-MM-DD> <decision>: <reason or who decided>`. Write it to the notes file the project's instructions name; when they name none, under `## Decisions` in root `MEMORY.md` (create the file with only that section when it is missing; no `init` is needed). A request to build or change one thing is not a rule: the code and its documents hold it, so do not record it or create `MEMORY.md` for it. A decision that lives only in code and tests is lost the first time someone asks to change that code.
- A request to remove or loosen behavior that a test or a recorded decision pins (lifting a limit, dropping a validation, changing a stored layout) reverses a decision. Read the record first, name it to the user, and ask before changing it. A pinning test is itself that record even when no note explains it; when the user defers to what was decided, keep the pinned behavior and record that the request was declined. Never delete or rewrite the pinning test to make the request pass.
- A failure that predates your change and comes from the environment (time zone, an exported variable, a tool version) is recorded once under `## Environment` in the same file: the symptom, the cause, and the command that avoids it. Later sessions read it instead of diagnosing the same failure again.

## Work Without a Test Command

- Data moved or converted, documents edited, and files reorganized have no test to run, so confirm the result against its source before reporting: compare counts and totals on both sides, compare a sample of items field by field (first, last, and any item that looked different), and reread the changed text where the request named it.
- Record that comparison as the evidence (the two numbers, the items compared). A mismatch is an anomaly: handle it under the section above before reporting.

## Waiting on External State

- CI, a deploy, a migration, an indexing job, or a background worker that the next step depends on is part of the task, not a place to end the turn. Wait with the host's means (a bounded watch command such as `gh pr checks <n> --watch`, a background command, or the host's PR status tool), read the result, and take the next step in the same turn.
- Do not hand the wait to the user ("I'll continue once CI passes") while steps the request asked for remain. End the turn only when the wait needs the user (an approval, a credential, a manual action) or exceeds what the host can wait for; then say exactly what is pending and what you will do next.
- A failed external check is a failed gate: read the failing output, fix, and rerun within the loop budget.

## Progress Reports

The user may have no DAG panel, so the chat is where they see the work.

- The report carries the roadmap, what finished, the evidence for it (the verification command and its result), and what comes next. `goal task` and `goal finish` print a `Pota progress:` block with exactly those parts; relay it in the user's language instead of keeping it to yourself. Marking a task completed without telling the user what was completed is an unreported completion.
- When the evidence is something to look at (a screenshot, a rendered page, a generated image), record the file with `goal verify --artifact "<path|path>"`; the block lists it under `Evidence files:`, and the report attaches the image itself rather than only naming its path.
- A task that built or changed something the user can see (a screen, a component, a page, a CLI output format) shows it when the task completes, before the next task starts: a screenshot or preview sent to the user, or the exact way to open it. Do not build on a UI the user has not seen.
- When later tasks build on that UI, plan the first of them with `"approvalGate": true` so the work waits for the user's look; with nothing built on it, show it and continue.
- A worker reports to the orchestrator; the orchestrator relays to the user.

## End State and Closing

- The plan's `End state` decides where the work ends. With a `deliver` task, complete it only after `endState` evidence that reads the outside state (merged commit, tag, deployed or installed version), then `goal finish` with the same reading. Go no further than the stated end state.
- Before completing the last task, walk the plan's `Implicit requirements`: every companion artifact listed there (API documentation, changelog, PR body, memory notes) is updated or reported as not done with the reason.
- Before the final report, on every path and for a follow-up fix too, go through the request item by item, later corrections included. For each item, name the change that covers it, the documents that describe the changed behavior, and every other surface it reaches (mobile, another browser, another caller). After a compaction, take the items from the user's messages and the plan, not from memory of the work.
- Before the final report, finish what is left. Run every check the data you already hold allows (aggregate the runs you made, reread the files you changed). Work the request still needs and your tools can do is not a follow-up: do it now, including a measurement you would otherwise report as "not measured" and a second approach when the first showed nothing. Name as remaining only what needs the user's decision (a release, a choice between directions) or access you lack, and say which. Listing doable work and asking "shall I continue?" makes the user ask twice.
- State what another session, a commit, a pull request, or a deploy did only from output you read for this report (`git log`, `git status`, the run's result). A hook notice, a session's request, or an earlier reading says where to look, not what is true now. Compare the output with the claim before writing it: "no changes yet" beside a commit that names that work is a false report. Leave out a state you did not read, or say you did not read it.
- Show the evidence, not only the verdict. When the change is visible to the user (a screen, an API response, a sent message, a generated file), the final report carries the evidence itself: the screenshot or file sent to the user, the quoted command output, or the URL to open. When the user asked to check before anything goes out, stop at a state they can open (a local server, a draft) and give them how to reach it.

## Two Verification Gates

- Module acceptance: targeted unit, typecheck, lint, parser, schema, or command that proves the module contract.
- Surface integration: HTTP, browser, CLI, tmux, desktop, or parsed artifact evidence proving behavior through the real surface.
- Heavy Path test gate: an explicit automated test command recorded as `Tests:` evidence, even when module acceptance uses a broader check.

## Tool Readiness Policy

- Run the tool readiness command recorded in the plan before implementation; if none is recorded, run the runtime's `toolcheck --root "<repoRoot>"`.
- When LSP, typecheck, lint, dry-run, or verification tools that this work needs are missing, the main agent asks the user once whether to install them, listing each missing tool with the proposed install command or the reason no automatic installer exists (both come from the `toolcheck` report). A subagent reports them to the orchestrator instead of asking. Ask only about the tools this work needs: those for a language whose files it edits. Other checks in the project are not a reason to skip that question. Do not ask about the rest; name them in one line of the final report, not only in the plan. While the question is open, continue work that does not need those tools and do not ask again in this session. The question is once per session: a blocker an earlier session recorded (declined or not asked) does not suppress it, so a new session that still finds the tools missing asks once again.
- Installation requires that explicit approval and a pinned/supported installer (`toolcheck --install --yes`) or the approved repository-native command.
- If the user declines, or the run cannot ask the user (non-interactive or headless execution, CI, a scheduled run), do not ask; record the proposed command and the blocker in the plan.
- After installation, rerun the exact tool command and record evidence. If installation fails, stop the task and record the blocker rather than silently falling back to less precise exploration.

## Dry-Run Policy

Run the closest available dry-run or check mode before commands that mutate external state.

- Migrations and database changes: `--pretend`, dry-run, schema diff, rollback feasibility check, or equivalent.
- Package and release work: inspect lifecycle scripts, then run normal `npm pack --dry-run`, publish dry-run, build check, or equivalent. Use `--ignore-scripts` only for absent or proven content-neutral lifecycle scripts while prior full-check evidence remains fresh.
- Infrastructure and deployment: plan, diff, validate, check, or equivalent.
- Code generation and formatting: check mode before write mode when available.
- If no dry-run mode exists, record that fact in `docs/plan/<topic>.md` before continuing.
