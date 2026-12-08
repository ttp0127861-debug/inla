---
name: quotation-workflow-auth
description: Workflow statuses, tasks/SLA, role gates, SALES ownership. Use when changing submit, tasks, role payloads or authorization.
---

# Quotation workflow and auth

## Roles (`src/middleware/auth.js`)

`GROUP_ORDER`: ADMIN, DIRECTOR, EXECUTOR, SALES, QA, R&D, ACCOUNTING.

`TASK_ROLE` maps task types to roles, e.g. `qa_rnd_review` → R&D (shared QA + R&D task; QA saves data without a task), `executor_consolidation` → EXECUTOR.

Task start/complete and role-specific PUT routes must enforce the matching role (not ADMIN for mutations).

## Workflow core (`src/services/workflow.js`, `submit.js`, `tasks.js`)

- Submit moves the quotation to `qa_rnd_review` with one shared **QA + R&D** task `qa_rnd_review` (`in_progress` from submit).
- **`executor_consolidation`** opens when R&D completes the shared task `qa_rnd_review` (TR-09).
- On task complete, `WORKFLOW_BY_TASK_COMPLETE` advances status (consolidation → `director_review`) and opens the task of the stage it enters, with its SLA. Accounting left the workflow (migration 046).
- Each transition: update `quotations.workflow_status` + insert `quotation_workflow_events` inside the same `runWithRequestContext` transaction.

## SALES ownership

- `sales_owner_username` on the quotation row; non-owner SALES gets **404** on restricted reads/writes (not 403).
- Draft CRUD, submit, clone, resubmit, close (`POST …/close`, QUO-13): owner only unless OpenAPI says otherwise.

## Role payloads (handlers → `src/services/payloads.js`)

| Route segment | Stage / role |
|---------------|----------------|
| `PUT …/qa` | QA, every line in one call (`lineItems` + `includesQaDetail`) |
| `PUT …/rnd` | R&D line payloads |
| `PUT …/executor/consolidation` | EXECUTOR, every line in one call (`lineItems` + `includesExecutorDetail`): unit price / remark / reject + reason per SKU; VAT, payment terms, delivery terms, note. No business rule on save; complete → `approved` / `rejected` + task `sales_closing` (24h / 2h) |
| `POST …/close` | SALES owner, `approved` / `rejected` with task `sales_closing` open: won/lost per SKU (approved) or end (rejected) → `closed` |
| `POST …/director/decision` | Director |

QA `lineItems` must hold exactly the quotation's lines, each once (OpenAPI `QaSaveRequest`); bulk R&D `rndLineData` must match current `lineItems` length (OpenAPI `RndDataPut`).

## SLA

Task due dates from `src/services/sla.js` at submit; snapshot on task rows — follow existing insert patterns in `submit.js`.

## When changing workflow rules

1. Update service logic and any SQL enums consistently.
2. Update `openapi.yaml` status/task descriptions.
3. Do not change DB migrations from this module — tell the user if a new migration is needed under `backend/db`.