# IAM stack (`terraform/iam/`)

## Purpose

Bootstrap user `inla-admin` with **no** `AdministratorAccess`. Separate policy documents for:

- S3 + CloudFront (frontend bucket prefix `inla-s-`)
- Cognito user pools in `ap-southeast-1`
- Lambda, HTTP API (API Gateway v2), PassRole for roles named `inla-s-*`, log groups `/aws/lambda/inla-s-*`

## Provider

`aws_profile = general-admin` (only stack that uses the org admin profile).

## Key patterns

- `data.aws_caller_identity.current` for account-scoped ARNs in policy documents.
- `locals` build wildcard ARNs: `bucket_arn`, `lambda_arn`, `users_role_arn`, etc.
- Access key outputs are **sensitive**; state must stay gitignored.
- Re-applying does **not** rotate the access key unless the key resource is replaced.

## When to touch this stack

- New AWS service needed by infra or api that `inla-admin` cannot yet create
- New S3 bucket naming pattern (must stay within IAM `CreateBucket` conditions)
- New Lambda or API Gateway resource types for the users/customer/quotation/s3 APIs

## Outputs (internal)

Typical: `iam_user_name`, policy ARNs (`iam_policy_arn`, `cognito_policy_arn`, `users_api_policy_arn`), `access_key_id`, `secret_access_key`.

Re-exported at root for tooling — secrets remain sensitive.