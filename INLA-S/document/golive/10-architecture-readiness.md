# Sẵn sàng hạ tầng production

- **Mục đích:** liệt kê những gì phải có để deploy INLA-S lên production, theo các quyết định D-001, D-005, D-006, D-007.
- **Người đọc:** giám đốc phát triển, người làm phiên dev hạ tầng, người chạy deploy.
- **Trạng thái:** nháp
- **Cập nhật:** 09/12/2026
- **Người duyệt:** giám đốc phát triển (user)

Hiện trạng dưới đây đọc từ repo ngày 09/12/2026. Code đổi thì code đúng; cập nhật file này.

## Mô hình prod

- Cùng tài khoản AWS và profile `inla-admin` với dev, region `ap-southeast-1` (D-001).
- Tài nguyên prod tách riêng bằng `environment = "prod"`. Terraform đã đặt tên theo `${project_name}-${environment}` (`terraform/infra/main.tf`, `terraform/api/main.tf`), nên tài nguyên prod có tiền tố `inla-s-prod-`.
- Neon: project prod riêng, không dùng chung project với dev (dev chứa dữ liệu SIT/IT).
- State terraform trên S3, key riêng cho từng môi trường và stack (D-005).
- Tên miền mới mua, gắn cho frontend và API (D-006).

## A. Phải làm trước khi deploy prod (phiên dev riêng — D-007)

| ID | Vùng | Hiện trạng (nguồn) | Việc cần làm | Bằng chứng xong |
|---|---|---|---|---|
| A1 | Frontend | `frontend/src/auth/cognito.ts:15-16` ghi cứng `userPoolId`, `userPoolClientId` của dev | Đọc từ biến build `VITE_*`; build thiếu biến thì báo lỗi | Build prod đăng nhập vào pool prod |
| A2 | Frontend | `frontend/src/api/http.ts:4` thiếu `VITE_USERS_API_URL` thì dùng URL API dev | Bỏ giá trị mặc định dev, build thiếu biến thì báo lỗi; liệt kê đủ biến build cho prod (`VITE_USERS_API_URL`, `VITE_ATTACHMENTS_BUCKET`, biến Cognito mới) | Build không biến → lỗi rõ ràng |
| A3 | Terraform `api/` | `variables.tf`: `user_pool_id`, `user_pool_client_id`, `cors_allowed_origins` mặc định là của dev | Tạo `prod.tfvars` (pool, client prod; CORS chỉ `https://<tên miền frontend>`); cân nhắc lấy pool/client từ output stack `infra` thay vì gõ tay | `terraform plan` prod không chạm tài nguyên dev |
| A4 | Terraform `infra/` | `variables.tf`: `bucket_name` mặc định `inla-s-dev-frontend` | `prod.tfvars` với `inla-s-prod-frontend` | Như A3 |
| A5 | Terraform `infra/` | `cognito.tf` luôn tạo 12 seed user (mật khẩu tạm dùng chung) và `executor@inla.vn` | Biến bật/tắt seed user và executor; prod tắt | Pool prod không có tài khoản thử |
| A6 | Terraform state | State là file local trong `iam/`, `infra/`, `api/`, gốc `terraform/` (`remote_state.tf` đọc state local) | Bucket state (tên bắt đầu `inla-s-`, ví dụ `inla-s-tfstate`), bật versioning, mã hóa, chặn public; backend `s3` với `use_lockfile = true` (Terraform hiện là 1.17, hỗ trợ khóa bằng file trên S3); key dạng `<env>/<stack>/terraform.tfstate`; chuyển state dev bằng `terraform init -migrate-state`; sửa `remote_state.tf` ở gốc sang đọc S3. Quyền: `iam/main.tf` có `s3:GetBucketVersioning` nhưng không có `s3:PutBucketVersioning`, cần bổ sung (apply `iam/` bằng `general-admin`) hoặc tạo bucket state bằng `general-admin` | `terraform plan` dev sau khi chuyển state không có thay đổi; file state không còn trong máy |
| A7 | Script deploy | `backend/deploy-api.bat` chạy `terraform apply -auto-approve` trong `api/`, không phân biệt môi trường; `frontend/deploy-frontend.bat` tương tự (chưa đọc nội dung — có thể chứa secret) | Script deploy prod riêng: chọn state prod và `prod.tfvars`, bắt gõ xác nhận «prod», không `-auto-approve`; frontend build với biến prod rồi sync lên bucket prod và invalidation | Chạy thử với plan, không apply nhầm dev |
| A8 | Tên miền (D-006) | `infra/main.tf`: `cloudfront_default_certificate = true`, không có `aliases`; API dùng URL `execute-api` mặc định; `iam/main.tf` không có quyền Route 53, ACM | Xem mục «Tên miền» bên dưới | Mở `https://<tên miền>` và gọi `https://api.<tên miền>` được |

