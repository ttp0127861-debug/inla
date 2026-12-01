# QUO-01 — Buttons & actions

Code: `QuotePages.tsx` (`QuoteListPage`), `quotationListUi.tsx`, `lib/quotationAccess.ts`.

## Header (PageTitle aside)

| Nút | Variant | Điều kiện hiển thị | Đích |
|-----|---------|---------------------|------|
| Sao chép (Clone) | secondary `Button` + `to` | `viewerIsAdmin(user)` — group chứa `ADMIN` | `/quotations/clone` |
| + Tạo báo giá mới | primary `Button` + `to` | `viewerIsSales(user)` — group chứa `SALES` | `/quotations/new` |

Hai nút độc lập. User có cả ADMIN và SALES thì thấy cả hai. Không có ADMIN và không có SALES thì không có aside.

## Filter bar

| Nút | Variant | Hành vi |
|-----|---------|---------|
| Lọc | default | `setApplied({ ...draft })` → trigger `useEffect` → `listQuotations` |
| Đặt lại | `text` | Reset `emptyFilters` cho draft + applied → refetch không filter |

Không submit khi Enter trong ô tìm kiếm.

## Hàng bảng

| Control | Label a11y / UI | Điều kiện | Đích / API |
|---------|-----------------|-----------|------------|
| `QuotationCodeLink` | Mã BG | Luôn | `quotationListLinkTo(code, row, user)` |
| `IconAction` copy | Sao chép | `canCloneQuotationFromList`: group có `SALES` hoặc `ADMIN`, và `workflowStatus !== "draft"`. Cùng cột cuối | `/quotations/clone?source={code}` — modal sao chép hiện có |
| `IconAction` thùng rác | Xóa nháp | `canDeleteQuotationDraft` (SALES owner + `draft`). Cột header rỗng, ngoài cùng bên phải | Mở modal |

### `quotationListLinkTo` (tóm tắt)

- SALES owner + `draft` → `/quotations/{code}/edit`
- QA/R&D + `qa_rnd_review` → tab `qa`
- EXECUTOR + `executor_consolidation` → `consolidation`
- DIRECTOR + `director_review` → `approval`
- ACCOUNTING + `accounting_review`, và mọi trường hợp còn lại → `/quotations/{code}`

## Modal xóa nháp (`QuotationDeleteDraftDialog`)

| Nút | Variant | Hành vi |
|-----|---------|---------|
| Hủy | `text` | Đóng modal |
| Xóa | `error`, loading khi pending | `DELETE /quotations/{code}`; success → remove row local |

Tiêu đề modal: «Xác nhận xóa nháp» — copy cảnh báo không hoàn tác.