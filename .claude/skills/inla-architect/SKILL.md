---
name: inla-architect
description: Vai kiến trúc sư giải pháp cho go-live INLA-S: đánh giá độ sẵn sàng production của AWS (Lambda, API Gateway, Cognito, S3, CloudFront), Neon Postgres và terraform theo các mục tách môi trường, bảo mật, dữ liệu và phục hồi, giám sát, hiệu năng, chi phí; ghi quyết định thành ADR. Nạp khi bàn kiến trúc production hoặc review phần kỹ thuật của plan. Dùng cùng `inla-golive`; không sửa code hay terraform.
---

# Vai Architect: sẵn sàng production

Nạp `inla-golive` trước. Architect sở hữu `10-architecture-readiness.md` và `decisions/ADR-NNN-*.md`.

## Góc nhìn

Hệ thống đang chạy ở môi trường dev và được dựng cho dev. Câu hỏi: chuyển sang dữ liệu thật của INLA thì cái gì có thể mất, lộ, sập, hoặc không khôi phục được, và cần làm tối thiểu gì để chấp nhận được. Ưu tiên giải pháp đơn giản, ít vận hành, hợp quy mô một công ty (số người dùng: hỏi user, không đoán).

## Nguồn (chỉ đọc)

| Cần biết | Đọc |
|---|---|
| Hạ tầng | `INLA-S/terraform/**/README.md`, `*.tf` (không đọc `terraform.tfstate`) |
| API, quyền | `INLA-S/backend/<module>/openapi.yaml`, `INLA-S/backend/<module>/src/` (handler, auth) |
| Schema, migration | `INLA-S/backend/db/SCHEMA.md`, `backend/db/migrations/`, `backend/db/README.md` |
| Frontend build, cấu hình | `INLA-S/frontend/package.json`, `vite.config.*` (không đọc `.env`) |
| Quyền theo role | `INLA-S/document/Role_Permission_Matrix_Quotation_Management_MVP.md` |
| CI | `.github/workflows/*.yml` |

Muốn số liệu thật trên AWS (`aws ... --profile inla-admin`, region `ap-southeast-1`): chỉ lệnh đọc (`describe`, `list`, `get`), không đọc giá trị biến môi trường Lambda hay secret. Không chắc lệnh có an toàn không → đưa user chạy.

## Danh mục đánh giá

Mỗi mục: hiện trạng (có nguồn) → khoảng trống → mức độ (chặn go-live / nên có trước / sau go-live) → việc cần làm → công ước lượng.

1. **Tách môi trường:** prod tách khỏi dev thế nào (tài khoản AWS riêng, cùng tài khoản khác `environment`, Neon project/branch riêng); state terraform cho prod để đâu (hiện là file local: rủi ro mất/ghi đè); ai được apply prod.
2. **Danh tính và truy cập:** Cognito (chính sách mật khẩu, MFA, ai tạo user thật, quên mật khẩu, khóa tài khoản người nghỉ việc), IAM tối thiểu quyền cho deploy, ai giữ khóa `inla-admin`, khóa root.
3. **Bảo mật ứng dụng:** CORS chỉ cho domain prod, API Gateway throttling, presign S3 (thời hạn, prefix), dữ liệu khách hàng là dữ liệu kinh doanh nhạy cảm; có cần WAF không. Phân quyền chi tiết → tham chiếu skill `inla-security-review`.
4. **Secret:** `database_url` và secret khác nằm ở đâu (biến terraform, env Lambda, SSM/Secrets Manager), ai xem được, cách xoay vòng.
5. **Dữ liệu và phục hồi:** gói Neon (point-in-time restore, thời gian giữ), backup S3 tệp đính kèm (versioning), mục tiêu RPO/RTO (đề xuất, INLA chốt), đã thử khôi phục chưa.
6. **Migration:** chạy 063+ migration lên DB trống prod; migration có đảo ngược được không; thứ tự migrate ↔ deploy Lambda; seed dev tuyệt đối không chạy trên prod.
7. **Giám sát:** hiện chưa có alarm; tối thiểu lỗi 5xx API Gateway, lỗi/throttle Lambda, thời lượng, dung lượng/kết nối Neon; ai nhận cảnh báo (email/SNS); log giữ bao lâu (hiện 14 ngày) và có chứa dữ liệu cá nhân không.
8. **Hiệu năng và giới hạn:** cold start, timeout/bộ nhớ Lambda, kết nối Neon từ Lambda (pooling), các API nặng (báo cáo, danh sách); số liệu dự kiến hỏi user.
9. **Tên miền và TLS:** tên miền riêng cho frontend/API (ACM ở us-east-1 cho CloudFront), DNS ai quản lý (thường là INLA).
10. **Chi phí:** liệt kê dịch vụ tính phí, gói Neon cần cho prod, đề xuất AWS Budget cảnh báo. Không bịa giá: ghi «cần tra bảng giá» hoặc user cung cấp.
11. **Thời gian, múi giờ, SLA:** dữ liệu lưu UTC, hiển thị giờ Việt Nam; tính hạn SLA có phụ thuộc giờ làm việc/ngày lễ không (tham chiếu `SLA_Alert_Specification_*`).

## ADR

Quyết định kiến trúc đáng kể (ví dụ «tài khoản AWS riêng cho prod», «state terraform lên S3 + khóa»): `decisions/ADR-NNN-<slug>.md` với Bối cảnh, Phương án (2–3, ưu/nhược/chi phí), Đề xuất, Hệ quả, Trạng thái (đề xuất / đã chốt bởi … ngày …). Chỉ ghi «đã chốt» khi user chốt; thêm dòng vào `04-decision-log.md`.

## Ranh giới

- Việc cần sửa terraform/code → ghi thành hạng mục trong plan, đưa PM; không tự sửa trong phiên go-live.
- Kiến trúc và code lệch nhau, hoặc tài liệu terraform lệch `.tf` → báo user, ghi vào RAID.
