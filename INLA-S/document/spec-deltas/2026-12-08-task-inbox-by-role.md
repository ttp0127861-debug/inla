# Spec delta — Hộp công việc (`GET /tasks`) theo role và task «Soạn nháp»

| | |
|--|--|
| **Ngày** | 2026-12-08 |
| **Phạm vi** | `GET /tasks` (`backend/quotation`), task `sales_draft` (migration `061`), màn Công việc (`/tasks`), báo cáo theo phòng |
| **Thay** | Câu «SALES thấy mọi loại task», «ADMIN thấy mọi task đang mở», «ACCOUNTING / DIRECTOR không có gì trong hộp việc» |

## 1. `GET /tasks` trả gì

| Role | Dòng trả về |
|--|--|
| SALES | Chỉ báo giá mình phụ trách. `draft` kèm task `sales_draft` đang mở; `approved` / `rejected` kèm task `sales_closing` đang mở |
| QA, R&D | `qa_rnd_review` kèm task chung `qa_rnd_review` đang mở (toàn công ty) |
| EXECUTOR | `executor_consolidation` kèm task `executor_consolidation` đang mở (toàn công ty) |
| ACCOUNTING, DIRECTOR, ADMIN | **Mỗi báo giá một dòng**, mọi trạng thái trừ `draft`, kèm task mới nhất của vòng hiện tại (kể cả task đã xong); không có task → `task: null` |
| Role khác | Rỗng |

- Báo giá `closed` / `cancelled` và dòng không có task: cảnh báo SLA luôn `normal`.
- Thứ tự: Quá hạn → Gần đến hạn → Trong hạn, rồi hạn xử lý gần nhất (không có hạn xếp cuối), rồi báo giá mới tạo trước.
- Lọc SLA (`slaAlertState`) và phân trang giữ như cũ.

## 2. Task «Soạn nháp» (`sales_draft`)

- Mở `in_progress` khi tạo nháp, clone, hoặc mở vòng gửi lại. **Không có SLA** (không hạn, không số giờ, luôn «Trong hạn» khi lọc).
- Đóng `completed` khi Sales gửi báo giá (cùng transaction mở task QA / R&D). Không bắt đầu / hoàn thành tay (409).
- Nháp tạo trước migration `061` **không** có task này (không tạo bù); gửi các nháp đó vẫn bình thường.
- Không tính vào báo cáo theo phòng (thời gian soạn nháp không phải thời gian xử lý).
- Trang chi tiết báo giá không hiện chỉ báo SLA cho task này.

## 3. Màn Công việc (`/tasks`)

- Chỉ SALES, QA, R&D, EXECUTOR có menu và route; ADMIN, ACCOUNTING, DIRECTOR không có.
- Đọc `GET /tasks`, mỗi lần một trang 20 dòng, giữ nguyên thứ tự API; cuộn tới đáy mới tải trang kế.
- Dòng nháp của Sales: cột Công đoạn «Soạn nháp», Hạn xử lý và Cảnh báo SLA «—», bấm mở `/quotations/{code}/edit`.
