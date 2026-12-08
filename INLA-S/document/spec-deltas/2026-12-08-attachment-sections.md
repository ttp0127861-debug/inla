# Spec delta — Chỉ SALES và R&D tải tệp

| | |
|--|--|
| **Ngày** | 2026-12-08 |
| **Phạm vi** | Tệp đính kèm báo giá: presign S3 (`backend/s3`), quyền tệp (`backend/quotation` `storageAccess`), xác nhận / xóa tệp, tab Tệp |
| **Thay** | Mọi câu cho EXECUTOR (hoặc role khác SALES, R&D) tải / xóa tệp, yêu cầu tệp EXECUTOR khi Hoàn thành tổng hợp, và luật «presign section `qa` → 403 mọi thao tác» |

## 1. Luật

Chỉ SALES (section `sales`) và R&D (section `rnd`) tải tệp. Mọi user đọc được báo giá đều xem / tải xuống tệp `sales`, `rnd`.

| Thao tác | `sales` | `rnd` | Section khác (`qa`, `executor_intake`, `executor_consolidation`) |
|--|--|--|--|
| Presign `get` | Ai đọc được báo giá (SALES: báo giá của mình; role khác: trừ nháp) | Như `sales` | **404**, mọi role |
| Presign `put` / `delete` | SALES chủ, khi còn nháp (khác → 404) | R&D, khi `qa_rnd_review` (role khác / trạng thái khác → 403) | **403**, mọi role |
| Xác nhận tệp (`POST …/attachments/confirm`) | SALES | R&D, khi `qa_rnd_review` | **403**, mọi role |
| Xóa tệp (`DELETE …/attachments/{id}`) | SALES, khi còn nháp (409 khi đã gửi) | R&D, khi `qa_rnd_review` | **403**, mọi role |

- S3 chặn section khác `sales` / `rnd` trước khi hỏi quotation; quotation chặn lại lần nữa.
- Tệp cũ ở section `qa`, `executor_*` vẫn nằm trong DB và bucket, không hiển thị ở tab Tệp.
- Hoàn thành tổng hợp không yêu cầu tệp (như [2026-12-08-executor-consolidation](2026-12-08-executor-consolidation.md)).

## 2. Màn hình

Tab Tệp: SALES chỉ thấy phân vùng «Sales», R&D chỉ thấy «R&D», role khác không tải lên. Bỏ phân vùng «Tổng hợp». Danh sách chỉ liệt kê tệp `sales`, `rnd`.
