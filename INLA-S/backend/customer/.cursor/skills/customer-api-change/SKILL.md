---
name: customer-api-change
description: Add or change customer HTTP routes, handlers and openapi.yaml. Use for endpoints under /customers, contacts, sales relations, history.
---

# Customer API change workflow

## 1. Route registration

Add an exact match in `src/index.js`:

```javascript
if (key === "METHOD /path/{param}") return moduleHandler.fn(event);
```

`routeKey` strings must match API Gateway HTTP API configuration and `openapi.yaml` paths.

## 2. Handler pattern

Follow existing handlers (`handlers/customers.js`, `handlers/contacts.js`):

1. Optional `requireAdmin(event)` for ADMIN-only routes (sales add/remove).
2. `pathParam(event, "code")` — customer code `KH-######`.
3. `loadCustomerForAccess(event, code)` — if `loaded.response`, return it.
4. `readBody` + `services/validation` parsers for POST/PUT.
5. Service call → `json(status, body)` or `fail(...)`.

List routes: `parseListFilters` / `parsePagination` from query string.

## 3. Validation

- Parsers live in `src/services/validation.js`.
- On invalid input: `throw` error with `name: "ValidationError"` and clear `message`.
- `index.js` maps `ValidationError` → **400** `VALIDATION_ERROR`.

Reuse `cleanText`, `cleanTaxId` (10 or 13 digits), `cleanCustomerPhone`, province list from `lib/vietnamProvinces.js`.

## 4. OpenAPI (`openapi.yaml`)

In the **same change**:

- Add/update `paths`, `operationId`, parameters, request/response schemas.
- Document **401/403/404/409** where the handler returns them.
- Keep **camelCase** in JSON schemas; document ADMIN vs SALES in `description` if non-obvious.
- Path `{code}` = customer display code, not UUID.

This `openapi.yaml` is the contract the frontend reads directly — there is no aggregated backend spec.

## 5. Response shapes

- Single resource: `{ customer: ... }`, `{ contact: ... }`, `{ relation: ... }`
- Lists: paginated objects as defined in existing operations (mirror `listCustomers`).
- Errors: `{ error: { code, message } }` — codes like `NOT_FOUND`, `CONFLICT`, `FORBIDDEN`, `VALIDATION_ERROR`, `INTERNAL_ERROR`.

## 6. Verify

- Grep `routeKey` in `index.js` against `openapi.yaml` paths + methods.
- Confirm SALES visibility rules (404 vs 403) match sibling handlers.
- Field renamed/removed/added or validation changed → reply names the likely affected frontend code (e.g. `frontend/src/api/customers.ts`); do not edit frontend.