---
name: s3-auth-access
description: JWT auth, parent scope check (EXISTS, 404) and upload/delete permission matrix for s3. Use for any permission logic.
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

1. Validate the key format (`s3-storage-access` § Storage key conventions) and extract the parent id (quotation: `{code}`).
2. Run an **existence check only** via `inla-s-db` `query()` — no data is read or returned, e.g.:
   ```sql
   SELECT EXISTS (
     SELECT 1 FROM quotations
     WHERE code = $1
       AND ($2::text IS NULL OR sales_owner_username = $2)
   ) AS ok
   ```
   Pass the caller's lowercase email as `$2` for **SALES** (owner only); `NULL` for roles that may see all quotations per quotation read rules. Table/column names must match `../db/SCHEMA.md` (read it before writing the query).
3. `ok = false` → **404** `NOT_FOUND` (same as quotation for non-owner SALES). Never 403 for "exists but not yours".
4. **Permission matrix (decided by the user):** whoever may edit a section's data may upload/delete that section's files, at that stage only.

   | Operation | Allowed |
   |---|---|
   | Presign GET (view/download) | Any role that can read the quotation (SALES: owner only) |
   | Upload/delete in the SALES section(s) (e.g. BM02 sales images) | SALES **owner**, while the quotation is draft / editable by SALES |
   | Upload/delete in QA / R&D section(s) | That role only, while its task for that line is open |
   | ADMIN | Read only (presign GET); no upload/delete |
   | Quotation finalized or cancelled | No upload/delete for anyone |

   Exact `{section}` values and the statuses/tasks that count as "editable" / "open" come from quotation code (`quotation-workflow-auth`, `quotation-domain`, quotation `openapi.yaml`) — **needs checking in the repo**; if unclear, ask the user. For upload/delete, extend the EXISTS query with the needed status/task condition — still an existence check only.
5. This module **never writes** quotation tables; existence queries only.

Requires `DATABASE_URL` in this Lambda (see `s3-storage-access` § Environment).

## ADMIN-only operations

Use `requireAdmin(event)` in handlers for operations marked ADMIN-only in OpenAPI.

## Testing locally

Synthetic event needs `requestContext.authorizer.jwt.claims`:

- `'cognito:groups'`: role under test
- `email`: user matching ownership rules in seed data (if DB-backed)

Document smoke examples in `README.md`.

## Out of scope

Cognito pool configuration and IAM bucket policies live in **terraform/** — read for context; do not edit from this workspace.