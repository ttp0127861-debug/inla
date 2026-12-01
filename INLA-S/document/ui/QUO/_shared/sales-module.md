# QUO — Sales surfaces module (`frontend/src/pages/quotation/sales/`)

Tách mechanical (2026-11): không đổi hành vi UI/API; sửa UX là task riêng.

| File | Màn | Vai trò |
|------|-----|--------|
| `SaleQuoteForm.tsx` | QUO-02, QUO-03 | Form Sales create + edit nháp (`mode: "create" \| "edit"`) |
| `SaleViewForm.tsx` | QUO-05 | Tab yêu cầu Sales (BM02 read-only) |
| `salesDraftFormModel.ts` | QUO-02/03 | State, `salesBodyFromForm`, `salesFormCanonical`, helpers |
| `QuotePages.tsx` | — | `QuoteCreatePage`, `QuoteEditPage`, `QuoteRequestPage` (wrapper + re-export) |

BM02 create/edit dùng `LineItemsEditor` (`Bm02LineItemsEditor`). Màn xem dùng `Bm02LineItemsView`. Regression theo ba surface: view / create-edit draft — xem `frontend/.cursor/rules/bm02-editor-regression-gate.mdc`.

Tests: `salesDraftFormModel.test.ts`, `SaleQuoteForm.test.tsx`, `SaleViewForm.test.tsx`.