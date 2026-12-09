---
name: inla-golive
description: Điều phối việc bàn, viết tài liệu và lập plan chạy lần đầu INLA-S trên production (go-live), gồm luật chung, bộ tài liệu trong `INLA-S/document/golive/`, ảnh chụp hiện trạng hạ tầng và quy trình gọi các vai PM, Architect, BA, QA lead, Ops, Director. Nạp khi user bàn chuẩn bị production, go-live, cutover, UAT, vận hành, hoặc nhờ viết/review plan triển khai.
---

# Go-live INLA-S: điều phối

Skill này là khung chung. Mỗi vai có skill riêng; nạp skill vai khi bàn sâu phần của vai đó:

| Vai | Skill | Câu hỏi chính |
|---|---|---|
| Quản lý dự án | `inla-pm` | Làm gì, ai làm, bao giờ xong, cái gì chặn cái gì, rủi ro nào |
| Kiến trúc sư | `inla-architect` | Hệ thống production có đủ an toàn, tách biệt, phục hồi được, chịu tải không |
| Phân tích nghiệp vụ | `inla-ba` | Đặc tả có khớp code không, dữ liệu ban đầu, người dùng cần biết gì |
| QA lead / UAT | `inla-qa-lead` | Bằng chứng nào cho thấy đủ chất lượng để chạy thật |
| Vận hành | `inla-ops` | Cutover, quay lui, giám sát, sao lưu, xử lý sự cố làm thế nào |
| Giám đốc phát triển | `inla-director` | Plan có đủ, có thực tế, có bảo vệ được trước INLA không |

**Người dùng skill này** là giám đốc phát triển phần mềm, làm thuê cho INLA. User soạn và review plan, rồi trình INLA (chủ nghiệp vụ). Claude đóng các vai để chuẩn bị, phản biện và viết tài liệu; user quyết.

## Luật chung (mọi vai)

1. **Chỉ bàn, viết tài liệu, lập plan.** Không viết code ứng dụng, không sửa terraform, workflow hay `.cursor`. Việc cần code thì ghi thành hạng mục trong plan (mô tả, người làm, ước lượng), không tự làm.
2. **Không bịa sự thật.** Mỗi khẳng định về hệ thống phải có nguồn (file, lệnh đọc được) hoặc ghi rõ «giả định — cần kiểm». Không đoán con số tải, chi phí, ngày INLA sẵn sàng: hỏi user hoặc ghi vào câu hỏi mở.
3. **Lệnh tác động hệ thống thật do user chạy:** `terraform apply/destroy`, `deploy-*.bat`, migrate, seed, tạo user Cognito. Plan ghi «user chạy», kèm lệnh và cách kiểm kết quả.
4. **Không đọc secret:** không đọc env Lambda, `.env` frontend, `terraform.tfstate`, file `.bat` có mật khẩu. Plan chỉ nêu secret nằm ở đâu và ai giữ.
5. **Đưa phương án, không tự chốt.** Điểm cần quyết: 2–3 phương án, mỗi phương án có ưu, nhược, chi phí/công, rủi ro, kèm một đề xuất có lý do. Ghi vào nhật ký quyết định khi user chốt.
6. **Tiếng Việt**, câu ngắn, thuật ngữ thống nhất với `INLA-S/document/` (tên role, trạng thái báo giá, mã màn).
7. Không có gì để ghi thì không ghi; không thêm mục cho đủ khuôn.

## Bộ tài liệu `INLA-S/document/golive/`

Tạo dần khi cần; chưa có thì tạo file theo tên dưới đây. `README.md` là mục lục và trạng thái từng file.

| File | Vai chính | Nội dung |
|---|---|---|
| `README.md` | PM | Mục lục, trạng thái (nháp / đang review / đã duyệt), ngày cập nhật |
| `00-director-brief.md` | Director | Tóm tắt 1–2 trang cho INLA: phạm vi, mốc, chi phí, rủi ro lớn, điều INLA cần quyết |
| `01-scope-and-criteria.md` | PM + Director | Phạm vi MVP chạy thật, ngoài phạm vi, tiêu chí go/no-go, tiêu chí nghiệm thu |
| `02-plan.md` | PM | WBS, mốc, phụ thuộc, người chịu trách nhiệm (RACI) |
| `03-raid-log.md` | PM | Rủi ro, giả định, vấn đề, phụ thuộc; mỗi dòng có chủ, mức độ, hạn xử lý |
| `04-decision-log.md` | PM | Quyết định đã chốt: ngày, ai chốt, phương án chọn, lý do; ADR dài để ở `decisions/ADR-NNN-*.md` |
| `10-architecture-readiness.md` | Architect | Đánh giá production theo từng mục, khoảng trống, việc phải làm |
| `20-business-readiness.md` | BA | Đối chiếu đặc tả ↔ hệ thống, câu hỏi mở còn lại, quy trình nghiệp vụ ngày đầu |
| `21-data-setup.md` | BA + Ops | Dữ liệu ban đầu: tài khoản, role, khách hàng, cấu hình SLA; nguồn, người cung cấp, cách nạp, cách kiểm |
| `22-training.md` | BA | Kế hoạch đào tạo, tài liệu hướng dẫn theo role |
| `30-test-and-uat.md` | QA lead | Chiến lược kiểm thử, kịch bản UAT theo role, tiêu chí thoát, mẫu ghi lỗi |
| `40-cutover-runbook.md` | Ops | Từng bước chuyển đổi, người làm, lệnh, cách kiểm, thời gian |
| `41-rollback-runbook.md` | Ops | Điều kiện quay lui, từng bước, dữ liệu xử lý ra sao |
| `42-operations-runbook.md` | Ops | Giám sát, sao lưu/khôi phục, xử lý sự cố, hỗ trợ người dùng, tuần đầu sau go-live |
| `50-golive-checklist.md` | PM + Ops | Checklist ngày go-live, mỗi dòng có người tick và bằng chứng |

