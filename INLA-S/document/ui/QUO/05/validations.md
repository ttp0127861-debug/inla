# QUO-05 — Validations & rules

| Thuộc tính | Giá trị |
|------------|---------|
| Screen ID | QUO-05 |
| Route | `/quotations/:code` |
| Code | `QuotePages.tsx` → `QuoteRequestPage` (re-export); view `frontend/src/pages/quotation/sales/SaleViewForm.tsx`; shell `QuoteDefaultDetailPage` trong `QuotationDetailRoute` |

Lớp route trước khi render: [access-and-routing.md](../_shared/access-and-routing.md).

Shell `QuotationLayout` gọi `canViewQuotationDetail` trước khi render tab. `draft`: không ai được vào — kể cả SALES owner và ADMIN — và route chuyển `/shared/forbidden`, không render nội dung. Non-draft: SALES chỉ xem báo giá của chính mình; QA, R&D, EXECUTOR, ACCOUNTING, DIRECTOR, ADMIN xem non-draft của mọi sales. User có SALES kèm một group trong danh sách đó vẫn xem non-draft của sales khác.

## View BM02

- `Bm02LineItemsView` (read-only). Không dùng `Bm02LineItemsEditor` của form nháp.
- Nút similar-product / similar-customer chỉ khi `canAccessPath(..., "/quotations/similar-product")`.
