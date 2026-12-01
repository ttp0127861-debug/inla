---
name: inla-s-db-client
description: Neon HTTP client in src/index.js (query, transaction, runWithRequestContext, DATABASE_URL). Use when changing or reviewing the DB client.
---

# Runtime client (`src/index.js`)

## Stack

- `@neondatabase/serverless` `neon(url, { fullResults: true })` over HTTPS — **no TCP pool in Lambda**.
- Lazy client: first `query`/`transaction` opens the connection; import does not connect.

## Public API

| Export | Use |
|--------|-----|
| `query(text, params)` | Single statement reads; **no** audit session vars |
| `transaction(fn)` | Generic HTTP transaction |
| `runWithRequestContext(eventOrContext, fn)` | Audited writes |
| `isDatabaseConfigured()` | Handler guard |
| `DATABASE_URL_ENV` | Always `"DATABASE_URL"` |

## Audited writes

`runWithRequestContext` runs in one HTTP transaction:

1. `set_config('audit.actor_username', …)`
2. `set_config('audit.actor_role', …)`
3. `set_config('audit.request_id', …)`
4. Statements from callback

**Callback rules:**

- Must be **synchronous** and return an **array** of `txn.query(...)` promises.
- Cannot `await` between statements inside the callback (driver limitation).

Pass API Gateway HTTP API JWT `event`, or plain `{ username, role, requestId }`.

## Actor mapping (JWT event)

- Username: email-like from `email` / `username` / `cognito:username` (lowercase).
- Role: first Cognito group in order `ADMIN`, `DIRECTOR`, `EXECUTOR`, `SALES`, `QA`, `R&D`, `ACCOUNTING`, then extras.
- `request_id`: `requestContext.requestId`.

## Errors

- Log with `safeMessage()` — redacts `postgres://…` substrings.
- Rethrow after log.

## Do not

- Export or use `pg` Pool/Client outside this file.
- Instantiate second `neon()` in other modules.
- Insert into `audit_events` from application code (triggers + session vars).
- Set `customers.created_by` / `updated_by` via triggers — app columns only.

## Example

```javascript
await runWithRequestContext(event, (txn) => [
  txn.query(
    `UPDATE customers SET name = $2, updated_by = $3 WHERE id = $1`,
  [id, name, actorUsername]
  ),
]);
```

See `README.md` for full import path from sibling modules — consumers depend on `"inla-s-db": "file:../db"` and import `require("inla-s-db")`.