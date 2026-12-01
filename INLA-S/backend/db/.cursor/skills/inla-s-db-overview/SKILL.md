---
name: inla-s-db-overview
description: backend/db orientation (Neon Postgres, migrations, shared client). Use for onboarding or how other modules use inla-s-db.
---

# INLA-S `backend/db` overview

**Before coding:** [plan-before-implement](../plan-before-implement/SKILL.md) — user must approve the plan.

## Package

- **npm name:** `inla-s-db` (`package.json`)
- **Entry:** `src/index.js` (CommonJS)
- **Node:** `>= 20`
- **Dependencies:** `@neondatabase/serverless`, `node-pg-migrate` (dev)

## Folder layout

| Path | Role |
|------|------|
| `src/index.js` | Sole Neon HTTP client; exports `query`, `transaction`, `runWithRequestContext`, `isDatabaseConfigured`, `DATABASE_URL_ENV` |
| `migrations/` | Forward-only SQL via `node-pg-migrate` (`NNN_descriptive_name.sql`) |
| `SCHEMA.md` | Authoritative schema narrative for migrations |
| `repo/` | Quotation drafts/checklists before merging into `SCHEMA.md` |
| `seeds/dev/` | Dev-branch seed scripts (never production) |
| `scripts/migrate-and-seed.ps1` | Local dev migrate + seed helper |
| `.cursor/rules/db.mdc` | Module + workspace boundary rules |

## Config

- **One variable:** `process.env.DATABASE_URL` for runtime, migrate, and seeds.
- Never log full connection strings; `src/index.js` redacts `postgres://…` in errors.

## Commands (from `backend/db/`)

```powershell
$env:DATABASE_URL = "<neon url>"
npm run migrate
npm run seed:dev
npm run seed:quotations:dev
```

Do not run `migrate` on module import, or in Lambda handlers; run migrations only when the user asks.

## Consumers

Other backend Lambdas `require` this package and must **not** create their own `neon()` or `pg` pools. DB-backed handlers should fail fast if `!isDatabaseConfigured()`.

## Writable scope

Agents with workspace root `backend/db` edit **only** this tree. See rule **Workspace boundary** in `db.mdc` and skill `inla-s-db-scope`.

## Deeper skills

- Migrations → `inla-s-db-migrations`
- Runtime client / audit → `inla-s-db-client`
- Schema authority → `inla-s-db-schema`
- Quotation draft workflow → `inla-s-db-quotation-repo`