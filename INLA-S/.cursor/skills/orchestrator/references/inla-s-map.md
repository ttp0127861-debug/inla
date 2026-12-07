# INLA-S map (orchestrator reference)

## Top-level layout

```text
INLA-S/
  document/          # Business specs (MVP quotation management)
    ui/              # Per-screen UI/UX specs (Screen ID → *.md); frontend agent: frontend-screen-ui-spec
  terraform/         # IaC — root outputs.tf is public contract
  backend/           # APIs — each sub-module owns openapi.yaml (no aggregate spec)
    db/              # Postgres migrations, shared DB
    users/
    customer/
    quotation/
    s3/              # Object storage (presign upload/download)
  frontend/          # UI
  contracts/         # Backend sync from terraform (change-request-backend.ts)
  scripts/           # sync-contract.ps1, snippets
  dev-setup/         # setup.ps1 (one-time)
  .cursor/rules/     # orchestrator.mdc (root only)
```

## Submodule agent rules

| Path | Rule file |
|------|-----------|
| `terraform/` | `terraform/.cursor/rules/terraform.mdc` |
| `backend/` | `backend/.cursor/rules/backend.mdc` |
| `backend/db/` | `backend/db/.cursor/rules/db.mdc` |
| `backend/users/` | `backend/users/.cursor/rules/users.mdc` |
| `backend/customer/` | `backend/customer/.cursor/rules/customer.mdc` |
| `backend/quotation/` | `backend/quotation/.cursor/rules/quotation.mdc` |
| `backend/s3/` | `backend/s3/.cursor/rules/s3.mdc` |
| `frontend/` | `frontend/.cursor/rules/*.mdc` (`00-frontend-scope`, `01-implement-plan-gate`, `frontend-specialist`, `bm02-editor-regression-gate`, `ux-review`) |

Open the **matching folder** as workspace (or chat with those rules) before implementation.

## Key workflows

1. **Terraform changes** → root `outputs.tf` → (optional) user runs `scripts/sync-contract.ps1` → backend integrates SYNC blocks.  
2. **API changes** → owning sub-module `openapi.yaml` (only contract) → frontend reads that module spec when fields/validation/calls change.  
3. **Spec changes** → `document/` — shared, **edited manually by the user**, except `document/ui/`, which the **frontend** agent may write; other agents only read (draft text in chat if asked).  
4. **Contract SYNC** → `contracts/` — shared, **edited manually by the user** (incl. removing consumed SYNC blocks; `sync-contract.ps1` is run by the user); agents only read and report which blocks they consumed.

## Out of scope for orchestrator

- Parent **INLA** repository (not visible).  
- Implementing or patching code in any path above.