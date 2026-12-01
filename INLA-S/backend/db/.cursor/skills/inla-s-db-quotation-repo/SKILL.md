---
name: inla-s-db-quotation-repo
description: Quotation drafts in backend/db/repo (history only). Use only when the user asks to refresh drafts or re-check audit coverage.
---

# Quotation repo (`backend/db/repo/`)

## When to use

- **Default (customer and quotation):** `SCHEMA.md` is the live contract — work from it and the existing `migrations/`.
- Use `repo/` drafts **only when the user asks** (e.g. refreshing quotation drafts, re-checking audit coverage against `quotation-audit-checklist.md`). `repo/` is history/draft, not the source of truth.

## Files

| File | Purpose |
|------|---------|
| `quotation-schema.md` | Draft model from product docs |
| `quotation-audit-checklist.md` | Required audit/trigger coverage |
| `quotation-db-agent-task.md` | Deliverables and stop gates |
| `document-index.md` | Maps `document/` docx → schema sections |

## Workflow

1. Read `quotation-schema.md` + `quotation-audit-checklist.md`.
2. Use `document-index.md` to know which product docs matter (user may ask to read `document/` — then read-only outside `backend/db` is allowed).
3. Update **`SCHEMA.md`**; publish migration plan in the reply.
4. **Wait for user approve** before new `migrations/NNN_*.sql` (per `repo/README.md`).
5. After apply, keep `SCHEMA.md` as live contract; treat `repo/` as history/draft unless user asks to refresh drafts.

## Audit

All quotation DML that should audit must go through consumers’ `runWithRequestContext` — DB triggers read session vars. No Envers. Optional `quotation_revisions` at submit milestones per `SCHEMA.md`.

## Scope

Implement only under `backend/db/`. Application/OpenAPI follow-up belongs to other agents (describe in comments or handoff text, do not edit their files).