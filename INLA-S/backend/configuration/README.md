# INLA-S Configuration Lambda

Node.js ≥ 20 (CommonJS) Lambda for system configuration managed by ADMIN. Currently: SLA configuration (ADM-06..08, table `sla_configurations`, migration `057`). Data access goes through the shared [`inla-s-db`](../db) package (`query` for reads, `runWithRequestContext` for writes).

## Routes

| Route | Handler |
|-------|---------|
| `GET /sla-configurations` | Effective version and scheduled versions per task type, fixed warning threshold 50 % |
| `POST /sla-configurations` | Save a new version (INSERT-only), effective now or from a future time |
| `GET /sla-configurations/history` | Version history (max 200), optional `taskType` filter |

The quotation module reads the effective version when it creates a task (DB function `sla_task_hours`, see `backend/quotation/src/services/sla.js`). The task types (`qa_rnd_review`, `executor_consolidation`) and the 50 % threshold are defined in both modules; change them together with a migration.

## Environment

| Variable | Required | Description |
|----------|----------|-------------|
| `DATABASE_URL` | Yes | Neon Postgres connection string (same as `backend/db` migrations). |

The caller email (stored as `created_by` and in audit) comes from the JWT; when the access token has no email, the Lambda calls Cognito `GetUser` with the caller's own access token (no IAM permission needed).

## Local setup

```bash
cd backend/configuration
npm install
npm test
```

Apply schema first from `backend/db` (`npm run migrate` with `DATABASE_URL` set).

## Local smoke test

```bash
set DATABASE_URL=postgresql://...
node -e "require('./src/index').handler({ routeKey:'GET /sla-configurations', headers:{}, requestContext:{ requestId:'local', authorizer:{ jwt:{ claims:{ 'cognito:groups':'ADMIN', email:'admin@example.com' } } } } }).then(r=>console.log(r.statusCode, r.body))"
```

## Authorization

- **ADMIN** only (ADM-001). Missing token → 401; any other role → 403.

## Deploy packaging

`deploy-configuration-api.bat` in this folder packages this Lambda and updates its code (`-target=aws_lambda_function.configuration`). The first deploy (Lambda, routes, integration) needs a full apply: `backend/deploy-api.bat`. Install production dependencies only:

```bash
npm ci --omit=dev
```

Then zip `src/`, `node_modules/`, and `package.json`.

## API spec

See [`openapi.yaml`](./openapi.yaml), the only API contract of this module.