### Tên miền (A8)

Đề xuất cấu trúc: frontend ở `https://<tên miền>` (hoặc `app.<tên miền>`), API ở `https://api.<tên miền>`.

Việc terraform:
1. Hosted zone Route 53 cho tên miền (nếu mua ở Route 53 thì zone tạo sẵn; mua nơi khác thì trỏ nameserver về Route 53).
2. Chứng chỉ ACM cho CloudFront **ở `us-east-1`** (cần thêm provider alias `us-east-1` trong `infra/`), xác thực DNS tự động bằng bản ghi Route 53.
3. CloudFront: thêm `aliases`, dùng chứng chỉ ACM thay chứng chỉ mặc định; bản ghi A/AAAA alias trỏ về distribution.
4. API Gateway: custom domain `api.<tên miền>` với chứng chỉ ACM **ở `ap-southeast-1`**, API mapping, bản ghi alias.
5. CORS của API và bucket đính kèm (`cors_allowed_origins`) dùng tên miền mới.
6. IAM `inla-admin`: thêm quyền Route 53 (zone của tên miền), ACM, API Gateway domain name; apply `iam/` bằng `general-admin`.
7. Dev có gắn tên miền không (ví dụ `dev.<tên miền>`) — mặc định không; chỉ prod.

Cognito không cần tên miền: app đăng nhập bằng `USER_PASSWORD_AUTH`/`USER_SRP_AUTH`, không dùng hosted UI (`infra/README.md`).

## B. Nên có trước go-live (không chặn deploy)

| ID | Việc | Hiện trạng (nguồn) |
|---|---|---|
| B1 | Bật versioning bucket đính kèm prod (khôi phục tệp xóa nhầm) | `api/quotation_attachments.tf` chưa có versioning; cần quyền `s3:PutBucketVersioning` như A6 |
| B2 | Chọn gói Neon có khôi phục theo thời điểm, ghi thời gian giữ | Chưa có thông tin gói prod |
| B3 | Cảnh báo tối thiểu: 5xx API Gateway, lỗi/throttle Lambda, gửi email (SNS); AWS Budget | Terraform chưa có alarm, SNS, budget |
| B4 | MFA cho tài khoản ADMIN | `infra/cognito.tf`: `mfa_configuration = "OFF"` |
| B5 | Thời gian giữ log Lambda prod | Đang 14 ngày (`api/main.tf`, `api/configuration.tf`) |

## Không cần làm

- Stack `iam/` không dựng lại cho prod; chỉ bổ sung quyền (A6, A8, B1).
- Policy `inla-admin` cho phép bucket tiền tố `inla-s-` — tên `inla-s-prod-*` và `inla-s-tfstate` hợp lệ.
- Không tạo seed dữ liệu prod: `seed:dev` tự thoát khi `NODE_ENV=production` (`backend/db/README.md`) và không bao giờ chạy trên prod.

## Câu hỏi mở

| ID | Câu hỏi | Ai trả lời |
|---|---|---|
| Q-01 | Tên miền cụ thể, mua ở đâu (Route 53 hay nhà đăng ký khác), ai đứng tên | User |
| Q-02 | Frontend dùng tên miền gốc hay `app.<tên miền>` | User |
