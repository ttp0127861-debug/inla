# HCL conventions (INLA-S terraform)

## Naming

- `local.name_prefix = "${var.project_name}-${var.environment}"` in infra and api.
- AWS resource names and tags use `name_prefix` or `var.project_name` patterns (`inla-s-*`).

## Policies

- Prefer `data.aws_iam_policy_document` + `jsonencode` or `aws_iam_role_policy` inline for Lambda-scoped permissions.
- Avoid `AdministratorAccess` and `iam:*` on `inla-admin`.

## Providers (`providers.tf` per stack)

- Pin region `ap-southeast-1`.
- `iam/`: `general-admin`; `infra/` and `api/`: `inla-admin`.

## State

- Each stack has its own `terraform.tfstate` (gitignored). Do not merge stacks without explicit request.
- Root never creates AWS resources; only refreshes aggregated outputs.

## Sensitive data

- Mark outputs `sensitive = true` for keys, passwords, connection strings.
- Never commit state files or paste secrets into `.tf` sources.

## References over literals

- Use `aws_*` resource attributes, `data` sources, and variables — not hardcoded account IDs or ARNs in new code.
- Exception: existing env-specific README examples may mention fixed ids; prefer variables when extending.

## Terraform version

- No features above Terraform 1.17.
- `required_providers` aws `~> 5.0`; infra may use `hashicorp/random`.

## DRY within a stack

- Route tables live in `locals.*_routes` maps in `api/main.tf`.
- Shared assume-role documents use `data.aws_iam_policy_document.assume` pattern.