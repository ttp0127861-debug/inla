# INLA-S S3 presign Lambda

Shared presigned URL service for S3 (`PUT` / `GET` / `DELETE`). Deployed as its own Lambda with bucket and key prefix allowlists.

Clients supply the full **`objectKey`**; this Lambda does **not** generate keys, enforce upload quotas, or resolve PUT conflicts (same key → client/S3 overwrite rules).

## Environment

| Variable | Required | Notes |
|----------|----------|--------|
| `ALLOWED_BUCKETS` | Yes* | Comma-separated bucket names clients may presign. |
| `ATTACHMENTS_BUCKET` | Yes* | Used when `ALLOWED_BUCKETS` is unset (single-bucket mode). |
| `ALLOWED_KEY_PREFIXES` | Yes | Comma-separated key prefixes, e.g. `quotations/`. |
| `QUOTATION_LAMBDA_NAME` | Yes | Name of the `backend/quotation` Lambda, asked for the parent scope check before every presign. Unset → presign returns **500**. |
| `PRESIGN_EXPIRES_SECONDS` | No | Default `900` (15 minutes). Clamped to 60–3600 when set. |

\* At least one bucket source must be configured or presign returns **500**.

This Lambda does **not** connect to the database (no `DATABASE_URL`, no `inla-s-db`).

Do **not** set `AWS_REGION` on Lambda unless product docs require it; the runtime provides region for the SDK.

## Route (`event.routeKey`)

| Method | Path | routeKey |
|--------|------|----------|
| POST | `/storage/presign` | `POST /storage/presign` |

## Parent scope check (calls the quotation Lambda)

The client builds the key, so the key alone proves nothing. Before signing, `src/services/quotationAccess.js` invokes the quotation Lambda synchronously (`InvocationType: "RequestResponse"`, not via API Gateway) with the caller's JWT claims and Bearer token:

```json
{
  "source": "inla.s3",
  "action": "checkStorageAccess",
  "operation": "get",
  "quotationCode": "QUO-261201-963-01",
  "lineNumber": 3,
  "section": "sales",
  "fileName": "bao-gia.pdf",
  "requestContext": { "authorizer": { "jwt": { "claims": { "...": "..." } } } },
  "headers": { "authorization": "Bearer ..." }
}
```

- Quotation answers `{ "allowed": true | false }`; the rules live in `backend/quotation/src/services/storageAccess.js` (summary in `openapi.yaml`).
- Anything other than `allowed: true` → **404** `NOT_FOUND`.
- Invoke error or quotation `FunctionError` (e.g. DB down) → **500**, never 404.
- IAM: this Lambda role has `lambda:InvokeFunction` on the quotation Lambda only (terraform `api/s3.tf`).

## Internal invoke (no route): delete a quotation's objects

When a SALES owner deletes a draft, the quotation Lambda (after its DB transaction commits) calls this Lambda directly with the Lambda Invoke API, `InvocationType: "Event"`. It does not go through API Gateway. The event has **no** `routeKey`:

```json
{ "source": "inla.quotation", "action": "deleteQuotationObjects", "quotationCode": "QUO-261201-963-01" }
```

- Deletes every object under `quotations/{quotationCode}/` in the attachments bucket (`ListObjectsV2` + `DeleteObjects`), including soft-deleted and never-confirmed uploads.
- `quotationCode` must match `QUO-YYMMDD-XXX-NNN`, and `quotations/` must be in `ALLOWED_KEY_PREFIXES`; otherwise the event is logged and dropped (`{ ok: false }`, no retry).
- An S3 error is thrown so Lambda retries the async event (default 2 retries).
- Only the quotation Lambda role has `lambda:InvokeFunction` on this function (terraform `api/`). API Gateway events always carry `routeKey`, so browsers cannot reach this branch.
- IAM: `s3:ListBucket` and `s3:DeleteObject` on `quotations/*`.

## Internal invoke (no route): copy a quotation's files (clone)

