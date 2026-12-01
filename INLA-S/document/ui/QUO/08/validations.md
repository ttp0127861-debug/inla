# QUO-08 — Validations & rules

| Thuộc tính | Giá trị |
|------------|---------|
| Screen ID | QUO-08 |
| Route | `/quotations/:code/consolidation` |
| Code | `QuotePages.tsx` (`QuoteConsolidationPage`) |

Lớp route trước khi render: [access-and-routing.md](../_shared/access-and-routing.md). Shell chặn `draft` trước khi form render.

## Guard

- `canEditConsolidationForm`: EXECUTOR, `executor_consolidation` (nhãn «Tổng hợp báo giá»), task mở.
- `RoleActionBar`: complete khi `taskStatus === "in_progress"`.
