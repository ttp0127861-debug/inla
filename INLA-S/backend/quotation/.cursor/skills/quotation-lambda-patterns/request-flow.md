# Request flow (quotation Lambda)

```
API Gateway (JWT) → handler(event)
  → isDatabaseConfigured() [index.js]
  → requireQuotationModule + enrichPrincipal [auth]
  → routeKey → handlers/*.js
       → auth guard (role / owner)
       → validation.parse*
       → services/*.js
            → query() read
            → runWithRequestContext() write + workflow events
       → json(status, body)
```

## Error shape

```json
{ "error": { "code": "VALIDATION_ERROR", "message": "..." } }
```

Use `fail(status, code, message)` — do not invent new top-level shapes.

## Principal on `event`

After `enrichPrincipal`, the principal is stored on `event.__principal` (`username`, `role`, `groups`); read it with `getPrincipal(event)` from `src/middleware/auth.js`. Match existing call sites in `access.js` and `quotations.js`.

## Attachments

`src/handlers/attachments.js` → `src/services/attachments.js` (list, confirm metadata, soft-delete). S3 presign is `backend/s3`. Task complete may check `ATTACHMENTS_ENABLED` and ATT rules (see `tasks.js` / README).

## Reports & inbox

- `GET /tasks` → `taskInbox.js`
- `GET /reports/*` → `reports.js` service (read-only aggregates)