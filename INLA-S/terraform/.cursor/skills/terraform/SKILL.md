---
name: terraform-inla-s
description: Terraform stacks (iam, infra, api), root outputs, AWS conventions, HCL patterns. Use when working in terraform/.
---

# INLA-S Terraform

## Quick orientation

| Stack | Profile | Creates | State |
|-------|---------|---------|-------|
| `iam/` | `general-admin` | `inla-admin` user, scoped policies, access key | `iam/terraform.tfstate` |
| `infra/` | `inla-admin` | S3 frontend, CloudFront OAC, Cognito pool + seed users | `infra/terraform.tfstate` |
| `api/` | `inla-admin` | HTTP API, 4 Lambdas (users, customer, quotation, s3), JWT authorizer, quotation attachments bucket | `api/terraform.tfstate` |
| Root | (no AWS resources) | Re-exports all consumer outputs via `terraform_remote_state` | local aggregate |

**Apply order:** `iam` → configure `inla-admin` CLI profile → `infra` → **user** packages Lambda zips, then `api` → root `terraform apply` (outputs only).

**Gate:** every edit and every `apply` goes through [terraform-plan-gate](../terraform-plan-gate/SKILL.md) — plan approved before editing, `terraform plan` output approved before each apply.

**Tech:** Terraform `>= 1.17.0, < 2.0.0`, AWS provider ~> 5.0, `random` provider in infra for seed password.

## Before you change HCL

1. Identify which stack owns the resource (`iam`, `infra`, or `api`).
2. If Backend or Frontend needs a new value, add sub-stack output **and** root `outputs.tf` in the same change.
3. Do not export `database_url` at root; it stays a sensitive `api/` variable.
4. Bucket names for this project use prefix `inla-s-` (IAM policy is scoped to that prefix).
5. Lambda zip paths in `api/main.tf` point to `../../backend/*/dist/*.zip` — do not edit or run anything in backend; the **user** packages zips before api apply (ask if missing).

## Root aggregation pattern

`remote_state.tf` reads local state:

```hcl
data "terraform_remote_state" "infra" {
  backend = "local"
  config  = { path = "${path.module}/infra/terraform.tfstate" }
}
```

Root `outputs.tf` only forwards `data.terraform_remote_state.*.outputs.*`.

## Sub-stack skills

Read when working in that folder:

- [references/iam-stack.md](references/iam-stack.md) — least-privilege `inla-admin` policies
- [references/infra-stack.md](references/infra-stack.md) — S3, CloudFront SPA, Cognito
- [references/api-stack.md](references/api-stack.md) — HTTP API routes, Lambdas, attachments
- [references/outputs-contract.md](references/outputs-contract.md) — full root output list and consumers

## Common tasks

### Add a new root-facing output

1. `output` in the owning stack's `outputs.tf`.
2. Matching `output` in root `outputs.tf` from `data.terraform_remote_state.<stack>.outputs.<name>`.
3. User may run contract sync outside this agent; do not run `sync-contract.ps1` here.

### Extend `inla-admin` permissions

Changes belong in `iam/main.tf` policy documents. Re-apply `iam/` with `general-admin` before dependent stacks.

### New API route

Add entry to `locals.*_routes` in `api/main.tf`, ensure integration targets the correct Lambda module pattern already used for that service.

## Validation checklist

- [ ] Correct stack and profile documented in commit/plan notes if relevant
- [ ] No hardcoded pool IDs or ARNs where variables/data sources exist
- [ ] Sensitive values marked `sensitive = true`
- [ ] Root `outputs.tf` updated for any new consumer-facing value
- [ ] IAM statements remain least-privilege (resource ARNs scoped to `inla-s-*` / account patterns in `iam/`)