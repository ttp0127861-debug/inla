---
name: customer-data-access
description: Postgres via inla-s-db (query, runWithRequestContext) for customer. Use when writing SQL or fixing audit/constraint errors.
---

# Customer data access

## Read vs write

| Operation | API | Notes |
|-----------|-----|--------|
| SELECT, history read | `query(sql, params)` | No audit session required |
| INSERT, UPDATE, status toggles | `runWithRequestContext(event, fn)` | Sets audit GUCs; triggers write `audit_events` |

**Never** `INSERT INTO audit_events` from JavaScript in this module.

## Write callback shape

```javascript
const { runWithRequestContext } = require("inla-s-db");

const results = await runWithRequestContext(event, (txn) => [
  txn.query(`UPDATE customers SET ... WHERE id = $1 RETURNING *`, [id]),
]);
const row = results[0].rows[0];
```

- Callback **must return an array** of `txn.query(...)` promises/calls.
- Pass full Lambda **`event`** so actor username/role/request id reach the DB layer.
- Use `createdByFromEvent(event)` for `created_by` columns when inserting.

## Multi-statement creates

See `services/customers.js` `buildCreateCustomerQuery`: CTE chain for customer + optional SALES relation + optional contacts in **one** `runWithRequestContext` call.

Prefer one context per HTTP request for related DML.

## Constraints → HTTP

`lib/http.js` `mapError`:

- `error.code === "23505"` → **409 CONFLICT**
  - Default: duplicate tax ID (MST)
  - `customer_contacts_one_primary_per_customer_uniq` → primary contact message
- `ConflictError` name → **409** with custom message

Throw `ConflictError` in service when business rule conflicts before DB.

## Mapping rows

- DB: snake_case columns, enums like `customer_type_enum`, `status` as 0/1.
- API: `services/mappers.js` — always map in service or handler before `json()`.
- Do not expose raw DB column names in JSON.

## Schema changes

Migrations live in **`backend/db`** — out of scope for this agent. If a feature needs new columns/tables, describe the required migration for the db specialist; implement only Lambda/SQL against **existing** schema. Before writing SQL, read the relevant section of `../db/SCHEMA.md` (pre-approved, read-only — see `customer.mdc` § Database schema).

## Hard deletes

Customer hard delete is **forbidden** until product allows (quotation FK). Use deactivate (`status = 0`) endpoints only.