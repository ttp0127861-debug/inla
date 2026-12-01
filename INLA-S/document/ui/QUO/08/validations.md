# QUO-08 — Validations & rules

| Thuộc tính | Giá trị |
|------------|---------|
| Screen ID | QUO-08 |
| Route | `/quotations/:code/consolidation` |
| Code | `QuotePages.tsx` (`QuoteConsolidationPage`) |

Lớp route trước khi render: [access-and-routing.md](../_shared/access-and-routing.md). Shell chặn `draft` trước khi form render.

## Guard

- `canEditConsolidationForm`: EXECUTOR, `executor_consolidation` (nhãn «Tổng hợp báo giá»), task mở.
- Người khác xem được tab ở dạng chỉ đọc.
- `RoleActionBar`: complete khi `taskStatus === "in_progress"`.

## Field EXECUTOR nhập

| Field | Quy tắc |
|-------|---------|
| Giá trị báo giá cuối | Bắt buộc khi hoàn thành (API trả 400 nếu thiếu). Nhập tay, không tính từ đơn giá × số lượng. |
| Thuế VAT (%) | Mặc định `"10"` khi chưa có data. |
| Điều khoản thanh toán | Tùy chọn, tối đa 500 ký tự (API). |
