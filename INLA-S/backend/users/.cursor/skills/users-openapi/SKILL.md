---
name: users-openapi
description: Keep users openapi.yaml aligned with the Lambda (schemas, security, errors). Use when changing user API responses or parameters.
---

# OpenAPI sync (openapi.yaml)

## Rule

Every behavioral API change in this module requires an **same-PR / same-task** update to `openapi.yaml`. This file is the contract the frontend reads directly — there is no aggregated backend spec.

## Structure to reuse

- **Security:** `cognitoAccessToken` on all routes
- **Errors:** `#/components/responses/*` — codes match `lib/http.js` (`VALIDATION_ERROR`, `FORBIDDEN`, etc.)
- **User schema:** attributes map to Cognito (`email`, `name`, `phone_number`, `custom:level`, single `role`)
- **Pagination:** `page`, `pageSize` (default 20, max 100) on list users
- **Query filters:** `q`, `role`, `enabled` on `GET /users`

## Edit workflow

1. Locate path under `paths:` or add new path + `operationId`.
2. Mirror handler status: 201 on create, 200 on success mutations, error refs for 4xx/5xx.
3. Update `components/schemas` when response shape changes.
4. Refresh `description` blocks when auth rules change (e.g. ADMIN vs SALES read).

## Descriptions worth preserving

- No stage prefix on HTTP API host
- Single role; EXECUTOR uniqueness
- No delete endpoint; rollback-only delete in implementation

## Verify

- Request body required fields match `parseCreate` / `parseUpdate`
- Role enum matches `ROLES` in `validation.js`
- Field renamed/removed/added or validation changed → reply names the likely affected frontend code (e.g. `frontend/src/api/users.ts`); do not edit frontend