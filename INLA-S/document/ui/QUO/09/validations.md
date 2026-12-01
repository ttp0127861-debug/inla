# QUO-09 — Validations & rules

| Thuộc tính | Giá trị |
|------------|---------|
| Screen ID | QUO-09 |
| Route | `/quotations/:code/accounting` |
| Code | `QuotePages.tsx` (`QuoteAccountingPage`) |

Lớp route trước khi render: [access-and-routing.md](../_shared/access-and-routing.md).

`/quotations/:code/accounting` vẫn có trong `App.tsx` (`QuoteAccountingPage`). Allow-list không cấp pattern này cho group nào, nên `RequirePath` chuyển `/shared/forbidden` trước khi page render.

## Guard và field

- `canEditAccountingForm` vẫn nằm trong `quotationAccess.ts` (ACCOUNTING, `accounting_review`, task mở). Page không mở được từ guard route.
- Link danh sách và task inbox của `accounting_review` trỏ `/quotations/{code}`, không trỏ tab này.
- Field **Giá trị báo giá cuối** `required`.
- VAT mặc định `"10"` khi chưa có data.
