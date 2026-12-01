# QUO-10 — Validations & rules

| Thuộc tính | Giá trị |
|------------|---------|
| Screen ID | QUO-10 |
| Route | `/quotations/:code/approval` |
| Code | `QuotePages.tsx` (`QuoteApprovalPage`) |

Lớp route trước khi render: [access-and-routing.md](../_shared/access-and-routing.md). Shell chặn `draft` trước khi form render.

## Guard

- `canDirectorDecide`: DIRECTOR, `director_review` (nhãn «Chờ phê duyệt» / «Vòng phê duyệt»), task director mở. Status «Tổng hợp báo giá» là `executor_consolidation` của QUO-08, không phải form này.
- Người khác xem được tab ở dạng chỉ đọc. Giá trị báo giá cuối và VAT lấy từ `executorConsolidation`.
- **Từ chối:** bắt buộc `rejectionReason.trim()`.