When a quotation is cloned, the quotation Lambda copies the attachment objects to the new code **before** it writes the database rows. Synchronous Lambda Invoke (`RequestResponse`), no `routeKey`:

```json
{ "source": "inla.quotation", "action": "copyQuotationObjects",
  "sourceCode": "QUO-261201-963-004", "targetCode": "QUO-261218-963-001",
  "files": [{ "lineNumber": 1, "section": "sales", "fileName": "bao-gia.pdf" }] }
```

- This Lambda builds both keys itself as `quotations/{code}/{lineNumber}/{section}/{fileName}` (`section` must be `sales`, `rnd` or `executor_consolidation`) and copies each object with `CopyObject` in the same bucket. Content type is kept; tags are not copied (`TaggingDirective: REPLACE` with no tag, so reading source tags is not needed).
- `sourceCode` and `targetCode` must match `QUO-YYMMDD-XXX-NNN` and differ; 1..1000 files; keys must pass `ALLOWED_KEY_PREFIXES`. Bad input → `{ "ok": false, "error": "VALIDATION_ERROR" }` and nothing is copied.
- Success: `{ "ok": true, "copied": <n>, "missing": [{ "lineNumber", "section", "fileName" }] }`. A source object that does not exist (`NoSuchKey` / 404) is logged and listed in `missing`; the other files are still copied. Copies run 8 at a time. If one copy fails for any other reason, the copies already made by this call are deleted (best effort, logged if that also fails) and the error is thrown, so the caller gets a `FunctionError` and cancels the clone.
- Only the `inla.quotation` source may call it (same `lambda:InvokeFunction` rule as the other actions).
- IAM: `CopyObject` needs `s3:GetObject` on the source key and `s3:PutObject` on the target key; both are already granted on `quotations/*`. Not yet exercised on the real bucket: check it on dev first.

## Internal invoke (no route): presign the download of a generated file (print PDF)

When a user prints a form, the quotation Lambda (after its own permission check) first calls the file-generator Lambda, which generates the PDF and has this Lambda store it (see the next section). Then quotation calls this Lambda **synchronously** (Lambda Invoke, `RequestResponse`) to sign the download URL. Same internal branch as above (no `routeKey`):

```json
{ "source": "inla.quotation", "action": "presignGeneratedDownload",
  "objectKey": "quotations/QUO-261201-963-01/print/<sha256 hex>.pdf",
  "downloadFileName": "YCBG-QUO-261201-963-01.pdf" }
```

Answer: `{ "ok": true, "getUrl", "expiresInSeconds" }`.

- `getUrl` is returned to the browser; it is signed with `ResponseContentDisposition: attachment; filename="..."` and `ResponseContentType: application/pdf` so the browser downloads the file. Nothing is signed for PUT: the PDF is written by this Lambda (next section).
- The key is locked to `quotations/{QUO-code}/print/{name}.pdf` (`name`: `[A-Za-z0-9._-]`, at most 120 chars) and must pass `ALLOWED_KEY_PREFIXES`. Otherwise `{ "ok": false, "error": "VALIDATION_ERROR" }` (nothing is signed).
- S3 or configuration errors are thrown, so the synchronous invoke returns a `FunctionError` and quotation answers 500.
- The `print/` objects sit under `quotations/{code}/`, so the draft-delete cleanup above removes them too.
- IAM: signing needs `s3:GetObject` on `quotations/*`; only the quotation Lambda role may invoke this function.

## Internal invoke (no route): storage for the file-generator Lambda

This Lambda is the **only** one with S3 permissions. The file-generator Lambda has none, so it calls this Lambda synchronously (`RequestResponse`) with `"source": "inla.file-generator"` (no `routeKey`). Each source may only call its own actions; anything else answers `{ "ok": false, "error": "UNKNOWN_ACTION" }`.

| Action | Input | Answer |
|---|---|---|
| `generatedObjectExists` | `objectKey` = `quotations/{code}/print/{name}.pdf` | `{ ok, exists }` |
| `putGeneratedObject` | same `objectKey`, `bodyBase64` | `{ ok, bytes }` |

