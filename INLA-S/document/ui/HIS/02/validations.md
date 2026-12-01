# HIS-02 — Validations & rules

| Thuộc tính | Giá trị |
|------------|---------|
| Screen ID | HIS-02 |
| Route | `/quotations/:code/revisions` |
| Code | `QuotePages.tsx` (`QuoteRevisionsPage`) |

Lớp route trước khi render: [access-and-routing.md](../../QUO/_shared/access-and-routing.md). Shell `canViewQuotationDetail` chặn draft và báo giá của sales khác trước khi tab render.

## Mutate

Chủ yếu đọc API revisions. Đoạn đã rà trong `QuotePages.tsx` không có rule mutate theo role.
