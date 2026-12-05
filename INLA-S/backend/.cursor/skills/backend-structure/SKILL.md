---
name: backend-structure
description: Backend layout, modules and Node/Lambda/Neon stack. Use for onboarding or deciding which module owns a change.
---

# Backend structure (INLA-S)

## Top level (`backend/`)

| Item | Purpose |
|------|---------|
| `package.json` | Workspace tooling |
| `api-spec.yaml`, `scripts/merge-api-spec.mjs` (if present) | **Legacy** aggregate — not maintained; do not read, run, or recommend |
| `users/`, `customer/`, `quotation/`, `s3/`, `db/` | Deployable modules (each has `.cursor/rules/` + skills) |

Node **≥ 20**, **CommonJS** in Lambdas. No TypeScript in current modules.

## Module summary

### `db/` — `inla-s-db`

- Neon Serverless Postgres over HTTPS (`@neondatabase/serverless`).
- Migrations: `node-pg-migrate`, `npm run migrate` with `DATABASE_URL`.
- Exports: `query`, `transaction`, `runWithRequestContext` from `src/index.js`.
- Authority: `SCHEMA.md`, `migrations/`.
- Seeds under `seeds/dev/`.

### `users/` — `inla-s-users`

- Lambda + Cognito Identity Provider SDK only.
- Env: **`USER_POOL_ID`** (no database).
- OpenAPI: `users/openapi.yaml`.

### `customer/` — `inla-s-customer`

- Lambda + `inla-s-db` (`file:../db`).
- Env: **`DATABASE_URL`** (fail fast in handler).
- Roles: ADMIN full; SALES via `customer_sales_relations`.
- Writes: **`runWithRequestContext`**; audit via DB triggers, not JS inserts.
- OpenAPI: `customer/openapi.yaml`.

### `quotation/` — `inla-s-quotation`

- Lambda + DB; attachment rows store only `storageKey` (list/confirm/remove reference). No file handling — that is `s3/`.
- Workflow/tasks/SLA; tests: `npm test` (`node --test`).
- OpenAPI: `quotation/openapi.yaml`.

### `s3/`

- Lambda + S3 (`@aws-sdk/client-s3`, presigner): the **only** module touching files/images — presigned upload/download (GET reusable within a page session until expiry), delete object; parent scope check before every presign/delete by invoking the quotation Lambda synchronously (`checkStorageAccess`). **No database access** (no `inla-s-db`, no `DATABASE_URL`). Owns the `storageKey` format (`s3-storage-access`); other modules only store `storageKey`.
- Env: bucket name from env (e.g. `ATTACHMENTS_BUCKET`, see `s3/README.md`) — no hard-coded bucket; `ALLOWED_KEY_PREFIXES`; **`QUOTATION_LAMBDA_NAME`** (required for parent scope checks).
- OpenAPI: `s3/openapi.yaml`.

## Cross-cutting rules

- **DB env name:** `DATABASE_URL` only — no alternate names in backend code.
- **API changes:** update the owning module `openapi.yaml` — it is the only contract (frontend reads it directly). Field/validation changes → module agent notes likely affected frontend code.
- **Infra IDs:** from contract/env — never hard-code in review recommendations as repo facts.

## More detail

See [reference.md](reference.md) for handler layout patterns and commands.

## Routing

Implementation belongs in the submodule workspace, not `backend/` root. **Plan + user approval first:** [plan-before-implement](../plan-before-implement/SKILL.md). Then hand off via [backend-specialist-prompts](../backend-specialist-prompts/SKILL.md).