---
name: quotation-lambda-patterns
description: Quotation Lambda handlers and services (CommonJS, inla-s-db). Use when adding routes, SQL, validation or tests.
---

# Quotation Lambda patterns

Apply these patterns **only after** the user approved an implementation plan ([plan-before-implement](../plan-before-implement/SKILL.md)).

## Routing

Add a line in `src/index.js` using API Gateway HTTP API v2 `event.routeKey` (e.g. `GET /quotations/{code}`). Mirror the change in `openapi.yaml`.

## Handler layer (`src/handlers/`)

1. Parse input via `src/lib/request.js` (`readBody`, `pathParam`, `parsePagination`).
2. Call `requireSales`, `requireAdmin`, or role helpers from `src/middleware/auth.js` when needed; return the denial response as-is.
3. Delegate to `src/services/*`; map service result to `json` / `noContent` from `src/lib/http.js`.
4. Keep handlers thin — no raw SQL in handlers.

## Service layer (`src/services/`)

- **Reads:** `const { query } = require("inla-s-db");` — parameterized SQL, map rows with `src/services/mappers.js` where existing code does.
- **Writes:** always `runWithRequestContext(event, (txn) => [ txn.query(...), ... ])` — the callback is **synchronous and returns an array** of `txn.query(...)` calls (no `async`, no `await` inside); results come back as an array (`results[0].rows`). Pass the full Lambda `event`.
- Throw `ValidationError` (name + message) for 400s; let `mapError` handle PG codes (409, 400 FK).
- Reuse `src/services/access.js` for load-by-code + SALES scope before mutating.
- Reuse `src/services/validation.js` parsers for request bodies; extend there instead of ad-hoc checks.

## Optimistic locking

If the OpenAPI operation supports `version`, compare before update and surface 409 on mismatch (follow existing quotation update/submit paths).

## Tests

Add `test/*.test.js`; run `npm test`. Prefer pure unit tests for validation/mappers; integration tests only when the user provides `DATABASE_URL`.

## Checklist for a new endpoint

- [ ] Handler + service implementation
- [ ] Auth aligned with `openapi.yaml` description
- [ ] `src/index.js` routeKey
- [ ] `openapi.yaml` path, schemas, errors
- [ ] Test if logic is non-trivial

## More detail

See [request-flow.md](request-flow.md).