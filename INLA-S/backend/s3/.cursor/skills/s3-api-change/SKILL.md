---
name: s3-api-change
description: Add or change s3 Lambda routes, handlers and openapi.yaml. Use for presign/storage endpoints.
---

# S3 API change workflow

## 1. Route registration

Add an exact match in `src/index.js`:

```javascript
if (key === "METHOD /path/{param}") return moduleHandler.fn(event);
```

`routeKey` strings must match API Gateway HTTP API configuration and `openapi.yaml` paths.

## 2. Handler pattern

Mirror sibling backend modules (thin handlers):

1. Module auth gate (JWT / role) — see `s3-auth-access`.
2. `pathParam` / `readBody` + validation parsers.
3. Authorization for the resource (prefix, owner, or role rule from OpenAPI).
4. Service call → `json(status, body)` or `fail(...)`.

List routes: reuse `parsePagination` from `src/lib/request.js` when applicable.

## 3. Validation

- Parsers live in `src/services/validation.js` (create when scaffolding).
- On invalid input: `throw` error with `name: "ValidationError"` and clear `message`.
- Map `ValidationError` → **400** `VALIDATION_ERROR` in `index.js`.

Validate `fileName`, `mimeType`, `size` bounds, and allowed MIME lists per product rules.

## 4. OpenAPI (`openapi.yaml`)

In the **same change**:

- Add/update `paths`, `operationId`, parameters, request/response schemas.
- Document **401/403/404/409/500** where the handler returns them.
- Keep **camelCase** in JSON schemas.
- Document presign flow: client sends its derived `storageKey` (format + `fileName` rule: `s3-storage-access` § Storage key conventions), `contentType` and size in bytes, receives `uploadUrl` + expiry + required headers for a **presigned PUT** (signed `ContentLength`), uploads with exactly those headers, then confirms the reference with the module that owns the record (e.g. quotation). Presign GET is requested when a file is viewed/downloaded (frontend may reuse it within the page session until expiry). Every presign/delete route runs the parent scope check (`s3-auth-access`) and documents **404** for not-visible parents.

This `openapi.yaml` is the contract the frontend reads directly — there is no aggregated backend spec.

## 5. Response shapes

- Presign success: include `uploadUrl`, `storageKey`, and expiry fields as defined in OpenAPI.
- Single resource wrappers: `{ object: ... }` or `{ attachment: ... }` — stay consistent within the module.
- Errors: `{ error: { code, message } }` — codes like `NOT_FOUND`, `FORBIDDEN`, `VALIDATION_ERROR`, `INTERNAL_ERROR`.

## 6. Verify

- Grep `routeKey` in `index.js` against `openapi.yaml` paths + methods.
- Confirm bucket-missing env returns documented 500/503 behavior.
- If confirm-after-upload exists, document required headers (`Content-Type`, etc.) in OpenAPI.
- Field renamed/removed/added or validation changed → reply names the likely affected frontend code (upload components / API client); do not edit frontend.