# INLA-S backend

This folder groups **users**, **customer**, **quotation**, **configuration**, **s3** and **db** Lambdas (each subfolder has its own `package.json`). Each module owns its **`openapi.yaml`**, the only API contract for that module (`users/`, `customer/`, `quotation/`, `configuration/`, `s3/`). `configuration/` holds system configuration managed by ADMIN (SLA configuration, `/sla-configurations`). The frontend reads the owning module's spec directly.

## Contracts / infra sync

If the repo uses Terraform outputs in `contracts/`, from the **INLA-S** root run:

```powershell
.\scripts\sync-contract.ps1
```

(OpenAPI changes do not replace that step; run both when applicable.)

## Deploy API

`deploy-api.bat` in this folder packages the customer, quotation, users, configuration, and s3 Lambdas, then applies `terraform/api` once. It does not deploy `db`. Set `DATABASE_URL` before that apply.

Every `deploy-*.bat` (this one, each module's script, and `frontend/deploy-frontend.bat`) first runs `scripts/git-sync-main.bat`: switch to `main`, `git fetch origin main`, fast-forward to `origin/main`, then run the updated copy of the script. It stops the deploy when local `main` has commits not on `origin/main` or local changes block the fast-forward, and warns when tracked files have local changes (those are deployed as they are). Set `SKIP_GIT_SYNC=1` to deploy the working tree without updating it.
