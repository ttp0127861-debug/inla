---
name: customer-auth-access
description: Cognito JWT auth and SALES row-level access for customer. Use for permissions, 403 vs 404, principal/email, sales relations.
---

# Customer auth and access

## Module gate (`requireCustomerModule`)

In `index.js` before routing:

- Missing JWT claims → **401** `UNAUTHORIZED`
- Cognito groups must resolve to role **ADMIN** or **SALES** (see `customerRole` in `middleware/auth.js`)
- Other groups → **403** `FORBIDDEN`

## Principal (`enrichPrincipal`)

- Runs once per request after module gate.
- Username for relations/audit: lowercase **email** when available.
- If JWT `username` is UUID, calls Cognito **`GetUser`** with Bearer access token to load `email`.
- Stored on `event.__principal`: `{ username, role, groups }`.

Use `getPrincipal(event)` / `isAdmin(event)` in services — not raw claims after enrichment.

## Row-level customer access

`services/access.js`:

| Role | Rule |
|------|------|
| ADMIN | Any customer by `code` |
| SALES | Customer only if `customer_sales_relations` has `status = 'active'` and `sales_username` matches principal email |

If SALES has no relation: return **404** `NOT_FOUND` ("Customer not found.") — **not** 403 (avoid enumeration).

Use `loadCustomerForAccess` / `loadCustomerByIdForAccess` in handlers before mutations.

## ADMIN-only operations

`requireAdmin(event)` in handler:

- `POST /customers/{code}/sales`
- `POST /customers/{code}/sales/{salesUsername}/remove`

Sales **list** under a customer still requires customer visibility (ADMIN or SALES with relation).

## SALES create customer

On `POST /customers`, service layer (`buildCreateCustomerQuery`):

- Inserts customer + **active** `customer_sales_relations` for caller in same transaction.

## Activate / deactivate

Same scope as GET: SALES with active relation may POST activate/deactivate; others get **404**.

## Listing customers

`listCustomers` in `services/customers.js` filters:

- ADMIN: all (with query filters)
- SALES: join/filter by active sales relation for caller

When adding filters, preserve this split.

## Testing locally

Synthetic event needs `requestContext.authorizer.jwt.claims`:

- `'cognito:groups'`: `'ADMIN'` or `'SALES'`
- `email`: sales/admin test user matching seed relations

See `README.md` smoke example.