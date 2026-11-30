---
name: pota-consult
description: Explore ambiguous goals, product/UX/AX/policy direction, unclear verification criteria, missing customer/real-world observations, or any request asking to think through approach before planning or implementing. Read-only and goal-free; hands off cleanly to pota-plan, heavy-design, pota-work, and pota-review.
---

# Pota Consult

Explore direction before committing to a plan or code edits. Stay **read-only** and **goal-free** (`no goal`, `read-only`): never edit repository files, create `docs/plan/<topic>.md`, or start a repository goal during consultation.

## When to Trigger Naturally

Use `pota-consult` when any of the following is true:

- The goal, target experience, or success criteria are ambiguous or subjective.
- The request explores new features, UX, AX, workflow, or policy design.
- Verification criteria are unclear or split between automated checks and human judgment.
- Decisions depend on real-world customer, operator, or usage facts outside the repository.
- Exploratory prompts appear, such as "어떻게 잡을까", "같이 고민하자", "방향 검토", "how should we approach", "what should we build", or "let's think through".

If the outcome, scope, and checks are already clear, skip consultation and proceed directly to `pota://skills/pota-plan/SKILL.md` (or Quick Path when eligible).

## 4-Step Consultation Workflow

### 1. Repository Pre-Discovery (Read-Only)

- Read project-root `MEMORY.md` and `PLAN.md` when present (if absent, continue without repository memory).
- Open only the `docs/memory/*.md` notes and up to 3 related completed plans relevant to the topic.
- Run read-only code and surface checks (directly or via `explorer`) to learn current architecture, constraints, and existing patterns.
- Never ask the user what the repository already answers. Ground your questions in observed facts.

### 2. Compact 3-Axis Interview

Run at most 2–3 focused turns with batched questions (multiple-choice or concise options where possible) covering three axes:

- **Axis A — Goal & Pitfalls**: What observable outcome or user value must be true when done, and what failure traps, regressions, or anti-patterns must be avoided?
- **Axis B — Real-World Observations**: What customer feedback, usage behavior, operational realities, or domain facts outside the repository should shape the solution?
- **Axis C — Constraints vs Open `How` + Verification Split**: Which constraints are hard and non-negotiable, which implementation paths (`How`) should stay open to AI exploration, and which results can be verified by machine vs judged by humans?

Skip any axis already settled by the prompt or repository evidence.

### 3. Anti-How Filter

When the user describes legacy manual procedures, step-by-step recipes, or an assumed implementation `How`, separate immutable constraints from legacy habits:

- **Hard Constraint** (keep): invariants, compatibility guarantees, safety/security rules, UX/policy principles, budgets, or external interfaces that must hold.
- **Legacy `How` / Casebook** (release): historical steps, UI layouts, or workarounds that were merely one way humans solved the problem before. Reframe these as goals so AI exploration is not trapped in human cognitive shortcuts.

### 4. Consultation Brief & Seamless Handoff

Present a concise **Consultation Brief** in the user's locale with these sections:

- **Outcome & End state**: agreed target result and stopping boundary (local change, PR, release, etc.).
- **Real-world observations**: off-repo customer/usage facts and known pitfalls to carry forward.
- **Pitfalls & Hard constraints**: non-negotiable boundaries extracted through the Anti-How filter.
- **AI-delegated exploration**: areas where the `How` remains open for AI design and implementation.
- **Verification split**:
  - **Machine-verifiable**: automated tests, invariants, lint/type/contract thresholds (keep `How` open to AI).
  - **Human-judged**: subjective feel, discoverability, or policy/brand judgment, paired with an explicit principles document, a comparison or observation aid (such as a before/after toggle or preview), and a manual `"approvalGate": true` task.
- **Non-scope**: items explicitly deferred or excluded.

Then offer a clear, seamless handoff:

1. **Continue into Pota execution**: `pota-consult` → `pota://skills/pota-plan/SKILL.md` (carrying `Real-world observations` and `Verification split` into `## Request Brief` per `pota://skills/pota-plan/request-brief.md` and `pota://templates/work-plan.md`) → design (`heavy-design` per `pota://skills/pota-plan/heavy-path.md` when Heavy Path signals apply) → `pota://skills/pota-work/SKILL.md` → `pota://skills/pota-review/SKILL.md`.
2. **Stop or brief-only**: keep the Consultation Brief without creating a repository goal or editing files.
