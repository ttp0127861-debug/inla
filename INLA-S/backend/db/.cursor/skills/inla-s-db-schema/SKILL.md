---
name: inla-s-db-schema
description: SCHEMA.md is the authoritative Postgres model. Use before or while changing migrations, enums, constraints.
---

# Schema authority (`SCHEMA.md`)

## Rule

**`SCHEMA.md`** is the single source of truth for DB agents. Do not infer tables from scattered `document/*.md` or frontend mocks unless directed through `repo/document-index.md` / quotation drafts.

## When to edit

- Any migration that changes enums, tables, columns, constraints, triggers, or audit behavior → update `SCHEMA.md` in the same task.
- Product decisions in §1 **override** open doc items — follow the table there (tax_id, codes, soft delete, money type, etc.).

## Domains

1. **Shared audit** — `audit_events`, session vars, `capture_row_change()` triggers.
2. **Customer MVP** — customers, contacts, sales relations, snapshots.
3. **Quotation MVP** — workflow cycles, line items, BM02 sales regions, QA/R&D per line, revisions.

## ERD

`SCHEMA.md` includes mermaid ERD — keep it aligned when adding FKs or major entities.

## Checklist before migrate

- [ ] Change described in `SCHEMA.md` (section + table list).
- [ ] Numbered migration file added under `migrations/`.
- [ ] Audit extensions for new mutable quotation tables (see `repo/quotation-audit-checklist.md`).
- [ ] No authorization matrices stored in DB (app-only).
- [ ] Province: `text` column, no province master table in MVP.
- [ ] Affected modules listed in the reply (`customer` / `quotation` / `s3`) with the SQL or mapper they must update, when tables/columns/enums are renamed, dropped, or changed.

## Conflicts

If user request conflicts with `SCHEMA.md`, **ask before migrating**.

## Related

Quotation drafts in `repo/` (only when the user asks): skill `inla-s-db-quotation-repo`.