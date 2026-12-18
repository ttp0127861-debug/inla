# INLA-S Quotation Lambda

Node.js ≥ 20 (CommonJS) Lambda for quotation MVP (workflow, tasks, role payloads, attachments, history). Database via [`inla-s-db`](../db).

## Environment

| Variable | Required | Description |
|----------|----------|-------------|
| `DATABASE_URL` | Yes | Neon Postgres (same as `backend/db` migrations). |
| `S3_LAMBDA_NAME` | No | Name of the `backend/s3` Lambda. Draft delete invokes it asynchronously to remove `quotations/{code}/` objects; unset = objects are left and a warning is logged. |
| `FILE_GENERATOR_LAMBDA_NAME` | For `POST …/print` | Name of the `file-generator` Lambda. Print form invokes it synchronously with template + quotation code + data; it writes `quotations/{code}/print/{hash}.pdf` itself and returns the key. `POST …/print` also needs `S3_LAMBDA_NAME` (synchronous invoke); either missing → 500. |

S3 presigned upload URLs are issued by **`backend/s3`** (API Gateway). This Lambda only stores attachment metadata (`POST …/attachments/confirm`, list, soft-delete).

## Internal invoke (no route): storage access check for `backend/s3`

`backend/s3` does not connect to the database. Before every presign PUT/GET/DELETE it invokes this Lambda synchronously (Lambda Invoke API, `InvocationType: "RequestResponse"`, not API Gateway). The event has **no** `routeKey`:

```json
{
  "source": "inla.s3",
  "action": "checkStorageAccess",
  "operation": "get",
  "quotationCode": "QUO-261201-963-01",
  "lineNumber": 3,
  "section": "sales",
  "fileName": "bao-gia.pdf",
  "requestContext": { "authorizer": { "jwt": { "claims": { "...": "..." } } } },
  "headers": { "authorization": "Bearer ..." }
}
```

- Returns `{ "allowed": true | false }` (`src/handlers/internal.js` → `src/services/storageAccess.js`). The caller is resolved from the forwarded claims/token exactly as for HTTP routes.
- `get`: the caller can read the quotation (`canReadQuotation`) **and** a `quotation_attachments` row exists for that code, line, section and file name (soft-deleted included).
- `put` / `delete`: the caller can read the quotation, is not ADMIN, and the status is not `approved` / `rejected` / `closed` / `cancelled`. Section `sales`: SALES owner while draft. Other sections: currently read access is enough; the "own task is open" rule comes with the QA/R&D processing feature.
- No attachment row is required for `put` (upload runs before or alongside the save) or `delete` (S3 delete runs after the DB row is gone).
- DB error or missing `DATABASE_URL` → thrown (s3 sees `FunctionError` and answers 500, never 404).
- Only the s3 Lambda role has `lambda:InvokeFunction` on this function (terraform `api/s3.tf`). API Gateway events always carry `routeKey`, so browsers cannot reach this branch.

**Object key (client + confirm):** `quotations/{quotationCode}/{lineNumber}/{section}/{fileName}` — server rejects mismatched `storageKey`. Quota: **5** files per `(quotation, lineNumber, section)`. List filters: optional `lineNumber`, `section` (no `cycleId`). Requires DB migration adding `quotation_attachments.line_number` and dropping `cycle_id` usage.

## Setup

```bash
cd backend/quotation
npm install
```

Run migrations from `backend/db` first (includes `025_line_sales_regions_and_execution`: line header + sales region tables + `quotation_line_items_flat_v` read view).

## Line items (PRICE-FORMAT)

