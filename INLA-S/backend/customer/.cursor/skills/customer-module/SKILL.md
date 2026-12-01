---
name: customer-module
description: Customer Lambda hub (Postgres, Cognito ADMIN/SALES). Use when working in backend/customer or onboarding to its layout.
---

# Customer module hub

**Before coding:** [plan-before-implement](../plan-before-implement/SKILL.md) — user must approve the plan.

## Layout

| Path | Role |
|------|------|
| `src/index.js` | `routeKey` router, DB gate, auth gate, global error mapping |
| `src/handlers/*.js` | Per-route HTTP: parse, access check, call service, return `json`/`fail` |
| `src/services/*.js` | SQL, business rules, `runWithRequestContext` for writes |
| `src/middleware/auth.js` | Cognito groups → ADMIN/SALES, `enrichPrincipal`, `requireAdmin` |
| `src/services/access.js` | `loadCustomerForAccess` — ADMIN or active sales relation |
| `src/lib/http.js` | `json`, `fail`, `mapError` (23505 → 409) |
| `src/lib/request.js` | `readBody`, `pathParam`, `parsePagination` |
| `src/services/validation.js` | Request parsing; throws `ValidationError` |
| `src/services/mappers.js` | snake_case rows → camelCase API |
| `openapi.yaml` | Module-owned OpenAPI; must match code |

## Task checklist

1. Confirm route exists or add branch in `src/index.js` (`event.routeKey`).
2. Handler in `src/handlers/` — keep thin.
3. Writes in service layer via **`runWithRequestContext(event, (txn) => [txn.query(...)])`**.
4. Reads via **`query(...)`** only.
5. SALES scope: `loadCustomerForAccess` / list filters in `customers.js` service.
6. Update **`openapi.yaml`** for any API surface change.
7. Local smoke: `README.md` handler example with `DATABASE_URL` + JWT claims.

## Related skills

- New or changed HTTP route: [customer-api-change](../customer-api-change/SKILL.md)
- SQL and audit writes: [customer-data-access](../customer-data-access/SKILL.md)
- ADMIN vs SALES rules: [customer-auth-access](../customer-auth-access/SKILL.md)

## Out of scope

If asked to edit files outside `backend/customer/`, follow `customer.mdc` mandatory refusal (Vietnamese sentence first).