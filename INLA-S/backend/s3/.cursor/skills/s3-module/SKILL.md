---
name: s3-module
description: s3 Lambda hub (presign, storageKey validation, parent scope checks). Use when working in backend/s3 or onboarding.
---

# S3 module hub

**Before coding:** [plan-before-implement](../plan-before-implement/SKILL.md) — user must approve the plan.

## Layout (target — scaffold if missing)

| Path | Role |
|------|------|
| `src/index.js` | `routeKey` router, env gates, auth gate, global error mapping |
| `src/handlers/*.js` | Per-route HTTP: parse, auth check, call service, return `json`/`fail` |
| `src/services/*.js` | S3 operations, key policy, key parsing (`storageKey.js`), parent scope check by invoking the quotation Lambda (`quotationAccess.js`) — no database access |
| `src/middleware/auth.js` | Cognito JWT, principal enrichment, role helpers |
| `src/lib/http.js` | `json`, `fail`, `mapError` |
| `src/lib/request.js` | `readBody`, `pathParam`, `parsePagination` |
| `src/services/validation.js` | Request parsing; throws `ValidationError` |
| `openapi.yaml` | Module-owned OpenAPI; must match code |
| `README.md` | Env vars, local smoke events, bucket/key conventions |

## Task checklist

1. Confirm route exists or add branch in `src/index.js` (`event.routeKey`).
2. Handler in `src/handlers/` — keep thin.
3. Validate `storageKey` (format + `fileName` rule + `ALLOWED_KEY_PREFIXES`) — [s3-storage-access](../s3-storage-access/SKILL.md) § Storage key conventions.
4. **Parent scope check** before every presign PUT, presign GET, and object delete — [s3-auth-access](../s3-auth-access/SKILL.md) § Parent resource scope check (synchronous invoke of the quotation Lambda; not allowed → 404, invoke error → 500). Section `qa` → 403 before the invoke. This module never connects to the database.
5. S3 calls in `src/services/` — bucket from env; no hard-coded ARNs.
6. Update **`openapi.yaml`** for any API surface change.
7. Local smoke: `README.md` example with JWT claims + bucket env + `QUOTATION_LAMBDA_NAME`. Unit tests stub `@aws-sdk/client-lambda`.

## Cross-module reference (read-only)

Only this module does presign/upload/download/delete-object. Other modules only store `storageKey` (e.g. quotation attachment rows: list/confirm/remove reference in `backend/quotation/src/services/attachments.js`). The access rules for presign live in quotation (`src/services/storageAccess.js`, internal action `checkStorageAccess`). You may **read** quotation to see how keys are stored and checked; do not edit it from this workspace.

## Related skills

- New or changed HTTP route: [s3-api-change](../s3-api-change/SKILL.md)
- S3 bucket, keys, presign: [s3-storage-access](../s3-storage-access/SKILL.md)
- Cognito and route authorization: [s3-auth-access](../s3-auth-access/SKILL.md)

## Out of scope

If asked to edit files outside `backend/s3/`, follow `s3.mdc` mandatory refusal (Vietnamese sentence first).