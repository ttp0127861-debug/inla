# Root outputs contract (`terraform/outputs.tf`)

Consumers: Backend, Frontend, `scripts/sync-contract.ps1` (run outside this agent).

Source: `data.terraform_remote_state` for `iam`, `infra`, `api` (local state paths in `remote_state.tf`).

## IAM

| Output | Notes |
|--------|--------|
| `iam_user_name` | Deploy/publish user |
| `iam_policy_arn` | S3 + CloudFront |
| `cognito_policy_arn` | Pool management for admin user |
| `users_api_policy_arn` | Lambda + HTTP API |
| `access_key_id` | sensitive |
| `secret_access_key` | sensitive; never commit |

## Infra

| Output | Notes |
|--------|--------|
| `s3_bucket_name` | Frontend origin |
| `cloudfront_distribution_id` | Invalidation |
| `cloudfront_domain_name` | Public SPA URL |
| `cognito_user_pool_id` | Canonical pool id |
| `cognito_user_pool_client_id` | Frontend auth |
| `seed_user_temporary_password` | sensitive |

## API

| Output | Notes |
|--------|--------|
| `api_url` | HTTP API base, no stage prefix |
| `lambda_function_name` | users |
| `customer_lambda_function_name` | customer |
| `quotation_lambda_function_name` | quotation |
| `s3_lambda_function_name` | S3 presign (`POST /storage/presign`) |
| `quotation_attachments_bucket_name` | S3 uploads |
| `api_user_pool_id` | should match `cognito_user_pool_id` |

## Explicitly not at root

- `database_url` — `api/` variable only, sensitive.

## Change discipline

New consumer-facing value → sub-stack `outputs.tf` + root re-export in **one** change. Keep descriptions stable; tooling may key off names.