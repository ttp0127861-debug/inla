# Plan tổng thể go-live INLA-S

- **Mục đích:** danh sách đầu mục cần làm để đưa INLA-S lên production lần đầu. Chi tiết từng mục bổ sung sau.
- **Người đọc:** giám đốc phát triển, đội phát triển.
- **Trạng thái:** nháp
- **Cập nhật:** 09/12/2026
- **Người duyệt:** giám đốc phát triển (user)

Căn cứ: quyết định D-001..D-007 (`04-decision-log.md`).

| # | Đầu mục | Nội dung chính | Chi tiết |
|---|---|---|---|
| 1 | Chuẩn bị code cho prod | Bỏ giá trị dev ghi cứng, cấu hình theo môi trường, tắt tài khoản thử, script deploy prod | `10-architecture-readiness.md` (A1–A5, A7) |
| 2 | State terraform lên S3 | Bucket state có khóa, chuyển state dev | `10-architecture-readiness.md` (A6) |
| 3 | Tên miền | Mua tên miền, gắn cho frontend và API | Bàn sau |
| 4 | Dựng môi trường prod | IAM, Neon prod, migrate, infra, API, frontend | `40-cutover-runbook.md` |
| 5 | Tài khoản và cấu hình ban đầu | ADMIN đầu tiên, tài khoản người dùng, cấu hình SLA | `40-cutover-runbook.md` |
| 6 | Kiểm tra sau deploy | Smoke test, dọn dữ liệu thử | `40-cutover-runbook.md` |
| 7 | Vận hành cơ bản | Sao lưu, cảnh báo, MFA ADMIN, log | `10-architecture-readiness.md` (B1–B5) |
| 8 | Go-live | Ngày cắt, thông báo người dùng, hỗ trợ tuần đầu | Bàn sau |

Thứ tự: 1, 2, 3 làm song song → 4 → 5 → 6 → 8. Mục 7 làm trong khoảng 4–8.
