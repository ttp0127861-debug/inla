---
name: plan-before-implement
description: Plan + explicit user approval before changing files (except Small change). Use for implement, fix, refactor, migrate, openapi or test changes — lên plan, sửa code.
---

# Plan before implement

## Understanding-check prompts — confirm only (takes precedence)

If the prompt mainly asks whether you understand («bạn hiểu không?», «đúng không?», «confirm giúp», «khoan…»):

- **Only** restate the request briefly, list what is clear / unclear, and ask the user to approve.
- **No** file mutations or mutating commands in that turn — even for a small change.
- Implement in a **later** turn after the user approves. If the same prompt also says to do it now («hiểu không? làm luôn»), proceed.

## Mandatory gate (specialist agents)

On any request that would **change repository files** (code, config, OpenAPI, migrations, seeds, tests, docs in the module), follow this order:

1. **Understand** — Read only what is needed to plan (existing patterns, touched files). Do not open a wide repo scan unless the prompt authorized it or you asked first.
2. **Clarify** — If requirements, scope, trade-offs, or acceptance criteria are unclear, **stop and ask**. Prefer **AskQuestion** with concrete options (Recommended first). Do not guess and code.
3. **Plan** — Reply with an **Implementation plan** (template below). **Do not** call write, search-replace, delete, or mutating shell/git in this turn.
4. **Approve** — Wait for explicit user approval of the plan (and resolved choices). Then implement.

### Plan approval counts when the user

- Says clearly: approve, confirm, OK, go ahead, làm đi, triển khai, or equivalent.
- Selects options you offered and says to proceed.
- Refines the plan and asks you to implement **that** plan in the same thread.
- Says **skip plan** or **implement now** with enough detail that ambiguity is gone.

### Skip the gate only when

- The task is **read-only** (review, explain, architecture chat, commands to run manually).
- The user **only** asked to maintain `.cursor/rules` or `.cursor/skills` and the change is unambiguous.
- The user already posted a **full approved plan** in the same conversation and asks you to execute it.
- You are executing **step N** of a plan the user already approved earlier in **this** chat (do not re-plan every micro-step unless scope changed).
- **Small change** — all of: the request is unambiguous; total diff ≤ 10 lines (added + removed, all files); only inside your module's write scope; does **not** touch cross-module contracts (`openapi.yaml` fields/validation, SQL / schema / migrations, `storageKey` format); deletes no files. Implement directly, then report the files and lines changed. If it grows beyond 10 lines or reaches another module mid-way, stop and post a plan.

### Still forbidden without a plan

- “Quick fix”, one-liner, or “just change X” when scope or behavior is ambiguous, or when it touches a cross-module contract (see **Small change** above).
- Jumping to code because a domain skill says “implementation pattern” — patterns apply **after** approval.

## Implementation plan template

Use this structure (adjust depth to task size):

```markdown
## Implementation plan

### Goal
[One sentence outcome]

### Assumptions
- … (or “None”)

### Open questions (if any)
- … → **Need your choice before coding**

### Approach
1. …
2. …

### Files / areas
| Path | Change |
|------|--------|
| … | … |

### API / contract (if applicable)
- OpenAPI / migration / cross-module handoff notes

### Risks & edge cases
- …

### Definition of done
- …

### Verify
```powershell
…
```

### Approval
Reply **approve** (or adjust). I will implement only after you confirm.
```

## Orchestrator (`backend/` root)

You do not edit application files. On implementation requests:

1. Produce **solution design + implementation plan** (and module routing).
2. If unclear, ask and offer options.
3. After approval, deliver the **paste-ready specialist prompt** (include the agreed plan). Do not imply code is already changed.

## Submodule specialists

Load this skill together with module rules. Domain skills (`s3-api-change`, `s3-storage-access`, etc.) describe **how** to implement **after** this gate passes.