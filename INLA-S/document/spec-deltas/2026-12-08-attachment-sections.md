# Spec delta — Chỉ SALES, R&D và EXECUTOR tải tệp

| | |
|--|--|
| **Ngày** | 2026-12-08 |
| **Phạm vi** | Tệp đính kèm báo giá: presign S3 (`backend/s3`), quyền tệp (`backend/quotation` `storageAccess`), xác nhận / xóa tệp, tab Tệp |
| **Thay** | Mọi câu cho role khác SALES, R&D, EXECUTOR tải / xóa tệp, yêu cầu tệp EXECUTOR khi Hoàn thành tổng hợp, và luật «presign section `qa` → 403 mọi thao tác» |
| **Cập nhật** | 2026-12-08 (user decision): mở lại section `executor_consolidation` — EXECUTOR tải tối đa 3 tệp mỗi SKU ở bước Tổng hợp, không bắt buộc |

## 1. Luật

Chỉ SALES (section `sales`), R&D (section `rnd`) và EXECUTOR (section `executor_consolidation`) tải tệp. Mọi user đọc được báo giá đều xem / tải xuống tệp `sales`, `rnd`, `executor_consolidation`.

| Thao tác | `sales` | `rnd` | `executor_consolidation` | `qa` (tệp cũ) |
|--|--|--|--|--|
| Presign `get` | Ai đọc được báo giá (SALES: báo giá của mình; role khác: trừ nháp) | Như `sales` | Như `sales` | **404**, mọi role |
| Presign `put` / `delete` | SALES chủ, khi còn nháp (khác → 404) | R&D, khi `qa_rnd_review` (role khác / trạng thái khác → 403) | EXECUTOR, khi `executor_consolidation` (role khác / trạng thái khác → 403) | **403**, mọi role |
| Xác nhận tệp (`POST …/attachments/confirm`) | SALES | R&D, khi `qa_rnd_review` (409) | EXECUTOR, khi `executor_consolidation` (409) | **403**, mọi role |
| Xóa tệp (`DELETE …/attachments/{id}`) | SALES, khi còn nháp (409 khi đã gửi) | R&D, khi `qa_rnd_review` | EXECUTOR, khi `executor_consolidation` | **403**, mọi role |
| Tối đa mỗi SKU | 5 | 10 | 3 | — |

- S3 chặn section khác `sales` / `rnd` / `executor_consolidation` trước khi hỏi quotation; quotation chặn lại lần nữa.
- Tệp cũ ở section `qa` vẫn nằm trong DB và bucket, không hiển thị ở tab Tệp.
- Bỏ hẳn khái niệm Executor intake (user decision 2026-12-08, migration `060`): không còn section `executor_intake` (key / section đó → 400), tệp cũ của section này bị xóa khỏi DB (object còn trong bucket), bảng `quotation_executor_intake` bị bỏ, landing không còn `executorIntake`.
- Hoàn thành tổng hợp không yêu cầu tệp (như [2026-12-08-executor-consolidation](2026-12-08-executor-consolidation.md)).
- Tệp EXECUTOR theo SKU: `GET …/line-items/{n}/executor` trả `attachments` (tệp `executor_consolidation` đang sống của SKU).

## 2. Màn hình

Tab «File đính kèm» (QUO-11, cập nhật 2026-12-08 theo yêu cầu khách hàng): nằm sau tab «Tổng hợp», chỉ xem và tải xuống; ai đọc được báo giá đều thấy mọi tệp `sales`, `rnd`, `executor_consolidation` của báo giá đó, nhóm theo SKU (`GET /quotations/{code}/attachments`). Không tải lên / xóa ở tab này.

Bước Tổng hợp (QUO-08): mỗi dòng SKU mở có khung «Tệp đính kèm EXECUTOR (n/3)»; EXECUTOR được sửa form thì tải lên / xóa, role khác chỉ xem.
