---
name: inla-s-db-migrations
description: node-pg-migrate SQL files. Use for schema changes, enums, tables, triggers, backfills, migration numbering.
---

# SQL migrations (`backend/db/migrations/`)

## Workflow

1. Confirm change against **`SCHEMA.md`** (and `repo/` drafts for quotation work — see `inla-s-db-quotation-repo`).
2. Add a **new** file; never rewrite applied migrations.
3. Name: `NNN_snake_case_topic.sql` (next integer after latest, e.g. `032_…`).
4. Update **`SCHEMA.md`** in the same change when the model changes.
5. Document migrate command in reply; run only if user asks or local verify is requested.

## Tooling

```powershell
npm run migrate
```

Uses `node-pg-migrate up --migrations-dir migrations --database-url-var DATABASE_URL`.

## File conventions

- Prefer explicit `public.` schema qualifiers.
- Use `SET search_path = pg_catalog, public` on volatile functions when needed (see `008_quotations_core.sql`).
- Separate concerns per migration (enums → core tables → indexes → audit triggers).
- Quotation audit triggers: follow checklist in `repo/quotation-audit-checklist.md`; many land in dedicated migrations (e.g. `013_audit_quotation.sql` pattern).
- Money: `numeric(18,2)` for VND per `SCHEMA.md` §1.

## Product rules (common pitfalls)

- Customer `tax_id`: required, unique, CHECK `^\d{10}$` or `^\d{13}$`.
- Phone: `+84` + 8–11 digits CHECK.
- Quotation codes: `QUO-YYMMDD-XXX-NNN` (Asia/Ho_Chi_Minh; `next_quotation_code(sales_username, user_id)`, migration 042) — the only format; `BG-…` is retired.
- `quotations.customer_id` → `ON DELETE RESTRICT`.
- No Hibernate Envers — audit via `audit_events` + triggers + `runWithRequestContext`.

## Seeds

Dev only (`seeds/dev/`). Order: migrate → `seed:dev` → `seed:quotations:dev`; tear down quotations before customers. Never run seeds when `NODE_ENV=production`.

## Quality gate

- Forward-only, focused diff.
- If conflict with `SCHEMA.md`, stop and ask user before migrating.