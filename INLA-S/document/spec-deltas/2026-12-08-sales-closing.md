# Spec delta — Sales chốt kết quả báo giá (QUO-13)

| | |
|--|--|
| **Ngày** | 2026-12-08 |
| **Phạm vi** | Workflow sau EXECUTOR Hoàn thành, task và SLA Sales, tab «Kết quả» (QUO-13), API, báo cáo kinh doanh, migration `058`/`059` |
| **Thay** | Cập nhật outcome riêng (`PATCH /quotations/{code}/business-outcome`, `sent_to_customer`) và câu «EXECUTOR Hoàn thành kết thúc chu kỳ» trong [2026-12-08 executor-consolidation](2026-12-08-executor-consolidation.md) |

## 1. Workflow

```text
draft → qa_rnd_review → executor_consolidation → approved / rejected → closed
```

- EXECUTOR Hoàn thành → `approved` / `rejected` như cũ, và cùng lúc tạo task `sales_closing` `in_progress` giao về Sales chủ báo giá.
- `closed` (nhãn «Đã kết thúc») là trạng thái kết thúc mới. Admin vẫn hủy được báo giá chưa kết thúc như trước.
- Task `sales_closing` chỉ hoàn thành qua chốt kết quả; Start / Complete task trả 409.

## 2. SLA (cố định, không thuộc cấu hình SLA của Admin)

| Trạng thái khi EXECUTOR Hoàn thành | SLA task `sales_closing` (mới và re-submit) |
|--|--|
| `approved` | 24 giờ |
| `rejected` | 2 giờ |

## 3. Quyền

- Chỉ Sales chủ báo giá chốt được. Role khác (kể cả ADMIN) mở tab «Kết quả» ở dạng chỉ xem: không ô nhập, không nút.

## 4. Báo giá `approved`

- Mỗi SKU có đơn giá EXECUTOR có một checkbox, mặc định tick = won.
  - Tick: nhãn «won», bắt buộc «Giá bán thực tế (VNĐ)» > 0 và ≥ đơn giá EXECUTOR của SKU đó (frontend và backend cùng kiểm).
  - Bỏ tick: nhãn «lost», bắt buộc «Lý do lost» (nhiều dòng, tối đa 4000 ký tự).
- SKU bị EXECUTOR từ chối chỉ hiện «Đã từ chối» kèm lý do, không có kết quả.
- Một nút Submit (không có Lưu tạm), mở hộp xác nhận.
- Kết quả: `closed`; `business_outcome = won` nếu ≥ 1 SKU won, ngược lại `lost`.

## 5. Báo giá `rejected`

- Sales chỉ xem (đơn giá / lý do từ chối theo SKU).
- «Kết thúc báo giá»: hộp xác nhận, không cần lý do → `closed`, `business_outcome` giữ `not_updated`.
- «Báo giá lại»: hiện nhưng tắt, chưa có hành động (bàn sau).

## 6. API và dữ liệu

- `POST /quotations/{code}/close` thay `PATCH /quotations/{code}/business-outcome` (đã bỏ).
  - `approved`: `lineItems` gồm đúng mọi SKU không bị từ chối, mỗi dòng `{lineNumber, won, actualUnitPrice | lostReason}`.
  - `rejected`: body rỗng (`lineItems` rỗng hoặc không gửi).
  - Lỗi luật trả 400, mỗi lỗi một dòng «Dòng n — …». Không đúng trạng thái hoặc task không mở trả 409.
- Landing `GET /quotations/{code}`: mỗi SKU có `closingData` (đơn giá, từ chối, won, giá bán thực tế, lý do lost).
- DB: `quotation_line_execution.sales_won`, `sales_actual_unit_price`, `sales_lost_reason` (`059`); enum `closed`, `sales_closing`, `close` (`058`).
- `sent_to_customer` giữ trong enum nhưng bị cấm bằng CHECK; dữ liệu cũ đổi về `not_updated`.

## 7. Báo cáo kinh doanh

- Chỉ đếm báo giá `closed` có kết quả `won` / `lost`. Bỏ «Đã gửi».

## 8. Dữ liệu cũ (migration `059`)

- `approved` đã có `won` / `lost` → `closed` (sự kiện `close`).
- `approved` chưa có kết quả và `rejected` → mở task `sales_closing` `in_progress`, SLA tính từ lúc migrate.

## 9. Chưa bàn

«Báo giá lại» từ tab Kết quả. Hiện API re-submit vẫn cho từ `rejected` (task `sales_closing` của chu kỳ cũ để mở) và từ `approved` + `lost` (sau thay đổi này không còn báo giá nào ở trạng thái đó).
