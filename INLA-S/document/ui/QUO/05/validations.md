# QUO-05 — Validations & rules

| Thuộc tính | Giá trị |
|------------|---------|
| Screen ID | QUO-05 |
| Route | `/quotations/:code` |
| Code | `QuotePages.tsx` → `QuoteRequestPage` (re-export); view `frontend/src/pages/quotation/sales/SaleViewForm.tsx`; shell `QuoteDefaultDetailPage` trong `QuotationDetailRoute` |

Lớp route trước khi render: [access-and-routing.md](../_shared/access-and-routing.md).

Shell `QuotationLayout` gọi `canViewQuotationDetail` trước khi render tab. `draft`: chỉ SALES owner được vào, chỉ đọc (mở dòng, tải file đã lưu). SALES khác, ADMIN và các group khác chuyển `/shared/forbidden`, không render nội dung. Non-draft: SALES chỉ xem báo giá của chính mình; QA, R&D, EXECUTOR, ACCOUNTING, DIRECTOR, ADMIN xem non-draft của mọi sales. User có SALES kèm một group trong danh sách đó vẫn xem non-draft của sales khác.

## View BM02

- `Bm02LineItemsView` (read-only). Không dùng `Bm02LineItemsEditor` của form nháp.
- Tiêu đề «Form Sales» (`sales-form-title`) chỉ còn cho trình đọc màn hình (`sr-only`). Nút **In form Sales** (`print-form-sales`, nhỏ) nằm trong ô header đầu tiên (cột mở rộng) của bảng SKU, chỉ khi `canPrintForm("sales", workflowStatus)`: hiện ở `qa_rnd_review`, `executor_consolidation`, `approved`, `rejected`, `closed`; ẩn ở `draft`, `cancelled`. Hành vi tải PDF, lỗi, hướng giấy (ngang), template `BM02-QT01-BH`, tiêu đề «YÊU CẦU BÁO GIÁ»:  [print-form.md](../_shared/print-form.md).
- Nút similar-product / similar-customer chỉ khi `canAccessPath(..., "/quotations/similar-product")`.
