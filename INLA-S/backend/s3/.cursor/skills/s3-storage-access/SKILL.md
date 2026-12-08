---
name: s3-storage-access
description: S3 presign PUT/GET and delete, storageKey format and fileName rule, 50 MB limit, env. Use for uploads, downloads, deletes, S3 errors.
---

# S3 storage access

## Environment

| Variable | Required | Notes |
|----------|----------|--------|
| `ATTACHMENTS_BUCKET` (or name in README) | For object APIs | Empty bucket → **500** with clear message; never silent fallback bucket |
| `QUOTATION_LAMBDA_NAME` | **Yes** — parent scope checks (`s3-auth-access`) | Quotation Lambda name (set by Terraform); missing → **500** before presign. This module has **no** `DATABASE_URL` |
| `ALLOWED_KEY_PREFIXES` | Yes (set by Terraform, default `quotations/`) | Reject keys whose prefix is not listed; must agree with § Storage key conventions |

Prefer SDK default credential chain and **runtime region** on Lambda. Avoid setting reserved Lambda env vars unless documented.

## Client setup

```javascript
const { S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectCommand } = require("@aws-sdk/client-s3");
const { getSignedUrl } = require("@aws-sdk/s3-request-presigner");

function attachmentBucket() {
  return process.env.ATTACHMENTS_BUCKET || "";
}

function s3Client() {
  return new S3Client({});
}
```

Adjust factory if the module documents a non-default region for local development only.

## Presigned upload (PUT)

1. Accept the client-derived `storageKey` and **validate** it against § Storage key conventions and `ALLOWED_KEY_PREFIXES` (allowed domain prefix, segments, safe `fileName`). Reject anything else with 400.
2. **Parent scope check** (`s3-auth-access` § Parent resource scope check) — ask the quotation Lambda; not allowed → 404. Section `qa` → get 404, put/delete 403 before the check (`s3-auth-access` step 1).
3. Client sends `storageKey`, `contentType`, and file **size in bytes**. Reject size > max upload size (§ Limits) with 400.
4. `PutObjectCommand` with `Bucket`, `Key`, `ContentType`, **`ContentLength`** (the declared size) → `getSignedUrl(client, command, { expiresIn: ... })`. Signing `ContentLength` is what enforces the size — a presigned PUT without it cannot limit size. Return `uploadUrl`, expiry, and the exact headers the client must send (`Content-Type`, `Content-Length`). Upload method is **PUT** (not presigned POST).
5. The client then sends `storageKey` to the module that owns the record (e.g. quotation `…/attachments/confirm`); that module stores the reference. Verifying the object exists (`HeadObject`) is done here if an s3 endpoint for it is defined in OpenAPI.

## Presigned download (GET)

- Same key validation + **parent scope check** as upload, then `GetObjectCommand` + presigner for a time-limited link (input: `storageKey` from the owning module's API).
- The frontend may **reuse** a presigned GET URL within the same page session until it expires; it must not persist it (storage, DB, URLs shared outside the page).

## Delete object

- Same key validation + parent scope check (write rules), then `DeleteObjectCommand`. Removing the `storageKey` from the record is the owning module's job.
- **Draft delete cleanup (internal invoke, no route):** the quotation Lambda invokes this Lambda with `{ source: "inla.quotation", action: "deleteQuotationObjects", quotationCode }` after the draft row is deleted; `ListObjectsV2` + `DeleteObjects` every object under `quotations/{code}/` (code must match `QUO-YYMMDD-XXX-NNN`, prefix must be allowed). Invalid input → log and drop; S3 error → throw (async retry). See `s3/README.md`.

## Routes

- Paths/methods come from `s3/openapi.yaml`. Terraform must expose each route (today its skill lists only `POST /storage/presign` — presign GET / delete routes **need checking in the repo**; ask the terraform agent via the user, do not assume).
- Do not expose permanent public URLs unless OpenAPI explicitly documents public objects.

## Storage key conventions (single source for the whole app)

Field name everywhere: **`storageKey`**. The **client derives** the key; this module validates it.

| Domain | Format |
|--------|--------|
| Quotation attachments | `quotations/{code}/{lineNumber}/{section}/{fileName}` |

- A new domain (e.g. customer images) must get its format added to this table **first** (ask the user) — do not invent one in code.
- **No UUID / unique segment.** Uploading the same `fileName` to the same `{code}/{lineNumber}/{section}` **overwrites** the existing object — this is intended. Do not add random ids to keys.
- Segments (quotation):
  - `{code}`: `QUO-YYMMDD-XXX-NNN` only (`BG-…` is retired).
  - `{lineNumber}`: positive integer.
  - `{section}`: `sales`, `qa`, `rnd`, `executor_consolidation` (DB `attachment_section_enum`; checked in `src/services/storageKey.js`; `accounting` dropped in `055`, `executor_intake` in `060` → 400). `qa` still parses as a valid key for old objects, but presign answers 404 (get) / 403 (put, delete) for it.
- **`fileName` rule (client sanitizes, server validates the same rule):**
  1. Unicode **NFC**; Vietnamese letters are **kept**.
  2. Whitespace → `-`; collapse repeated `-`.
  3. Remove `/ \ ? # % * : | " < >` and control characters.
  4. Max **120** characters including the extension; keep the extension (lower-case).
  5. Must not be empty, `.` or `..`, and must not start with `.`.
  The server rejects a non-conforming name with 400 (it does not silently rewrite).
- Validate: prefix matches a row above (and `ALLOWED_KEY_PREFIXES`), segment count/shape matches, `fileName` follows the rule.
- Reject `..`, leading `/`, empty segments, and control characters.
- Other skills (quotation, frontend) reference this table instead of restating rules.

## Limits and errors

- **Max upload size: 50 MB (50 × 1024 × 1024 bytes) per file, every type.** Keep it as one constant in the s3 service code and document it in `README.md` (no env var unless the user asks). Enforced by validating the declared size and signing `ContentLength` (see Presigned upload); size > limit → **400** `VALIDATION_ERROR`. **Needs checking:** s3 code currently does not enforce the size (it only signs `ContentLength`); the limit is enforced in quotation `validateAttachmentFile` and frontend `QUOTATION_ATTACHMENT_MAX_MB`.
- Map AWS SDK errors in `lib/http.js` `mapError` — do not leak raw AWS message bodies to clients.
- Throttle: rely on API Gateway + sensible presign expiry (e.g. 5–15 minutes).

## No database

This module stores no rows and never connects to Postgres. Attachment metadata belongs to quotation; questions about quotation data go through the quotation Lambda (`s3-auth-access`).

## Verify

- Unit tests mock the S3 and Lambda clients where present.
- Manual: presign → `curl -X PUT` to URL → confirm endpoint in quotation.