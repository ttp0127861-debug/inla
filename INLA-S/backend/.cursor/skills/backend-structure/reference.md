# Backend structure reference

## Typical Lambda layout (customer / quotation)

```
src/index.js          # routeKey table, env guards
src/handlers/         # HTTP adapters
src/services/         # SQL and business logic
src/middleware/auth.js
src/lib/http.js       # json, fail, mapError
src/lib/request.js
openapi.yaml
```

Users module: no `services/` SQL; Cognito in `src/services/cognito.js`.

## OpenAPI

One spec per module: `users/`, `customer/`, `quotation/`, `s3/` each own `openapi.yaml`. No aggregated spec (legacy `api-spec.yaml` / `merge-api-spec.mjs` are not maintained).

## Commands (run in specialist or user shell — not orchestrator edits)

```powershell
# DB migrations (from backend/db/, DATABASE_URL set)
npm run migrate

# Quotation tests (from backend/quotation/)
npm test
```

## Workspace map for Cursor

| Open folder | Agent role |
|-------------|------------|
| `INLA-S/backend` | Orchestrator (this) — review only |
| `INLA-S/backend/db` | DB specialist — writes under `db/` |
| `INLA-S/backend/users` | Users specialist |
| `INLA-S/backend/customer` | Customer specialist |
| `INLA-S/backend/quotation` | Quotation specialist |
| `INLA-S/backend/s3` | S3 specialist |