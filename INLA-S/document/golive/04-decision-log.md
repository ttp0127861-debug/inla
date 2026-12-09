# Nhật ký quyết định go-live INLA-S

- **Mục đích:** ghi các quyết định đã chốt cho lần chạy production đầu tiên, để plan và runbook bám theo.
- **Người đọc:** giám đốc phát triển, đội phát triển; trích phần liên quan khi trình INLA.
- **Trạng thái:** đang dùng
- **Cập nhật:** 09/12/2026
- **Người chốt:** giám đốc phát triển (user)

Chỉ ghi quyết định đã chốt. Quyết định cần phân tích dài thì viết ADR ở `decisions/ADR-NNN-*.md` và trỏ tới.

| ID | Ngày | Quyết định | Phương án loại | Lý do / ghi chú | Người chốt |
|---|---|---|---|---|---|
| D-001 | 09/12/2026 | Production đặt **cùng tài khoản AWS** với dev, **stack riêng** (tài nguyên, state, Cognito user pool, bucket, Neon riêng cho prod). | Tài khoản AWS riêng cho prod. | Đơn giản, ít việc dựng. Hệ quả: phải tách state terraform và quyền apply để không apply nhầm vào prod (xem RAID). | User |
| D-002 | 09/12/2026 | Phạm vi bản đầu: **các tính năng đang chạy trên dev, go-live as-is**. Chấp nhận known issues. | Bổ sung tính năng trước go-live. | Rút ngắn thời gian. Hệ quả: cần chốt ngày đóng băng, lập danh sách known issues và INLA xác nhận đã biết. | User |
| D-003 | 09/12/2026 | Dữ liệu: **bắt đầu sạch**, không chuyển dữ liệu cũ. | Chuyển dữ liệu khách hàng / báo giá cũ. | Không có việc chuyển đổi dữ liệu. Hệ quả: tài khoản, cấu hình SLA nhập mới; khách hàng do Sales nhập dần trên hệ thống. | User |
| D-004 | 09/12/2026 | Cách chuyển: **chuyển hẳn**, không chạy song song với cách cũ. | Chạy song song một thời gian. | Tránh làm hai lần, tránh lệch số liệu. Hệ quả: cần ngày cắt rõ cho báo giá mới, đào tạo xong trước ngày cắt, phương án dự phòng khi hệ thống không dùng được. | User |
