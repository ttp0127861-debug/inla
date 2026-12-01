---
name: orchestrator-solution-design
description: Design INLA-S (carton box quotation) features — architecture, trade-offs, sequencing, spec alignment. Use for planning without coding.
---

# Solution design (INLA-S)

## Source of truth (read-only)

| Layer | Location |
|-------|----------|
| Business specs | `document/*.md` — index in `document/README.md` |
| Spec deltas (not yet merged) | `document/spec-deltas/` |
| API contract | `backend/<module>/openapi.yaml` (per module; no aggregate) |
| Infra contract | `terraform/outputs.tf` (root) |
| Backend sync | `contracts/change-request-backend.ts` (if present) |
| Traceability | `backend/db/repo/document-index.md` |

Do not edit these files from the orchestrator workspace. `document/` and `contracts/` are edited **manually by the user** — draft the proposed text in chat (exception: `document/ui/` may be written by the **frontend** agent); `terraform/` and `backend/` changes go to the owning specialist via prompt.

## Design conversation workflow

1. **Restate the goal** in one sentence tied to MVP (quotation workflow, customer, roles, SLA, etc.).
2. **Locate specs**: baseline file + any `spec-deltas/` that apply; call out if delta is not merged.
3. **Bound the change**: which modules (`terraform/infra|iam|api`, `backend/users|customer|quotation|s3|db`, `frontend/`).
4. **Dependencies**: infra outputs → contract sync → backend env → frontend config; note `scripts/sync-contract.ps1` (run by the **user** only).
5. **Risks**: permissions, state machine, DB migrations, per-module OpenAPI changes and their frontend impact.
6. **Propose sequence**: ordered steps with parallelizable work called out.

## Trade-off framing

For each option give:

- **Fit** to spec / MVP scope  
- **Blast radius** (modules, migrations, IaC)  
- **Verification** cost  

Prefer smallest vertical slice that proves the workflow end-to-end.

## Deliverable format

```markdown
## Goal
## Spec references (files + sections)
## Recommended sequence
1. ...
## Module owners (agent + folder)
## Open questions / assumptions
## Definition of done
```

If implementation is next, hand off via [specialist-prompts](../specialist-prompts/SKILL.md).

## Reminders

- One-time dev env: `dev-setup/setup.ps1` (user runs).
- Orchestrator does not run apply/build/test gates.