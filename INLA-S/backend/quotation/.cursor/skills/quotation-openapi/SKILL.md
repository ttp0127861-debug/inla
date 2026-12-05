---
name: quotation-openapi
description: Keep quotation openapi.yaml aligned with routeKey handlers and camelCase schemas. Use when changing quotation APIs.
---

# Quotation OpenAPI

Single module spec: `openapi.yaml` at workspace root (OpenAPI 3.0.3).

## Conventions (from existing spec)

- Path param `{code}`: `QUO-YYMMDD-XXX-NNN` (migration 042)
- Request/response JSON: **camelCase**
- Document read scope (SALES own vs department-wide vs ADMIN) and write gates per operation
- Security: `cognitoAccessToken` (JWT)
- Describe env: `ATTACHMENTS_ENABLED` (ATT minimums on task complete). S3 presign paths belong in `backend/s3` OpenAPI.

## Change workflow

1. Implement handler + `src/index.js` `routeKey` first (or in the same change).
2. Add or update `paths`, `operationId`, request bodies, and response schemas.
3. Reuse existing component schemas where possible (`QuotationDetail`, line items, tasks).
4. Error responses: consistent with `{ error: { code, message } }` patterns used in code.

## Out of scope for this agent

- Editing other modules' specs or frontend code. This `openapi.yaml` is the contract the frontend reads directly — there is no aggregated backend spec.

## Verification

- Grep `routeKey` strings in `src/index.js` against `paths` keys in `openapi.yaml`.
- README “routeKey map” table should stay consistent for human docs (update if you change routes).
- Field renamed/removed/added or validation changed → reply names the likely affected frontend code (e.g. `frontend/src/api/quotations.ts`); do not edit frontend.