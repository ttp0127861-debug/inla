# Spec delta — Quyền báo giá và bỏ bước tiếp nhận

| | |
|--|--|
| **Ngày** | 2026-11-16 |
| **Phạm vi** | Xem, danh sách, sửa, xóa, hủy báo giá; bỏ `executor_intake` |
| **Thay** | Mọi câu cho phép phòng ban xem nháp, Sales hủy nháp, Submit sang tiếp nhận, hoặc Admin sửa báo giá |

Mỗi account đúng một role. Username so với `sales_owner_username` sau khi viết thường, vì cột lưu viết thường.

> Bước Kế toán và quyền mở tab: xem [2026-12-01-remove-accounting-and-tab-access.md](2026-12-01-remove-accounting-and-tab-access.md) (thay các câu liên quan bên dưới).

## 1. Xem và danh sách

| Role | Điều kiện |
|---|---|
| SALES | `sales_owner_username` đúng username đang đăng nhập. Mọi trạng thái, kể cả `draft`. |
| QA, R&D, EXECUTOR, ACCOUNTING, DIRECTOR | Mọi báo giá có `workflow_status` khác `draft`. |
| ADMIN | Mọi báo giá có `workflow_status` khác `draft`. |

`GET /quotations` và `GET /quotations/{code}` dùng cùng điều kiện. Báo giá ngoài phạm vi trả 404. Không dùng 403 để khỏi lộ sự tồn tại của nháp hoặc báo giá của Sales khác.

Dashboard, công việc, báo cáo và lịch sử chỉ gồm báo giá thuộc phạm vi trên.

## 2. Sửa

| Role | Được ghi | Không được |
|---|---|---|
| SALES | Sửa nháp mình sở hữu. Tạo, lưu nháp, gửi xử lý, clone nháp của chính mình, mở re-submit, cập nhật business outcome khi `approved`. | Sửa khi trạng thái khác `draft`. Xóa báo giá không phải nháp của mình. Hủy. |
| QA | Form QA khi `workflow_status = qa_rnd_review`, không xét trạng thái task chung `qa_rnd_review`. Không có task riêng, không hoàn thành task. | Mọi form khác. Xóa. |
| R&D | Form R&D khi `workflow_status = qa_rnd_review`, không xét trạng thái task. Hoàn thành task chung `qa_rnd_review` để báo giá sang `executor_consolidation`. | Mọi form khác. Xóa. |
| ACCOUNTING | Form Kế toán khi `workflow_status = accounting_review` và task kế toán còn mở. | Mọi form khác. Xóa. |
| EXECUTOR | Form tổng hợp khi `workflow_status = executor_consolidation` và task tổng hợp còn mở. | Mọi form khác. Xóa. Không còn form tiếp nhận. |
| DIRECTOR | Phê duyệt hoặc từ chối khi `workflow_status = director_review` và task giám đốc còn mở. | Mọi form khác. Xóa. |
| ADMIN | Không sửa báo giá, không tạo, không gửi, không hoàn thành task, không phê duyệt, không từ chối, không cập nhật outcome. | Xóa. |

Executor sửa form tổng hợp tại `executor_consolidation`. Giám đốc phê duyệt hoặc từ chối tại `director_review`. Không đảo hai status này.

Lệnh ghi sai role, sai owner, hoặc sai `workflow_status` thì 403 hoặc 409 và không đổi dữ liệu. Sales không phải owner thì 404.

## 3. Xóa nháp

Chỉ SALES, chỉ nháp mình sở hữu, `DELETE /quotations/{code}`.

Xóa hẳn dòng, không đổi sang `cancelled`. Trạng thái khác `draft` trả 409. Role khác, kể cả ADMIN, trả 403. Sales không phải owner trả 404.

Một transaction: xóa dòng con đang `ON DELETE RESTRICT`, đặt `current_cycle_id` thành `NULL`, xóa `workflow_cycles`, rồi xóa `quotations`. `quotations_snapshot` xóa theo `CASCADE`. Không xóa khách, contact, hoặc `quotation_source_snapshot` mà báo giá khác còn trỏ tới. Thành công 204.

## 4. Hủy

Chỉ ADMIN, `POST /quotations/{code}/cancel`. Mọi `workflow_status` trừ `draft` và `cancelled`. Nháp trả 404 vì ADMIN không xem được nháp. Đã hủy thì 409.

Hủy ghi `workflow_status = cancelled`, `cancelled_at`, `cancelled_by`. Không xóa dòng. Không mở lại. Sales không còn nút hủy.

## 5. Bỏ `executor_intake`

`workflow_status_enum` và `task_type_enum` không còn `executor_intake`.

```text
draft
  → qa_rnd_review
       ├─ QA lưu dữ liệu QA
       └─ R&D lưu dữ liệu R&D
       [R&D hoàn thành task chung qa_rnd_review]
  → executor_consolidation
  → accounting_review
  → director_review
       ├─ approve → approved
       └─ reject  → rejected
```

Sales gửi nháp hợp lệ thì trong cùng transaction báo giá sang `qa_rnd_review` và tạo **một** task chung QA + R&D `qa_rnd_review`, ở `in_progress` ngay lúc gửi. SLA bắt đầu lúc gửi: 5 giờ (chu kỳ new), 2 giờ (re-submit). Không tạo task tiếp nhận. (Cập nhật 2026-12-07, migration `051`: trước đó là hai task `qa_review` và `rnd_review`.)

Re-submit vẫn về `draft` để Sales sửa, rồi gửi thì vào `qa_rnd_review` như trên. Không bắt đầu từ tiếp nhận.

Báo giá đang `executor_intake` được chuyển sang `qa_rnd_review` và được tạo hai task QA, R&D nếu chưa có (migration `031`; migration `051` sau đó gộp thành một task chung `qa_rnd_review`). Task `executor_intake` bị xóa trước khi bỏ giá trị enum. `attachment_section_enum` giữ `executor_intake` cho file cũ. Upload mới không dùng section đó.

SLA tiếp nhận bỏ. SLA tổng hợp, kế toán, giám đốc giữ nguyên. SLA QA và R&D gộp thành SLA của task chung `qa_rnd_review` (`051`), bắt đầu khi Sales gửi, không chờ tiếp nhận.
