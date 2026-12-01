---
name: backend-api-spec
description: Per-module OpenAPI ownership (no aggregated spec). Use when reviewing the API surface or planning endpoint/field changes.
---

# Backend API spec

## Ownership

| File | Owner | Who edits |
|------|--------|-----------|
| `users/openapi.yaml` | Users module | Workspace `backend/users/` |
| `customer/openapi.yaml` | Customer module | `backend/customer/` |
| `quotation/openapi.yaml` | Quotation module | `backend/quotation/` |
| `s3/openapi.yaml` | S3 module | `backend/s3/` |

There is **no aggregated backend spec**. `backend/api-spec.yaml`, `scripts/merge-api-spec.mjs` and the `api-spec:merge` script (if still present in the repo) are **legacy — not maintained, do not read, run, or recommend them**.

Orchestrator: **review** consistency between code routes and module OpenAPI; route edits to the owning specialist.

## Review checklist

1. `event.routeKey` (or equivalent) in `src/index.js` matches paths/methods in module `openapi.yaml`.
2. Request/response JSON uses **camelCase** where module conventions say so.
3. Security and role descriptions match `middleware/auth.js` behavior.
4. Field renamed/removed/added or validation/constraints changed → the module agent's reply names the likely affected frontend code (frontend agent then updates it).

## Cross-module consumers

The frontend reads the **owning module's** `openapi.yaml` directly (skill `frontend-api-contract` in `frontend/`) when it renames/removes fields, changes field validation/constraints, or changes an API call. Keep each module spec accurate — it is the only contract.
