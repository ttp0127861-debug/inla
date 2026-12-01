---
name: terraform-plan-gate
description: Two-layer gate — plan approved before editing .tf, terraform plan approved before apply/destroy/import. Use for any infra change — sửa terraform, apply.
---

# Terraform plan gate

`apply` changes real AWS resources. Some edits force **destroy + recreate** (e.g. replacing a Cognito user pool loses all users; deleting a bucket loses files). Never edit and apply in one step.

## Layer 1 — implementation plan (before editing `.tf`)

1. **Understand** — read only the stack(s) involved and the hub skill [terraform](../terraform/SKILL.md) (`../terraform/references/`). No repo-wide scan.
2. **Clarify** — unclear scope, naming, or which stack → stop and ask with options (Recommended first).
3. **Plan** — reply with the template below. **No** write/delete/mutating commands in this turn.
4. **Approve** — wait for explicit approval (approve, OK, làm đi, triển khai…). Then edit.

```markdown
## Implementation plan (Terraform)

### Goal
[One sentence]

### Stack(s)
`iam/` | `infra/` | `api/` | root — apply order if several: iam → infra → api → root

### Resources
| Resource (type.name) | Action (add / change / remove) | Replace risk? |
|---|---|---|

### Root outputs.tf
- New / changed / removed outputs (consumers: backend, frontend, sync-contract)

### Risks
- Data loss / downtime / IAM widening / cost

### Verify
terraform fmt -check; terraform validate; terraform plan (per stack)

### Approval
Reply **approve** to edit files. Apply needs a second approval after `terraform plan`.
```

## Layer 2 — plan output (before `apply` / `destroy` / `import` / state commands)

1. Run `terraform plan` in each affected stack (after edits, `init` if needed).
2. Summarize for the user:
   - `Plan: X to add, Y to change, Z to destroy` per stack.
   - **Every** resource marked destroy or `-/+` replace — name it and say what is lost.
   - Root output changes (consumers may need `sync-contract`, run by the user).
3. **Stop.** Apply only after the user approves **this** plan summary.
4. If code changes after approval, or the plan output differs from what was approved → re-plan and ask again.
5. After apply: report result and, if root outputs changed, remind the user that a contract sync may be needed (never run `sync-contract` yourself).

## Approval rules

- Layer 1 approval does **not** approve apply.
- "apply luôn", "skip plan" do not bypass layer 2 when the plan shows **destroy or replace** — restate those resources and ask once more.
- Read-only tasks (review, explain, `plan`, `output`, `validate`, `fmt -check`) skip both layers.
