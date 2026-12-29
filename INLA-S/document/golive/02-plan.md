# Plan tổng thể go-live INLA-S

- **Mục đích:** danh sách đầu mục cần làm để đưa INLA-S lên production lần đầu. Chi tiết từng mục bổ sung sau.
- **Người đọc:** giám đốc phát triển, đội phát triển.
- **Trạng thái:** nháp
- **Cập nhật:** 29/12/2026
- **Người duyệt:** giám đốc phát triển (user)

Căn cứ: quyết định D-001..D-007 (`04-decision-log.md`).

| # | Đầu mục | Nội dung chính | Công (ngày công) | Estimated cost một lần (USD) | Estimated cost hằng tháng (USD) | Chi tiết |
|---|---|---|---|---|---|---|
| 1 | Chuẩn bị code cho prod | Bỏ giá trị dev ghi cứng, cấu hình theo môi trường, tắt tài khoản thử, script deploy prod | 2–3 | 0 | 0 | `10-architecture-readiness.md` (A1–A5, A7) |
| 2 | Chuyển state terraform lên S3 | Bucket state có khóa, chuyển state dev | 0,5–1 | 0 | < 1 | `10-architecture-readiness.md` (A6) |
| 3 | Tên miền | Mua tên miền, gắn cho frontend và API | 0,5–1 | 10–50 / năm (tùy đuôi tên miền) | ~0,5 (Route 53 hosted zone) | Bàn sau |
| 4 | Dựng môi trường prod | IAM, Neon prod, migrate, infra, API, frontend | 1 | 0 | 0–2 (Neon gói free, AWS ở quy mô nhỏ) | `40-cutover-runbook.md` |
| 5 | Tài khoản và cấu hình ban đầu | ADMIN đầu tiên, tài khoản người dùng, cấu hình SLA | 0,5 | 0 | 0 | `40-cutover-runbook.md` |
| 6 | Kiểm tra sau deploy | Smoke test, dọn dữ liệu thử | 0,5 | 0 | 0 | `40-cutover-runbook.md` |
| 7 | Vận hành cơ bản | Sao lưu (gồm `pg_dump` định kỳ lên S3), cảnh báo, MFA ADMIN, log | 1–2 | 0 | ~1 (alarm, log, versioning S3, bản sao lưu) | `10-architecture-readiness.md` (B1–B5) |
| 8 | Go-live | Ngày cắt, thông báo người dùng, hỗ trợ tuần đầu | Bàn sau | — | — | Bàn sau |
| | **Tổng (mục 1–7)** | | **6–9** | **10–50 / năm** | **~10–30** | |

Thứ tự: 1, 2, 3 làm song song → 4 → 5 → 6 → 8. Mục 7 làm trong khoảng 4–8.

**Ghi chú về estimated cost:**
- Chi phí hằng tháng của môi trường chính thức: **260.000 – 770.000 VNĐ** (khoảng 10–30 USD), giám đốc phát triển chốt ngày 29/12/2026, thay mức ~1–3 USD trước đó (sai). Số theo từng mục trong bảng chưa phân bổ lại nên không cộng ra tổng.
- Công: ước lượng của Claude, giả định 1 người quen repo; chưa gồm thời gian chờ (mua tên miền, INLA gửi danh sách người dùng).
- Quy mô: ~50 người dùng, < 300 báo giá/tháng; dung lượng DB nhỏ (ước vài chục MB/năm), tệp đính kèm nằm ở S3. Neon chạy gói free; chỉ nâng gói khi giờ compute gần chạm hạn mức (cần tra hạn mức hiện hành).
- Estimated cost: giá tham khảo theo hiểu biết của Claude, chưa tra bảng giá hiện hành; phải tra lại AWS và Neon trước khi chốt. AWS (Lambda, API Gateway, S3, CloudFront, Cognito) ở quy mô một công ty thường nằm trong mức miễn phí hoặc vài USD/tháng.