- `putGeneratedObject` writes with `ContentType: application/pdf` and tag `kind=app-generated`; the body must start with `%PDF-` and be at most 4 MB (a synchronous invoke payload is limited to 6 MB, base64 adds 33%). The bucket lifecycle rule (terraform `api/quotation_attachments.tf`) deletes objects with this tag after 7 days.
- Print templates and the logo ship inside the file-generator zip, so this Lambda has no template action and no permission on `templates/`.
- Bad data → `{ ok: false, error: "VALIDATION_ERROR" }`. A 404 is `false`/`found:false`; a 403 or any other S3 error is thrown (never treated as "missing"), so the file-generator answers `STORAGE_FAILED`.
- IAM: `s3:PutObject`, `s3:PutObjectTagging`, `s3:GetObject` on `quotations/*`; `s3:ListBucket` on the bucket without a prefix condition (needed so a missing key answers 404, not 403). The file-generator role (and quotation for its own actions) reach this function through `lambda:InvokeFunction` in terraform `api/`.

## Object key convention (client-built)

Typical quotation attachment path:

`quotations/{quotationCode}/{lineNumber}/{section}/{fileName}`

Example: `quotations/QUO-261201-963-01/3/sales/bao-gia.pdf`

## Request body (camelCase)

```json
{
  "action": "put",
  "bucket": "your-attachments-bucket",
  "objectKey": "quotations/QUO-261201-963-01/3/sales/bao-gia.pdf",
  "contentType": "application/pdf",
  "contentLength": 12345
}
```

`contentType` and `contentLength` are required when `action` is `put`.

## Response

Presigned URL only — the response does **not** include `objectKey`:

```json
{
  "url": "https://...",
  "expiresInSeconds": 900,
  "method": "PUT"
}
```

## Errors

| Status | When |
|--------|------|
| 400 | Invalid `action`, bucket, key (incl. not `quotations/{code}/{lineNumber}/{section}/{fileName}`), or missing put fields |
| 401 | No JWT claims |
| 404 | Unknown route, or the quotation access check did not allow the action |
| 500 | Missing bucket/prefix/`QUOTATION_LAMBDA_NAME` env, failed quotation access check, or unexpected error |

## Local test event

```json
{
  "routeKey": "POST /storage/presign",
  "body": "{\"action\":\"get\",\"bucket\":\"my-bucket\",\"objectKey\":\"quotations/QUO-261201-963-01/3/sales/bao-gia.pdf\"}",
  "requestContext": {
    "authorizer": {
      "jwt": {
        "claims": {
          "sub": "test",
          "cognito:groups": "SALES"
        }
      }
    }
  }
}
```

Set env before invoking:

```powershell
$env:ALLOWED_BUCKETS = "my-bucket"
$env:ALLOWED_KEY_PREFIXES = "quotations/"
$env:QUOTATION_LAMBDA_NAME = "inla-s-dev-quotation"
```

A local run invokes the real quotation Lambda (needs AWS credentials). Unit tests stub the Lambda client (`test/presign-scope.test.js`).

## Build & deploy

`deploy-s3-api.bat` in this folder packages this Lambda and can apply `terraform/api` for the s3 function only. All API modules: `backend/deploy-api.bat` (ensure it also packages s3 before apply).

```powershell
cd backend\s3
npm ci
npm test
.\deploy-s3-api.bat package
```

Output: `dist/s3.zip` (includes `src`, `node_modules`, `package.json`).

Full deploy (package + targeted Terraform: the s3 function and its invoke-quotation policy). The shell still needs `DATABASE_URL`, only because `terraform/api` requires it for the customer/quotation Lambdas; the s3 Lambda never gets it. Other module zips must exist on disk (`customer`, `quotation`, `users` — run each `deploy-*-api.bat package` if needed).

```powershell
.\deploy-s3-api.bat
# or without pause: .\deploy-s3-api.bat nopause
```