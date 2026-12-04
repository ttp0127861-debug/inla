---
name: frontend-api-contract
description: Match API calls, types and field validation to the owning module openapi.yaml. Use for đổi tên/xóa field, thêm validation/constraint, new or changed API calls. Before planning or editing a screen, read its rules in document/ui (skill frontend-screen-ui-spec).
---

# API contract check (frontend ↔ backend module)

## Source of truth

- Each backend module owns its spec: **`../backend/<module>/openapi.yaml`** (relative to `frontend/`). There is **no** aggregated backend spec — do not read or rely on `../backend/api-spec.yaml` (legacy, not maintained).
- Reading the relevant module spec is **pre-approved, read-only** (see `00-frontend-scope.mdc`). Never edit any backend file.

## When to run (mandatory)

Trước plan hoặc sửa code một màn: đọc `../document/ui/{MODULE}/{NN}/` (skill `frontend-screen-ui-spec`). Chưa đọc thì chưa plan và chưa sửa.

Before any of these changes:

1. **Rename** a field that comes from / goes to an API (form, table column, filter, type, mapper).
2. **Remove** an API-backed field.
3. **Add or change validation / constraints** on an API-backed field (required, length, pattern, enum, min/max, format).
4. **Add or change an API call** — new call in `src/api/*.ts`, or changed path, method, params, or body.

Pure styling/layout changes do not need this check.

## Pick the module

| Frontend code | Module spec |
|---------------|-------------|
| `src/api/users.ts`, staff/role screens | `../backend/users/openapi.yaml` |
| `src/api/customers.ts`, customer/contact/sales-relation screens | `../backend/customer/openapi.yaml` |
| `src/api/quotations.ts`, `src/api/reports.ts`, quotation/task/workflow screens | `../backend/quotation/openapi.yaml` |
| **Any file/image operation**: upload, presign PUT/GET, view, download, delete object | `../backend/s3/openapi.yaml` |
| A `storageKey` field in a module's request/response (saving or listing file references) | spec of **that** module (e.g. quotation attachments → `../backend/quotation/openapi.yaml`) |

**Not sure?** Search for the path (e.g. `/quotations/{code}/attachments`) across `../backend/*/openapi.yaml` and use the module that defines it. Do not guess from names. Screens with files always involve two specs: `s3` (file operation) + the module that stores the `storageKey`.

## Files & images flow

`backend/s3` is the **only** API that touches files/images. Other modules only store and return `storageKey`.

- **Upload:** build `storageKey` in the client using the format in `backend/s3` skill `s3-storage-access` § Storage key conventions (e.g. quotation: `quotations/{code}/{lineNumber}/{section}/{fileName}`) — sanitize `fileName` with the same rule (NFC, keep Vietnamese, spaces → `-`, strip `/ \ ? # % * : | " < >`, ≤ 120 chars) → reject files > **50 MB** in the UI before calling the API (server enforces the same limit) → call `s3` presign PUT with `contentType` + file size → upload with **PUT** using exactly the returned headers (`Content-Type`, `Content-Length`) → send `storageKey` to the owning module's API (e.g. quotation `…/attachments/confirm`).
- **View / download:** get `storageKey` from the owning module's API → call `s3` presign GET. You may **reuse** that URL within the same page session until it expires (e.g. in component state/memory cache), then request a new one. Never persist presigned URLs (localStorage, DB, shared links); do not build S3/CloudFront URLs by hand. Same file name in the same line/section **overwrites** the old file (intended).
- **Delete:** delete the object via `s3`; remove the `storageKey` from the record via the owning module's API.

## Workflow

1. **Locate only what you need** — search the module spec for the path or `operationId`; read that operation and the `components/schemas` it references. Do not read the whole file.
2. **Match the call** — method, path, path/query params, request body field names, success status.
3. **Match the types** — TS types and mappers mirror the schema (camelCase names, nullable/optional, enums). Do not invent fields.
4. **Match validation** — client-side rules must equal the schema constraints: `required`, `enum`, `minLength`/`maxLength`, `pattern`, `minimum`/`maximum`, `format`. Client may be **stricter only** if the user asks; never looser.
5. **Match error handling** — documented 4xx codes map to existing UI patterns in `frontend-api-auth`.
6. **Gap found** (field missing, name differs, constraint missing or different from what the UI needs) → stop and report: what differs, which module owns it, and a short request for that backend agent. Do **not** fake the field, loosen validation to fit, or call undocumented endpoints.

## Definition of done

- [ ] Module spec read for every changed call/field (cite module + path + method in the summary).
- [ ] Types and client validation match the schema; no invented fields.
- [ ] Gaps reported to the user instead of worked around.
- [ ] `npm run build` (or `tsc -b`) passes.
