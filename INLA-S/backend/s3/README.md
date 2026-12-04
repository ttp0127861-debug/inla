# INLA-S S3 presign Lambda

Shared presigned URL service for S3 (`PUT` / `GET` / `DELETE`). Deployed as its own Lambda with bucket and key prefix allowlists.

Clients supply the full **`objectKey`**; this Lambda does **not** generate keys, enforce upload quotas, or resolve PUT conflicts (same key → client/S3 overwrite rules).

## Environment

| Variable | Required | Notes |
|----------|----------|--------|
| `ALLOWED_BUCKETS` | Yes* | Comma-separated bucket names clients may presign. |
| `ATTACHMENTS_BUCKET` | Yes* | Used when `ALLOWED_BUCKETS` is unset (single-bucket mode). |
| `ALLOWED_KEY_PREFIXES` | Yes | Comma-separated key prefixes, e.g. `quotations/`. |
| `PRESIGN_EXPIRES_SECONDS` | No | Default `900` (15 minutes). Clamped to 60–3600 when set. |

\* At least one bucket source must be configured or presign returns **500**.

Do **not** set `AWS_REGION` on Lambda unless product docs require it; the runtime provides region for the SDK.

## Route (`event.routeKey`)

| Method | Path | routeKey |
|--------|------|----------|
| POST | `/storage/presign` | `POST /storage/presign` |

## Internal invoke (no route): delete a quotation's objects

When a SALES owner deletes a draft, the quotation Lambda (after its DB transaction commits) calls this Lambda directly with the Lambda Invoke API, `InvocationType: "Event"`. It does not go through API Gateway. The event has **no** `routeKey`:

```json
{ "source": "inla.quotation", "action": "deleteQuotationObjects", "quotationCode": "QUO-261201-963-01" }
```

- Deletes every object under `quotations/{quotationCode}/` in the attachments bucket (`ListObjectsV2` + `DeleteObjects`), including soft-deleted and never-confirmed uploads.
- `quotationCode` must match `QUO-YYMMDD-XXX-NN`, and `quotations/` must be in `ALLOWED_KEY_PREFIXES`; otherwise the event is logged and dropped (`{ ok: false }`, no retry).
- An S3 error is thrown so Lambda retries the async event (default 2 retries).
- Only the quotation Lambda role has `lambda:InvokeFunction` on this function (terraform `api/`). API Gateway events always carry `routeKey`, so browsers cannot reach this branch.
- IAM: `s3:ListBucket` (prefix `quotations/*`) and `s3:DeleteObject` on `quotations/*`.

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
| 400 | Invalid `action`, bucket, key, or missing put fields |
| 401 | No JWT claims |
| 404 | Unknown route |
| 500 | Missing bucket/prefix env or unexpected error |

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
```

## Build & deploy

`deploy-s3-api.bat` in this folder packages this Lambda and can apply `terraform/api` for the s3 function only. All API modules: `backend/deploy-api.bat` (ensure it also packages s3 before apply).

```powershell
cd backend\s3
npm ci
npm test
.\deploy-s3-api.bat package
```

Output: `dist/s3.zip` (includes `src`, `node_modules`, `package.json`).

Full deploy (package + targeted Terraform). Requires `DATABASE_URL` in the shell for `terraform/api` (customer/quotation Lambdas; **not** s3 runtime env). Other module zips must exist on disk (`customer`, `quotation`, `users` — run each `deploy-*-api.bat package` if needed).

```powershell
.\deploy-s3-api.bat
# or without pause: .\deploy-s3-api.bat nopause
```