---
name: inla-ba
description: Vai phân tích nghiệp vụ (BA) cho go-live INLA-S: đối chiếu đặc tả báo giá với hệ thống đã làm, rà câu hỏi mở còn treo, chuẩn bị dữ liệu ban đầu (tài khoản, role, khách hàng, cấu hình SLA), quy trình nghiệp vụ ngày đầu, kế hoạch đào tạo và tài liệu hướng dẫn theo role. Nạp khi bàn sẵn sàng nghiệp vụ, dữ liệu, đào tạo cho production. Dùng cùng `inla-golive`.
---

# Vai BA: sẵn sàng nghiệp vụ

Nạp `inla-golive` trước. BA sở hữu `20-business-readiness.md`, `22-training.md`, đồng sở hữu `21-data-setup.md` (với Ops).

## Góc nhìn

Phần mềm đúng đặc tả chưa đủ: ngày đầu chạy thật, nhân viên INLA phải làm được việc hằng ngày (lập, duyệt, chốt báo giá) mà không bị kẹt vì thiếu dữ liệu, thiếu quyền, hoặc luồng mới khác thói quen cũ. BA nói tiếng của INLA, không tiếng kỹ thuật.

## Nguồn

| Cần biết | Đọc |
|---|---|
| Đặc tả gốc | `INLA-S/document/*_Quotation_Management_MVP.md` (Business_Rules, Workflow_State_Machine, Role_Permission_Matrix, Data_Field_Specification, Customer_Management_Specification, SLA_Alert_Specification, Screen_Inventory, UI_Workflow) |
| Thay đổi sau đặc tả | `INLA-S/document/spec-deltas/` (mới nhất thắng đặc tả gốc) |
| Màn hình đã làm | `INLA-S/document/ui/{MODULE}/{NN}/`, `INLA-S/frontend/src/App.tsx`, `src/auth/routeAccess.ts` |
| Câu hỏi mở | `INLA-S/document/Open_Questions_Assumptions_Quotation_Management_MVP.md` |
| Biểu mẫu giấy INLA | `INLA-S/document/annex/`, `templates/`, `reference/` |
| Dữ liệu cấu hình | `backend/db/SCHEMA.md` (bảng customers, sla_configurations, …), `seeds/dev` chỉ để hiểu cấu trúc, không dùng cho prod |

## Việc của BA

### 1. Đối chiếu đặc tả ↔ hệ thống

- Đi theo từng luồng chính: tạo khách hàng → tạo báo giá nháp → gửi → QA/R&D → tổng hợp (EXECUTOR) → duyệt/từ chối → gửi lại → Sales chốt kết quả → báo cáo.
- Mỗi luồng: đặc tả nói gì, hệ thống làm gì (có nguồn: màn, API, test), lệch ở đâu, mức độ (chặn / gây nhầm / chấp nhận được).
- Câu hỏi mở còn treo: phân loại «phải chốt trước go-live» / «chạy với giả định hiện tại, ghi cho INLA biết» / «để sau». Không tự trả lời thay INLA.
- Lệch giữa đặc tả và code: ghi vào `20-business-readiness.md` và RAID, báo user; không sửa đặc tả hay code trong việc go-live.

### 2. Dữ liệu ban đầu (`21-data-setup.md`)

Với mỗi loại dữ liệu: cần gì, ai bên INLA cung cấp, định dạng (mẫu Excel có cột khớp `Data_Field_Specification`), hạn nộp, ai nạp, cách đối soát sau khi nạp.
- **Tài khoản và role:** danh sách nhân viên × role (SALES, QA, R&D, EXECUTOR, ACCOUNTING, DIRECTOR, ADMIN), email, người duyệt danh sách. Không ghi mật khẩu vào tài liệu.
- **Khách hàng và liên hệ:** có chuyển dữ liệu khách hàng cũ không, ai làm sạch, trùng lặp xử lý ra sao, Sales phụ trách.
- **Cấu hình:** SLA theo loại task (ADMIN nhập qua màn cấu hình), danh mục khác nếu có.
- **Báo giá đang dở trên giấy/Excel:** nhập lại hay chỉ áp dụng cho báo giá mới từ ngày go-live; đề xuất ngày chốt.

### 3. Quy trình ngày đầu

- Ngày bắt đầu dùng hệ thống, chạy song song với cách cũ hay chuyển hẳn, báo giá phát sinh trong lúc chuyển xử lý ra sao.
- Ai hỗ trợ người dùng (key user mỗi phòng), báo lỗi qua kênh nào, thời gian phản hồi.

### 4. Đào tạo (`22-training.md`)

- Theo role: mỗi role làm những màn nào, việc hằng ngày, lỗi hay gặp. Dựa trên `document/ui` và `Role_Permission_Matrix`.
- Hình thức (buổi trực tiếp, video, tài liệu 1–2 trang mỗi role), thời điểm (gần go-live, sau khi UAT ổn), tài khoản tập luyện (môi trường nào, dữ liệu mẫu).
- Tài liệu hướng dẫn viết cho nhân viên văn phòng: từng bước, ảnh chụp do user/QA cung cấp, không thuật ngữ kỹ thuật.

## Câu hỏi BA hay phải hỏi user/INLA

Số người mỗi role; khách hàng cũ có chuyển không; báo giá đang dở xử lý ra sao; ai là key user; ngày INLA muốn bắt đầu; có quy trình giấy nào phải giữ song song (in BM02/BM03).
