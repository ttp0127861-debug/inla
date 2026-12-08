---
name: s3-auth-access
description: JWT auth, parent scope check (synchronous invoke of the quotation Lambda, 404) and upload/delete permission matrix for s3. Use for any permission logic.
---

# S3 auth and access

## Module gate

In `src/index.js` before routing (pattern from other backend Lambdas):

- Missing or invalid JWT claims → **401** `UNAUTHORIZED`
- Roles allowed for this module must match **`openapi.yaml`** and `middleware/auth.js`
- Disallowed roles → **403** `FORBIDDEN`

## Principal enrichment

When the module uses enriched principals (quotation/customer style):

- Username for audit/ownership: lowercase **email** when available.
- If JWT `username` is a UUID, optional Cognito **`GetUser`** with Bearer access token to load `email`.
- Store on `event.__principal`: `{ username, role, groups }`.

Use `getPrincipal(event)` in services — not raw claims after enrichment.

## Object and prefix scope

Define rules in **this module’s** OpenAPI, for example:

| Concern | Typical pattern |
|---------|-------------------|
| Read metadata | Caller must pass auth + resource scope check |
| Presign upload | Role + **parent resource scope check** (below) |
| Download / GET URL | Same scope check; short-lived presigned GET |
| Delete object | Same scope check (write rules of the parent resource) |
| Draft delete cleanup (internal invoke from quotation Lambda, no `routeKey`) | No user and no scope check; only `quotations/{code}/` with a valid code; IAM lets only the quotation Lambda role invoke |

When hiding existence of resources, return **404** `NOT_FOUND` instead of **403** if product requires it (match quotation SALES owner pattern).

## Parent resource scope check (mandatory — before presign PUT, presign GET, delete object)

The client derives `storageKey`, so the key alone proves nothing. Before signing or deleting, verify the caller may access the **parent record** encoded in the key:

1. Validate the key format (`s3-storage-access` § Storage key conventions) and split it into `quotationCode`, `lineNumber`, `section`, `fileName` (`src/services/storageKey.js`). Wrong shape → **400**, no invoke.
   - Only `sales`, `rnd`, `executor_consolidation` hold files (`FILE_SECTIONS`, `src/services/storageKey.js`). Section `qa` (QUO-06; spec-delta `2026-12-08-attachment-sections`): get → **404**, put/delete → **403** `FORBIDDEN` for every role, no invoke (`src/handlers/presign.js`). Quotation also answers `allowed: false` for `qa` as a second guard.
2. **Ask the quotation Lambda** — this module never connects to the database. Synchronous Lambda invoke (`InvocationType: "RequestResponse"`, `@aws-sdk/client-lambda`, env `QUOTATION_LAMBDA_NAME`; `src/services/quotationAccess.js`):
   ```json
   {
     "source": "inla.s3",
     "action": "checkStorageAccess",
     "operation": "put | get | delete",
     "quotationCode": "QUO-…", "lineNumber": 1, "section": "sales", "fileName": "a.png",
     "requestContext": { "authorizer": { "jwt": { "claims": { } } } },
     "headers": { "authorization": "Bearer …" }
   }
   ```
   Forward the caller's JWT claims and Bearer token unchanged; quotation resolves the principal exactly as for its HTTP routes. Quotation answers `{ "allowed": true | false }` (`backend/quotation/src/handlers/internal.js` → `src/services/storageAccess.js`).
3. Only `allowed: true` → sign. `forbidden: true` (quotation says the caller can read the quotation but may not change this section, e.g. `rnd` for non-R&D, QUO-07; `executor_consolidation` for non-EXECUTOR, QUO-08) → **403** `FORBIDDEN`. Anything else → **404** `NOT_FOUND` (same as quotation for non-owner SALES). s3 never decides 403 itself except the fixed `qa` rule in step 1. Invoke error or `FunctionError` → **500** (never turn an outage into 404).
4. **Permission matrix (decided by the user, enforced in quotation):** whoever may edit a section's data may upload/delete that section's files, at that stage only.

   | Operation | Allowed |
   |---|---|
   | Presign GET (view/download) | Any role that can read the quotation (SALES: owner only; other roles: non-draft only) **and** a `quotation_attachments` row exists for that code, line, section and file name (soft-deleted included) |
   | Upload/delete in section `sales` | SALES **owner**, while the quotation is `draft` |
   | Any action in section `qa` | **No one** — get 404 / put, delete 403 in s3 (step 1); quotation `storageAccess.js` also returns `false` |
   | Upload/delete in section `rnd` | R&D only, while `qa_rnd_review` (QUO-07); other reader → 403. Max 10 files per line |
   | Upload/delete in section `executor_consolidation` | EXECUTOR only, while `executor_consolidation` (QUO-08, user decision 2026-12-08); other reader → 403. Max 3 files per line, not required at complete |
   | ADMIN | Read only (presign GET); no upload/delete |
   | Quotation `approved`, `rejected`, `closed` or `cancelled` | No upload/delete for anyone |

   Upload/delete do not require an attachment row: the PUT runs before or alongside the save, and the S3 delete runs after the DB row is gone. Changing the matrix is quotation work (`storageAccess.js` + its tests); s3 code does not change.
5. This module holds **no** database access (no `inla-s-db`, no `DATABASE_URL`, no SQL).

## ADMIN-only operations

Use `requireAdmin(event)` in handlers for operations marked ADMIN-only in OpenAPI.

## Testing locally

Synthetic event needs `requestContext.authorizer.jwt.claims`:

- `'cognito:groups'`: role under test
- `email`: caller email (quotation checks ownership with it)

Unit tests stub `@aws-sdk/client-lambda` (`test/presign-scope.test.js`); a local run calls the real quotation Lambda. Document smoke examples in `README.md`.

## Out of scope

Cognito pool configuration, IAM bucket policies and the s3 → quotation `lambda:InvokeFunction` policy (`api/s3.tf`) live in **terraform/** — read for context; do not edit from this workspace.