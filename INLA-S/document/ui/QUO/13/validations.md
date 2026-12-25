# QUO-13 — Validations & rules

| Thuộc tính | Giá trị |
|------------|---------|
| Screen ID | QUO-13 |
| Route | `/quotations/:code/closing` (tab «Kết quả», sau «Tổng hợp») |
| Code | `QuoteClosingPage.tsx`, logic `lib/closingForm.ts`, quyền `canCloseQuotation` (`lib/quotationAccess.ts`) |
| Cập nhật | 2026-12-08 — [spec-delta](../../../spec-deltas/2026-12-08-sales-closing.md) |

## Guard

- Ai mở được báo giá thì xem được tab.
- Trước `approved` / `rejected`: chỉ hiện «Báo giá chưa có kết quả».
- `canCloseQuotation`: SALES, chủ báo giá, trạng thái `approved` / `rejected`. Không thỏa: chỉ xem (không ô nhập, không nút), kèm dòng «Chờ Sales phụ trách…».
- Task `sales_closing` tạo `in_progress` khi EXECUTOR Hoàn thành: SLA 24 giờ (`approved`), 2 giờ (`rejected`).

## Bảng SKU

- Mỗi SKU một khối: tên, «Đơn giá EXECUTOR» hoặc «EXECUTOR từ chối».
- SKU bị EXECUTOR từ chối: nhãn «Đã từ chối» + lý do, không có ô nhập.

## `approved` — Sales chủ

| Field | Quy tắc |
|-------|---------|
| Checkbox won/lost theo SKU | Mặc định tick (won). Nhãn «won» / «lost» theo checkbox. |
| Giá bán thực tế (VNĐ) | Hiện khi won. Bắt buộc, là số, > 0 và ≥ đơn giá EXECUTOR của SKU đó (bằng thì hợp lệ). Thấp hơn → «Giá bán thực tế phải ≥ đơn giá được duyệt. (5.200 VNĐ)». Dấu chấm là phân cách nghìn, dấu phẩy là thập phân. |
| Lý do lost | Hiện khi lost. Bắt buộc (không chỉ khoảng trắng), nhiều dòng, tối đa 4000 ký tự. |

- Đổi checkbox xóa giá trị của ô kia (won xóa lý do, lost xóa giá).
- Không có Lưu tạm. Nút Submit chỉ bật khi không còn lỗi; lỗi hiện ngay dưới từng dòng, không liệt kê lại «Chưa submit được» dưới form.
- Submit mở hộp xác nhận; Xác nhận gọi `POST /quotations/{code}/close` với `lineItems`. Lỗi API hiện trong hộp và trên form, hộp không đóng.
- Kết quả: `closed`; won nếu ≥ 1 SKU won, ngược lại lost.

## `rejected` — Sales chủ

- Chỉ xem SKU và lý do từ chối.
- «Báo giá lại»: hộp thoại «Lý do gửi lại» (bắt buộc, không chỉ khoảng trắng, tối đa 2000 ký tự) → `POST …/resubmit/prepare` → mở `/quotations/{code}/edit`. Lỗi API hiện trong hộp, hộp không đóng. Đường dẫn cũ `/quotations/resubmit?source=` chuyển về tab Kết quả.
- «Kết thúc báo giá»: hộp xác nhận, không lý do → `POST …/close` body rỗng → `closed`, kết quả giữ «Chưa có kết quả».

## `closed`

- Badge kết quả cạnh tiêu đề. Mỗi SKU: «won» + giá bán thực tế, hoặc «lost» + lý do lost; SKU bị từ chối giữ «Đã từ chối».

## Backend kiểm lại

- 409: không ở `approved` / `rejected`, hoặc task `sales_closing` không mở.
- 400: `lineItems` phải gồm đúng mọi SKU không bị từ chối, không trùng; báo giá `rejected` không được gửi dòng; cùng luật field như trên.
