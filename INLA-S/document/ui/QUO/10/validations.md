# QUO-10 — Validations & rules

| Thuộc tính | Giá trị |
|------------|---------|
| Screen ID | QUO-10 |
| Route | `/quotations/:code/approval` |
| Code | `QuotePages.tsx` (`QuoteApprovalPage`) |

Lớp route trước khi render: [access-and-routing.md](../_shared/access-and-routing.md). Shell chặn `draft` trước khi form render.

## Guard

- `canDirectorDecide`: DIRECTOR, `director_review` (nhãn «Chờ phê duyệt» / «Vòng phê duyệt»), task director mở. Status «Tổng hợp báo giá» là `executor_consolidation` của QUO-08, không phải form này.
- Người khác xem được tab ở dạng chỉ đọc. VAT lấy từ `executorConsolidation` (không còn giá trị báo giá cuối, 2026-12-08).
- Từ 2026-12-08 EXECUTOR Hoàn thành kết thúc chu kỳ ở `approved` / `rejected`; chỉ báo giá đã ở `director_review` trước đó còn dùng form này.
- **Từ chối:** bắt buộc `rejectionReason.trim()`.
