# API stack (`terraform/api/`)

## Purpose

Single **HTTP API** (API Gateway v2) with Cognito JWT authorizer, four Lambdas:

| Lambda | Zip source (relative to `api/`) | Route map |
|--------|----------------------------------|-----------|
| users | `../../backend/users/dist/users.zip` | `locals.users_routes` |
| customer | `../../backend/customer/dist/customer.zip` | `locals.customer_routes` |
| quotation | `../../backend/quotation/dist/quotation.zip` | `locals.quotation_routes` |
| s3 | `../../backend/s3/dist/s3.zip` | `locals.s3_routes` |

`db` service is **not** deployed by this stack.

## Configuration

- `data.aws_cognito_user_pool.main` from `var.user_pool_id` (must match infra pool).
- `var.database_url` sensitive — required for customer and quotation Lambdas; the **s3 Lambda also needs it** for parent scope checks (backend rule decision) — whether `s3.tf` already passes it **needs checking in the repo**. Not in root outputs.
- `var.cors_allowed_origins` — localhost Vite + CloudFront domain.
- `var.s3_allowed_key_prefixes` — passed to S3 Lambda as `ALLOWED_KEY_PREFIXES` (default `quotations/`).
- Provider: `inla-admin`, `ap-southeast-1`.

## IAM per Lambda

- **Users** role: Cognito admin actions scoped to the one pool (inline policy from `data.aws_iam_policy_document.cognito`).
- **Customer**: CloudWatch logs only.
- **Quotation**: CloudWatch logs only (no S3; attachment metadata in Postgres).
- **S3** (`s3.tf`): CloudWatch logs + inline `s3_storage` on `aws_iam_role.s3` — `PutObject`, `GetObject`, `DeleteObject` on `quotations/*` in the attachments bucket.

## Quotation attachments (`quotation_attachments.tf`)

- Bucket default name: `inla-s-${environment}-quotation-attachments`.
- CORS for browser direct PUT/GET to S3; objects under `quotations/*`.
- **No** IAM on the quotation Lambda role for this bucket (presign lives on the S3 Lambda).
- Quotation Lambda env: `DATABASE_URL`, `ATTACHMENTS_ENABLED=true` only.

## Storage presign (`s3.tf`)

- Route: `POST /storage/presign` (JWT authorizer, same HTTP API).
- S3 Lambda env: `ATTACHMENTS_BUCKET` (attachments bucket id), `ALLOWED_KEY_PREFIXES`; **`DATABASE_URL` required by the backend s3 rules** (needs checking in the repo).
- Backend s3 rules also expect presign GET and delete-object routes (paths from `backend/s3/openapi.yaml`) — not present here yet; **needs checking in the repo**; apply only via the plan gate.

## Deploy flow

All four zips must exist before `terraform apply` in `api/` (`backend/s3/dist/s3.zip` required). **The user packages them** (e.g. `backend/deploy-api.bat` → each module's `deploy-*-api.bat package`); this agent does not run backend scripts. If a zip is missing or looks stale, stop and ask the user to package; read `backend/` only with approval. Requires `DATABASE_URL` in environment or `TF_VAR_database_url`.

## Adding routes

1. Add `route_key = "METHOD /path"` to the correct `locals.*_routes` map in `main.tf` (or extend `s3_routes` for storage). Per-line quotation keys must match `event.routeKey` in `backend/quotation/src/index.js` exactly (e.g. `GET /quotations/{code}/line-items/{lineNumber}/qa`).
2. Follow existing `aws_apigatewayv2_route` + integration pattern for that Lambda.
3. No stage prefix in URLs — routes attach directly to `$default` stage pattern used in this project.

## Outputs (re-exported at root)

`api_url`, Lambda function names (users, customer, quotation, s3), `quotation_attachments_bucket_name`, `user_pool_id` (as `api_user_pool_id` at root).