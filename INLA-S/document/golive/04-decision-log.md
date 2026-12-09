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
| D-005 | 09/12/2026 | State terraform chuyển lên **backend S3 có khóa**, key riêng cho dev và prod; state dev hiện tại chuyển sang. | Thư mục riêng cho prod, state vẫn local. | State không nằm trên một máy, có versioning, có khóa chống apply đồng thời. Chi tiết: `10-architecture-readiness.md` mục A6. | User |
| D-006 | 09/12/2026 | **Mua tên miền mới** cho prod; terraform cấu hình DNS, chứng chỉ, CloudFront và API theo tên miền. | Dùng domain mặc định của CloudFront. | Chuyên nghiệp. Hệ quả: thêm việc terraform và quyền IAM (Route 53, ACM). Chi tiết: `10-architecture-readiness.md` mục A8. | User |
| D-007 | 09/12/2026 | Việc sửa code, terraform, script (A1–A8 trong `10-architecture-readiness.md`) làm ở **phiên dev riêng**; phiên go-live chỉ lập plan và runbook. | Làm trong phiên go-live. | Tách việc lập plan khỏi việc phát triển. | User |
