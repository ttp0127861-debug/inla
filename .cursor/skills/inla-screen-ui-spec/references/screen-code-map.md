# Screen modules → code paths (INLA-S)

Cập nhật khi thêm domain mới. Inventory đầy đủ: `INLA-S/document/Screen_Inventory_Quotation_Management_MVP.md`.

Mọi đường dẫn `frontend/…`, `document/…` trong file này tương đối từ **`INLA-S/`** (vd. `frontend/src/pages/auth/` = `INLA-S/frontend/src/pages/auth/`).

| Prefix | Module | Routes (grep `App.tsx`) | Page code |
|--------|--------|-------------------------|-----------|
| AUTH | Authentication | `/`, `/forgot-password`, … | `frontend/src/pages/auth/` |
| DASH | Dashboard | `/dashboard/*` | `frontend/src/pages/dashboard/` |
| QUO | Quotation | `/quotes/*` (cần kiểm tra trong `App.tsx` — có chỗ ghi `/quotations`) | `frontend/src/pages/quotation/` |
| TASK | Task lists | embedded in dashboard / quotation | `dashboard/`, `quotation/` |
| CUS | Customer | `/customers/*` | `frontend/src/pages/customer/` |
| HIS | History | `/history/*` | `frontend/src/pages/history/` |
| RPT | Reports | `/reports/*` | `frontend/src/pages/reports/` |
| ADM | Admin | `/admin/*` | `frontend/src/pages/admin/` |
| SHR | Shared states | `/shared/*` | `frontend/src/pages/shared/` |

## Customer (CUS) — implementation anchors

| Screen ID | Route (MVP) | Primary file(s) |
|-----------|-------------|-------------------|
| CUS-01 | `/customers` | `CustomerPages.tsx` (list), filters, `customers.ts` API |
| CUS-02 | `/customers/new` | create form, `customerValidation.ts`, `customerFormShared.ts` |
| CUS-03 | `/customers/:code/edit` | edit form |
| CUS-04 | `/customers/:code` | detail + tab Thông tin |
| CUS-05 | `.../contacts` | contacts tab |
| CUS-06 | contact modals | contact create/edit |
| CUS-07 | `.../sales` | sales relations |
| CUS-08 | `.../quotes` | linked quotations |
| CUS-09 | `.../history` | change history |

Delta UI: `document/spec-deltas/2026-11-08-customer-ui-mvp.md`.

## Quotation (QUO) — hints

- Line items / BM02: `Bm02LineItemsEditor.tsx`, `bm02FieldMeta.ts`, `document/annex/BM02-field-map.md`
- Development minutes: `QuoteDevelopmentMinutesPage.tsx`, `document/annex/BM03-field-map.md`

## Lệnh hữu ích

```bash
rg "path=\"/customers" INLA-S/frontend/src/App.tsx
rg "CUS-01" INLA-S/document
rg "validate" INLA-S/frontend/src/pages/customer/
```