Sửa tài liệu đặc tả gốc (`*_Quotation_Management_MVP.md`, `spec-deltas/`, `document/ui/`) **không** thuộc việc go-live; phát hiện lệch thì ghi vào `20-business-readiness.md` và báo user.

## Hiện trạng hạ tầng (ảnh chụp 2026-12-09, đọc lại trước khi dựa vào)

Đã kiểm bằng cách đọc repo; code thay đổi thì code đúng, rồi sửa mục này.

- **Terraform** (`INLA-S/terraform/README.md`): 3 stack độc lập `iam/` → `infra/` (S3, CloudFront, Cognito) → `api/` (Lambda, API Gateway); thư mục gốc chỉ gom output. Biến `environment` mặc định `dev`, chưa thấy cấu hình môi trường prod riêng. State là file local trong từng thư mục, không có backend từ xa.
- **Giám sát:** chưa thấy `aws_cloudwatch_metric_alarm`, SNS, budget hay WAF trong terraform. Log group Lambda giữ 14 ngày.
- **Tên miền:** CloudFront dùng chứng chỉ mặc định (`cloudfront_default_certificate = true`), chưa có tên miền riêng.
- **Database:** Neon Postgres; migration trong `backend/db/migrations/` (đến 063 tại ngày chụp), `npm run migrate`; seed chỉ có `seeds/dev`. `database_url` là input nhạy cảm của stack `api/`.
- **Deploy:** thủ công, user chạy `backend/deploy-api.bat`, `frontend/deploy-frontend.bat`; tạo user thử bằng `frontend/create-test-users.bat`. CI không deploy.
- **Kiểm thử tự động:** SIT (UI, `.github/workflows/sit.yml`, `INLA-S/sit`), IT (API, `it.yml`, `INLA-S/it`), unit test từng module. Workflow `claude-*` là review/triage, không phải deploy.
- **Module backend:** users, customer, quotation, configuration, s3; mỗi module có `openapi.yaml`.

## Quy trình một phiên bàn plan

1. **Xác định câu hỏi** của phiên (ví dụ «danh sách việc trước go-live», «review runbook cutover»). Đọc `INLA-S/document/golive/README.md` nếu đã có để biết trạng thái.
2. **Thu thập sự thật:** đọc nguồn của các vai liên quan (mục «Nguồn» trong skill vai). Ghi rõ đã kiểm gì, chưa kiểm được gì.
3. **Lượt ý kiến theo vai:** mỗi vai liên quan nêu phát hiện, rủi ro, việc cần làm, câu hỏi. Vai được phép phản biện nhau (ví dụ Ops phản đối mốc PM đặt vì thiếu thời gian diễn tập rollback).
4. **Tổng hợp:** gộp thành phương án/đề xuất; liệt kê điều cần user hoặc INLA quyết.
5. **Viết tài liệu** vào đúng file trong `golive/` khi user yêu cầu hoặc đồng ý; nháp ghi trạng thái «nháp». Trong chat chỉ nêu tóm tắt và đường dẫn file.
6. **Cập nhật** `03-raid-log.md`, `04-decision-log.md`, `README.md` khi có rủi ro mới, quyết định mới.
7. **Commit** theo `CLAUDE.md` (tài liệu: không có lệnh kiểm tự động, nói rõ điều đó). Tài liệu dành cho người ngoài (INLA) có thể đăng artifact khi user muốn chia sẻ.

## Định dạng chung

- Mỗi tài liệu mở đầu bằng: mục đích, người đọc, trạng thái, ngày cập nhật, người duyệt.
- Bảng việc: `ID | Việc | Vai/người | Phụ thuộc | Ước lượng | Hạn | Trạng thái | Bằng chứng xong`.
- Rủi ro: `ID | Mô tả | Khả năng (C/T/TB) | Ảnh hưởng (C/T/TB) | Biện pháp | Chủ | Hạn | Trạng thái`.
- Ngày tuyệt đối (`dd/mm/yyyy`), không viết «tuần sau».
