---
name: terraform-plan-gate
description: Terraform gate — edit .tf directly (no plan approval), terraform plan approved before apply/destroy/import. Use for any infra change — sửa terraform, apply.
---

# Terraform plan gate

`apply` changes real AWS resources. Some edits force **destroy + recreate** (e.g. replacing a Cognito user pool loses all users; deleting a bucket loses files). Never edit and apply in one step.

## Step 1 — edit `.tf` (no approval needed)

1. **Understand** — read only the stack(s) involved and the hub skill [terraform](../terraform/SKILL.md) (`../terraform/references/`). No repo-wide scan.
2. **Clarify** — unclear scope, naming, or which stack → stop and ask with options (Recommended first).
3. **Edit** — change the `.tf` files directly; no plan approval. Then run `terraform fmt` and `terraform validate` in each affected stack.
4. **Report** — reply with the summary below. It is information for the user, not a request for approval to edit.

```markdown
## Change summary (Terraform)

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
terraform fmt -check; terraform validate (done) · terraform plan (per stack, before apply)

### Next
Apply needs approval of the `terraform plan` summary (step 2).
```

## Step 2 — plan output (before `apply` / `destroy` / `import` / state commands)

1. Run `terraform plan` in each affected stack (after edits, `init` if needed).
2. Summarize for the user:
   - `Plan: X to add, Y to change, Z to destroy` per stack.
   - **Every** resource marked destroy or `-/+` replace — name it and say what is lost.
   - Root output changes (consumers may need `sync-contract`, run by the user).
3. **Stop.** Apply only after the user approves **this** plan summary.
4. If code changes after approval, or the plan output differs from what was approved → re-plan and ask again.
5. After apply: report result and, if root outputs changed, remind the user that a contract sync may be needed (never run `sync-contract` yourself).

## Approval rules

- Editing `.tf` needs no approval; a request to edit does **not** approve apply.
- "apply luôn", "skip plan" do not bypass step 2 when the plan shows **destroy or replace** — restate those resources and ask once more.
- Read-only tasks (review, explain, `plan`, `output`, `validate`, `fmt -check`) skip the gate.