- Detail includes nested `lineItems[]` (`QuotationLineItem` / `salesData.*`) for the current cycle (LIN-01…09); write APIs use flat `LineItemSalesInput`.
- Sales draft `PUT /quotations/{code}` accepts `lineItems` as a **full replace** when the field is present (ignored: `unitPrice`).
- Submit requires ≥ 1 valid line (LIN-02…06, LIN-08). Consolidation `PUT …/executor/consolidation` saves the header and every SKU in one call (`includesExecutorDetail`, no business rule on save); complete consolidation needs every SKU priced (> 0) or rejected with a reason, VAT 0–100, and ends consolidation at `approved` / `rejected` (migration **054**). The quotation then goes back to its SALES owner (task `sales_closing`, SLA 24 h approved / 2 h rejected); `POST …/close` records won (actual price > 0) / lost (reason) per priced SKU, or ends a rejected quotation, and moves it to `closed` (QUO-13, migrations **058**/**059**). EXC-04 (`productionLeadTime`) and single-row `unitPricePerPiece` are removed.

## Local invoke

```bash
set DATABASE_URL=postgresql://...
node -e "require('./src/index').handler({ routeKey:'GET /quotations', queryStringParameters:{}, requestContext:{ requestId:'local', authorizer:{ jwt:{ claims:{ 'cognito:groups':'EXECUTOR', email:'exec@example.com' } } } } }).then(r=>console.log(r.statusCode))"
```

## Packaging

`deploy-quotation-api.bat` in this folder packages this Lambda and applies `terraform/api`. All API modules: `backend/deploy-api.bat`.

```bash
npm ci --omit=dev
```

Zip `src/`, `node_modules/`, and `package.json`.

## Verification

See [`scripts/smoke-quotation-pr1.ps1`](scripts/smoke-quotation-pr1.ps1) for a PR1 checklist (manual steps against a deployed or local API).

## API spec

[`openapi.yaml`](./openapi.yaml)

After changing `openapi.yaml`, run from the Git repo root: `INLA-S/scripts/sync-contract.ps1` (Terraform outputs appended to `contracts/` for frontend).

## QA / R&D per line

- Lazy expand: `GET /quotations/{code}/line-items/{lineNumber}/qa` and `…/rnd` (tables `quotation_line_items_qa` / `quotation_line_items_rnd`, migration **037**).
- **QA write:** one call `PUT /quotations/{code}/qa` with `{ lineItems: [{ lineNumber, includesQaDetail, ...QA fields }] }` covering every line (exact line set, atomic, `includesQaDetail: false` keeps a line as stored, unchanged lines not updated, last write wins). Response `{ lineItems }` = saved QA of the lines sent with `true`. No per-line QA PUT.
- **R&D write:** `PUT /quotations/{code}/line-items/{lineNumber}/rnd` per line (to move to the same quotation-level shape later).
- Writes are allowed while the quotation is in `qa_rnd_review`, whatever the status of the shared task `qa_rnd_review`.
- One shared QA + R&D task `qa_rnd_review`, created `in_progress` at submit. Only R&D starts / completes it; completing it moves the quotation to `executor_consolidation` (migration **051**) and opens the executor task `in_progress` (migration **054**).
- Bulk `PUT /quotations/{code}/rnd` remains but is **deprecated** (full `rndLineData` array).
- `GET /quotations/{code}` no longer embeds `qaData` / `rndData` — use per-line GET.

## routeKey map (Terraform / HTTP API v2)

| Method | Path | `routeKey` |
|--------|------|------------|
| GET | /tasks | `GET /tasks` |
| GET | /quotations | `GET /quotations` |
| GET | /quotations/{code} | `GET /quotations/{code}` |
| GET | /quotations/{code}/line-items/{lineNumber}/sales | `GET /quotations/{code}/line-items/{lineNumber}/sales` |
| GET | /quotations/{code}/line-items/{lineNumber}/qa | `GET /quotations/{code}/line-items/{lineNumber}/qa` |
| GET | /quotations/{code}/line-items/{lineNumber}/rnd | `GET /quotations/{code}/line-items/{lineNumber}/rnd` |
| GET | /quotations/{code}/line-items/{lineNumber}/executor | `GET /quotations/{code}/line-items/{lineNumber}/executor` |
| PUT | /quotations/{code}/line-items/{lineNumber}/rnd | `PUT /quotations/{code}/line-items/{lineNumber}/rnd` |
| POST | /quotations | `POST /quotations` |
| PUT | /quotations/{code} | `PUT /quotations/{code}` |
| POST | /quotations/{code}/cancel | `POST /quotations/{code}/cancel` |
| POST | /quotations/{code}/submit | `POST /quotations/{code}/submit` |
| POST | /quotations/{code}/resubmit/prepare | `POST /quotations/{code}/resubmit/prepare` |
| POST | /quotations/{code}/resubmit/submit | `POST /quotations/{code}/resubmit/submit` |
| POST | /quotations/{code}/clone | `POST /quotations/{code}/clone` |
| GET | /quotations/{code}/clone-options | `GET /quotations/{code}/clone-options` |
| POST | /quotations/{code}/close | `POST /quotations/{code}/close` |
| POST | /quotations/{code}/tasks/{taskType}/start | `POST /quotations/{code}/tasks/{taskType}/start` |
| POST | /quotations/{code}/tasks/{taskType}/complete | `POST /quotations/{code}/tasks/{taskType}/complete` |
| PUT | /quotations/{code}/qa | `PUT /quotations/{code}/qa` |
| PUT | /quotations/{code}/rnd | `PUT /quotations/{code}/rnd` |
| PUT | /quotations/{code}/executor/consolidation | `PUT /quotations/{code}/executor/consolidation` |
| POST | /quotations/{code}/director/decision | `POST /quotations/{code}/director/decision` |
| POST | /quotations/{code}/attachments/confirm | `POST /quotations/{code}/attachments/confirm` |
| DELETE | /quotations/{code}/attachments/{attachmentId} | `DELETE /quotations/{code}/attachments/{attachmentId}` |
| GET | /quotations/{code}/history | `GET /quotations/{code}/history` |
| GET | /quotations/{code}/revisions | `GET /quotations/{code}/revisions` |
| GET | /quotations/{code}/revisions/{revisionCode} | `GET /quotations/{code}/revisions/{revisionCode}` |
| GET | /quotations/{code}/similar-by-product | `GET /quotations/{code}/similar-by-product` |
| GET | /quotations/{code}/similar-by-customer | `GET /quotations/{code}/similar-by-customer` |
| GET | /customers/{customerCode}/quotations | `GET /customers/{customerCode}/quotations` |

## Clone (user decision 2026-12-17)

`POST /quotations/{code}/clone` decides by the **status of the source** (read scope first: not readable → 404); contract in `openapi.yaml`.

| Source | Who | Result |
|--------|-----|--------|
| `draft` | SALES owner only (another SALES / ADMIN cannot read a draft → 404). `copyThroughStep` in the body → **403** | New `draft` (cycle 1 `new`, task `sales_draft`, no SLA, no history), **Sales data only**: header, `quotation_sales_data`, every line's `quotation_line_items` + `quotation_line_items_sales`. Each line still gets empty execution / QA / R&D rows and 7 empty print plates (saves are UPDATEs); EXECUTOR `line_remark` is not copied. Handler path: `services/quotations.js` `cloneDraftForSales`. |
| not `draft` | ADMIN only (other roles incl. the SALES owner → **403**). `copyThroughStep` required (missing / unknown → **400**; step the source has not completed → **409**) | Done by `services/cloneThroughStep.js` (`cloneThroughStep(event, sourceRow, {step})`, `reachableSteps(sourceRow)`, required lazily). Owner = Sales owner of the source; `createdBy` / event actor = ADMIN. |

- Always one `quotation_source_snapshot`, `cloned_from_snapshot_id` on the new row and exactly one `clone` event (from `NULL`). `businessOutcome` stays `not_updated`. The source is never modified.
- Living customer + contact must still exist and the Sales owner must still have an active relation with the customer, otherwise **409** (`resolveLivingIdsForClone`).
- **Attachments (2026-12-18):** files of a step go with that step (`services/cloneAttachments.js`): SALES clone and ADMIN `sales_draft` / `sales_submitted` → `sales` files; `qa_rnd` adds `rnd`; `executor` adds `executor_consolidation`. Only living files. Order: list the source files → ask the s3 Lambda (`copyQuotationObjects`, Lambda Invoke, sync, needs `S3_LAMBDA_NAME`) to copy the objects to the new code → write `quotation_attachments` rows in the same transaction as the rest of the copy (after the line items; `uploaded_by` = the user who clones). A copy failure → **500**, nothing is created; a database failure after the copy leaves unused objects under `quotations/{new code}/` (logged only). `copyAttachmentIds` was removed from the contract; a client that still sends it is ignored.
- `quotation_source_snapshot.source_quotation_id` is left NULL (uuid column, quotations are keyed by code).
- `GET /quotations/{code}/clone-options`: ADMIN only (read scope first → 404; then non-ADMIN → 403; a `draft` → 404), body `{ steps: reachableSteps(sourceRow) }`.
- `quotation.clonedFromCode` (code of the source, from `quotation_source_snapshot.source_code`) is on `GET /quotations/{code}` and every response built from `SELECT_QUOTATION`; the UI shows the code, never the UUID.
- Tests: `test/clone-attachments.test.js`, `test/clone-validation.test.js`, `test/clone-quotation.test.js` (`cloneThroughStep` is stubbed there), `test/clone-from-code.test.js`, clone part of `test/line-sql-schema.test.js`.

## Terraform handoff (PR2 + task inbox)

Module `openapi.yaml` is the only API contract (no aggregated backend spec). Terraform: quotation attachment routes are list/confirm/delete only; S3 presign lives on **`backend/s3`**.
