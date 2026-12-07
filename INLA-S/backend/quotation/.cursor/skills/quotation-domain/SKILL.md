---
name: quotation-domain
description: Quotation domain — line items, cycles, revisions, attachments (storageKey), reports. Use for business rules (LIN/ATT/EXC) and read models.
---

# Quotation domain (in-module)

## Line items & pricing

- Detail responses nest `lineItems[]` for the active cycle; writes use flat `LineItemSalesInput` on draft PUT (full replace when field present).
- Submit: ≥1 valid line (LIN-02…06, LIN-08). Consolidation complete requires LIN-07 on every line; patches `unitPrice` / `lineRemark` on consolidation PUT.
- QA: one write route `PUT /quotations/{code}/qa`, body `{ lineItems: [{ lineNumber, includesQaDetail, … }] }` covering **every** line (exact line set; atomic; `includesQaDetail: false` keeps the stored line and skips the rules; unchanged lines are not updated); response `{ lineItems }`. Read one line with `GET …/line-items/{lineNumber}/qa`; there is no per-line QA PUT.
- R&D: per-line `PUT …/line-items/{lineNumber}/rnd`; deprecated bulk `PUT …/rnd` needs the **full** `rndLineData` array matching `lineItems` count (R&D moves to the QA shape later).
- Helpers: `lineItems.js`, `lineItemBm02.js`, `bm02Dimensions.js`, `aggregate.js`, `qaRndLinePayload.js`.

## Cycles & revisions

- `cycles.js`, `revisions.js`, `history.js` — snapshots on submit, history/revision GET handlers.
- Clone and resubmit flows in `quotations.js` / `submit.js` — follow existing milestone and workflow reset patterns.

## Attachments

- This module never touches files: S3 presign/upload/download/delete-object are `backend/s3` only.
- Flow: client presigns + uploads via `backend/s3` → `POST …/attachments/confirm` with client-derived `storageKey`
  `quotations/{code}/{lineNumber}/{section}/{fileName}` (format owned by `backend/s3` skill `s3-storage-access` § Storage key conventions); list/delete here only add/remove the `storageKey` reference; max 5 per line+section; no `cycle_id` on attachment rows.
- Optional minimum attachment counts when `ATTACHMENTS_ENABLED=true` on certain task completes.

## Similar quotations & customer tab

- `similar.js`, `customerQuotations.js` — read-only list patterns.

## Reports

- `reports.js` — operations/business/departments/resubmit aggregates; read-only, role-aware filtering per OpenAPI.

## Implementation habit

Before new business rules, grep the repo for an existing code prefix (LIN-, ATT-, TR-) in `validation.js`, `openapi.yaml`, or `README.md` and extend consistently.