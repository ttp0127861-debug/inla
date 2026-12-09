# Users, customer, quotation, configuration, and storage API stack

Creates the users, customer, quotation, configuration, and S3 presign, and file-generator Lambdas, one HTTP API, a Cognito JWT authorizer, and IAM roles (Cognito management for users; CloudWatch logs only for DB-backed Lambdas; S3 object access for the storage Lambda).

The pool is `ap-southeast-1_2d8iwcBko` and the app client is `34g1h5s3oji7qjnj6695s21759`. The provider uses the `inla-admin` profile and region `ap-southeast-1`.

## Deploy

From `backend/`, double-click or run:

```bat
deploy-api.bat
```

The script packages `backend/customer`, `backend/quotation`, `backend/users`, `backend/configuration`, and `backend/s3` (not `db`), then runs `terraform init` and `terraform apply -auto-approve` once.

Each module also has its own script: `backend/customer/deploy-customer-api.bat`, `backend/quotation/deploy-quotation-api.bat`, `backend/users/deploy-user-api.bat`, `backend/configuration/deploy-configuration-api.bat`, `backend/s3/deploy-s3-api.bat`. These apply only their Lambda (`-target`); new routes need the full apply. Set **`DATABASE_URL`** in the environment before `terraform plan` or `apply` (customer, quotation, and configuration Lambdas). Optional override: `-var="database_url=..."` or `TF_VAR_database_url`.

`s3.zip` must exist at `backend/s3/dist/s3.zip` before plan/apply (run `backend/s3/deploy-s3-api.bat package` or the full deploy script).

`inla-admin` must be allowed to create Lambda functions, HTTP APIs, IAM roles, and log groups. Do not attach `AdministratorAccess`.

The Lambda role can call only these Cognito actions, and only on this user pool: list users and groups, get, create, update, enable, disable, reset password, add and remove a group, and delete a user. Delete is for rolling back a failed create. The API has no delete route.

CORS allows `http://localhost:5173` and `https://d2i3ye055vm13o.cloudfront.net`. Methods are GET, POST, PUT, PATCH, DELETE, and OPTIONS. Request headers are `authorization` and `content-type`.

Users routes: `GET/POST /users`, `GET/PUT /users/{username}`, enable/disable/reset-password, `GET /roles`.

Customer routes (15): `/customers`, `/customers/{code}`, contacts, sales, and history under `/customers/{code}/…`.

Configuration routes (`configuration.tf`, ADMIN only): `GET /sla-configurations`, `POST /sla-configurations`, `GET /sla-configurations/history`. They were first declared on the quotation Lambda; `moved` blocks retarget them in place. `configuration.zip` must exist at `backend/configuration/dist/configuration.zip` before plan/apply.

Quotation routes: task inbox (`GET /tasks`), PR1 workflow/history/similar, plus attachment APIs (metadata only on quotation Lambda):

- `GET /quotations/{code}/attachments`
- `POST /quotations/{code}/attachments/confirm`
- `DELETE /quotations/{code}/attachments/{attachmentId}`

Storage route (S3 presign Lambda, JWT-protected):

- `POST /storage/presign` — presigned PUT/GET/DELETE for objects under `quotations/*` in the attachments bucket

See `backend/quotation/README.md` and `backend/s3/README.md` for route and env details.

**Quotation Lambda env:** `DATABASE_URL`, `S3_LAMBDA_NAME`, `FILE_GENERATOR_LAMBDA_NAME` (no `ATTACHMENTS_BUCKET`; presign moved to the S3 Lambda). Its role may `lambda:InvokeFunction` only the s3 and file-generator Lambdas (sync and async).

**File-generator Lambda** (`file_generator.tf`): builds print files (pdfmake) from JSON templates. No API route; only the quotation Lambda invokes it **synchronously** (timeout 20s, shorter than quotation's 30s). It has **no S3 permissions**: its role has logs and `lambda:InvokeFunction` on the s3 Lambda only, and every S3 operation (read `templates/*`, check and write `quotations/*/print/*`) goes through the s3 Lambda (`S3_LAMBDA_NAME`); no DB. The s3 role (`s3.tf`) holds the S3 permissions: `GetObject` on `templates/*`; `PutObject`, `PutObjectTagging`, `GetObject`, `DeleteObject` on `quotations/*`; `ListBucket` on the bucket (no prefix condition, so a missing key is 404, not 403). Variable: `file_generator_memory_size` (default `512`). No reserved concurrency (same as the other Lambdas). `file-generator.zip` must exist at `backend/file-generator/dist/file-generator.zip` before plan/apply (the file-generator package script). Upload `templates/*.json` and `templates/assets/logo-laprint.png` to the attachments bucket manually. The bucket lifecycle rule `expire-print-files` (`quotation_attachments.tf`) deletes only objects tagged `kind=app-generated` (generated PDFs, tagged by the s3 Lambda) after 7 days, so `templates/` is never expired.

**S3 Lambda env:** `ATTACHMENTS_BUCKET` (quotation attachments bucket id), `ALLOWED_KEY_PREFIXES` (Terraform variable `s3_allowed_key_prefixes`, default `quotations/`). Optional `PRESIGN_EXPIRES_SECONDS` in application config.

**Upload flow:** Browser calls `POST /storage/presign` → uploads **directly to S3** with the presigned URL. The private bucket uses CORS (`PUT`, `HEAD`, `GET`, `DELETE`) for the same origins as the HTTP API (`cors_allowed_origins`). Output `quotation_attachments_bucket_name` is the bucket id.

Routes hang off `api_url` with no stage name. Send a Cognito access token:

```powershell
curl -H "Authorization: Bearer ACCESS_TOKEN" "$api/users"
```

A caller who is not in `ADMIN` receives `403`. Disabling the caller's own username also returns `403`.

State is gitignored. Do not commit it.