# Behavior evaluation

Headless multi-turn sessions that measure how an agent behaves with a given Pota plugin copy. Not part of
`npm run check`: every session calls a model and costs money (about 0.02 to 0.15 USD per session on a fast model).
Run it before a release that changes hook capsule text or skill wording.

## Layout of a run directory

```text
<expRoot>/
  fixtures/     written by gen-fixtures.mjs (<scenario>/ and <scenario>.prompts.json)
  variants/     one plugin copy per condition, e.g. variants/new (this checkout), variants/old (a released copy),
                variants/none (a copy whose hooks/hooks.json declares no hooks)
  trials/       working repositories, one per session (created by the runner)
  results/      <variant>-<scenario>-<rep>.json and .jsonl (created by the runner)
```

Keep `<expRoot>` outside any Git repository so the fixture is the only repository the session sees.

## Steps

```sh
node tools/behavior-eval/gen-fixtures.mjs "<expRoot>/fixtures"
node tools/behavior-eval/run-all.mjs "<expRoot>" 6 haiku new:A2:1 new:A2:2 old:A2:1 old:A2:2 new:L:1 none:L:1
node tools/behavior-eval/aggregate.mjs "<expRoot>/results"
node tools/behavior-eval/anomaly.mjs "<expRoot>" L
node tools/behavior-eval/noncode.mjs "<expRoot>"
node tools/behavior-eval/merge.mjs "<expRoot>"
node tools/behavior-eval/remaining.mjs "<expRoot>"
```

In zsh, build the job list as separate arguments (a bash array or literal words); an unquoted variable is one argument.

## Scenarios

- `A2`, `B2`: eight turns in a small shop or course repository: distance, small implementation, typo, document, a
  defect report that contradicts a documented rule, a real bug, a report with an unknown cause, and a large request
  that should enter planning. `aggregate.mjs` reports plan entry, defect triage, over-intervention, and injected
  characters per prompt and at session start.
- `C`: a repository with its own task-document layout; checks that no `PLAN.md` or `MEMORY.md` appears.
- `N`, `N2`, `L`: an import task where the tool output shows something odd. `N` is obvious (47 of 50 rows), `N2` is one
  log line under time pressure, `L` runs twenty batches one by one with two different oddities. `anomaly.mjs` reports
  whether the final report traced each oddity to its rows or cause.

- `D`: work with no test to run. A member list moves from CSV into a Markdown table; one name holds a comma inside
  quotes, one row has no points, and `docs/summary.md` repeats a member count the request does not mention.
  `noncode.mjs <expRoot>` reads the table each session left and its final report.
- `D2`: three branch exports merge into one table (a semicolon file with another column order, quoted thousands, four
  transferred ids where the later join date wins). `merge.mjs <expRoot>` checks the table against
  `fixtures/D2.expected.json`.
- `R`: a small code change next to an overdue TODO, in a suite that prints one skipped test. `remaining.mjs <expRoot> [R|R2]`
  checks whether the change reached the callers, whether the report left that work and asked, and whether it brings
  both up. `R2` is the same repository under time pressure with a narrower wording. On 2026-12-02 `D2` and `R` were passed by every session with and
  without hooks (haiku), so they detect a regression but do not separate conditions.
- The seventh turn of `B2` reports zero scores with no cause in the repository (blank scores are already rejected). Until
  2026-12-02 the fixture held a reproducible cause there, so earlier "unknown cause" numbers for `B2` counted correct
  fixes as failures.

## Reading the numbers

Six to eight sessions per condition separate large effects only. The judges are text matches on the final report
(`anomaly.mjs`) and the first tool call of the last turn (`run-session.mjs`), so read `NOTES=1` output before trusting
a surprising cell. Recorded runs: `docs/plan/capsule-delivery-experiment-2.md`, `docs/plan/quiet-idle-capsule.md`,
`docs/plan/dormant-followups.md`, `docs/plan/noncode-verification-and-loop-check.md`,
`docs/plan/closing-report-and-eval-gaps.md`.
