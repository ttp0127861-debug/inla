# Infra stack (`terraform/infra/`)

## Purpose

- Private **S3** bucket for frontend static assets (not a public website endpoint).
- **CloudFront** with Origin Access Control (OAC); SPA fallback rewrites 403/404 to `index.html`.
- **Cognito** user pool, app client (`USER_PASSWORD_AUTH`, `USER_SRP_AUTH`), groups (ADMIN, DIRECTOR, EXECUTOR, SALES, QA, R&D, ACCOUNTING), `custom:level`, seed users.

## Provider

`inla-admin`, region `ap-southeast-1`.

## Cognito (`cognito.tf`)

- `random_password.seed_users` — password only in state, not in source.
- Seed users: `lifecycle { ignore_changes = all }` after first apply.
- Admin-only user creation; sign-up closed; MFA off.
- Temporary password validity 7 days.

## S3 / CloudFront (`main.tf`)

- `force_destroy = false` on frontend bucket — empty bucket before destroy.
- Managed cache policy `CachingOptimized`.
- `price_class = PriceClass_200`.

## Variables worth knowing

- `bucket_name` must start with `inla-s-` for IAM alignment.
- `project_name`, `environment` drive `local.name_prefix`.

## Outputs (re-exported at root)

`s3_bucket_name`, `cloudfront_distribution_id`, `cloudfront_domain_name`, `cognito_user_pool_id`, `cognito_user_pool_client_id`, `seed_user_temporary_password` (sensitive).

## Frontend publish (operational, not Terraform)

After apply: build frontend elsewhere, `aws s3 sync` to bucket, CloudFront invalidation `/*` with `inla-admin`.