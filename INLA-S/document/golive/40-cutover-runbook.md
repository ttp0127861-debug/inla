# Runbook deploy production lần đầu

- **Mục đích:** các bước dựng và deploy INLA-S lên production lần đầu.
- **Người đọc:** người chạy deploy (user).
- **Trạng thái:** nháp — lệnh chính xác điền sau khi phiên dev xong A1–A8 (`10-architecture-readiness.md`)
- **Cập nhật:** 09/12/2026
- **Người duyệt:** giám đốc phát triển (user)

Mọi bước do user chạy. Profile `inla-admin`, region `ap-southeast-1`. Không chạy `seed:*`, không trỏ SIT/IT vào prod. Secret (`DATABASE_URL` prod, mật khẩu ADMIN) không ghi vào file này hay repo.

## Điều kiện bắt đầu

- [ ] A1–A8 trong `10-architecture-readiness.md` đã xong và đã thử trên dev.
- [ ] State dev đã chuyển lên S3, `terraform plan` dev không có thay đổi.
- [ ] Tên miền đã mua, hosted zone Route 53 sẵn sàng.
- [ ] Ghi commit hash sẽ deploy: `__________`.

## Các bước

| STT | Bước | Lệnh / thao tác | Kiểm tra đạt | Dự kiến | Thực tế |
|---|---|---|---|---|---|
| 0 | Quyền IAM | Apply `terraform/iam/` bằng profile `general-admin` (bổ sung quyền A6, A8, B1) | `plan` không còn thay đổi | | |
| 1 | Neon prod | Tạo project prod trên Neon; lấy connection string, giữ ở nơi an toàn | Kết nối được bằng `psql` hoặc Neon console | | |
| 2 | Migrate DB | `cd INLA-S/backend/db`; `$env:DATABASE_URL = "<prod>"`; `npm run migrate` | Chạy hết migration không lỗi; bảng `pgmigrations` có đủ bản ghi đến migration mới nhất | | |
| 3 | Infra prod | Apply `terraform/infra/` với state prod và `prod.tfvars` (lệnh theo A6/A7) | Output: bucket frontend prod, CloudFront, user pool + client prod; pool không có seed user (A5); chứng chỉ ACM `us-east-1` ở trạng thái Issued | | |
| 4 | API prod | Apply `terraform/api/` với state prod, `prod.tfvars`, `DATABASE_URL` prod (script deploy prod A7) | Output `api_url` và bucket đính kèm prod; `https://api.<tên miền>` trả 401 khi không có token | | |
| 5 | Frontend prod | Build với biến prod (A2), sync lên bucket prod, invalidation `/*` (script A7) | `https://<tên miền>` mở trang đăng nhập; DevTools: request tới `api.<tên miền>`, Cognito pool prod | | |
| 6 | Output gốc | Apply `terraform/` gốc nếu dùng output cho prod | `terraform output` có giá trị prod | | |
| 7 | ADMIN đầu tiên | Tạo user ADMIN trên Cognito prod (console hoặc `aws cognito-idp admin-create-user` + `admin-add-user-to-group`) | Đăng nhập được, đổi mật khẩu lần đầu | | |
| 8 | Tài khoản người dùng | ADMIN tạo tài khoản trong app (màn Users, `POST /users`) theo danh sách INLA | Mỗi người đăng nhập được, đúng role | | |
| 9 | Cấu hình SLA | ADMIN nhập trên màn cấu hình SLA (migration 057 chỉ tạo bảng, không có dữ liệu) | Màn cấu hình hiện đủ loại task | | |
| 10 | Smoke test | Đăng nhập từng role; tạo khách hàng thử và một báo giá thử, gửi đi; tải lên và tải về một tệp đính kèm; mở báo cáo | Không lỗi; tệp nằm trong bucket đính kèm prod | | |
| 11 | Dọn dữ liệu thử | Hủy báo giá thử; khóa khách hàng thử (đặt tên có «TEST» để nhận diện) | Danh sách không còn dữ liệu thử đang hoạt động | | |
| 12 | Ghi nhận | Ghi commit hash, thời điểm, output chính vào file này | — | | |

## Deploy bản sửa sau này

Thứ tự: migrate DB prod (nếu có migration mới) → deploy API prod → deploy frontend prod → smoke test ngắn. Chạy script prod (A7), không dùng `deploy-api.bat` của dev.
