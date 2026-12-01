# QUO-12 — Validations & rules

| Thuộc tính | Giá trị |
|------------|---------|
| Screen ID | QUO-12 |
| Route | `/quotations/:code/history` |
| Code | `QuotePages.tsx` (`QuoteHistoryPage`) |

Lớp route trước khi render: [access-and-routing.md](../_shared/access-and-routing.md). Shell `canViewQuotationDetail` chặn draft và báo giá của sales khác trước khi tab render.

## Mutate

Chủ yếu đọc API history. Đoạn đã rà trong `QuotePages.tsx` không có rule mutate theo role.
