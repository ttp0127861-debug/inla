# INLA-S backend

This folder groups **users**, **customer**, **quotation**, **s3** and **db** Lambdas (each subfolder has its own `package.json`). Each module owns its **`openapi.yaml`**, the only API contract for that module (`users/`, `customer/`, `quotation/`, `s3/`). The frontend reads the owning module's spec directly.

There is no aggregated spec in the repo: `api-spec.yaml` was removed (2026-12-07) and will be rebuilt by hand later. `scripts/merge-api-spec.mjs` (`npm run api-spec:merge`) is legacy and not maintained.

## Contracts / infra sync

If the repo uses Terraform outputs in `contracts/`, from the **INLA-S** root run:

```powershell
.\scripts\sync-contract.ps1
```

(OpenAPI changes do not replace that step; run both when applicable.)

## Deploy API

`deploy-api.bat` in this folder packages the customer, quotation, and users Lambdas, then applies `terraform/api` once. It does not deploy `db`. Set `DATABASE_URL` before that apply.

Every `deploy-*.bat` (this one, each module's script, and `frontend/deploy-frontend.bat`) first runs `scripts/git-sync-main.bat`: switch to `main`, `git fetch origin main`, fast-forward to `origin/main`, then run the updated copy of the script. It stops the deploy when local `main` has commits not on `origin/main` or local changes block the fast-forward, and warns when tracked files have local changes (those are deployed as they are). Set `SKIP_GIT_SYNC=1` to deploy the working tree without updating it.
