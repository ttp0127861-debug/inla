# QUO — Nút in form (PDF)

Dùng chung cho form Sales ([QUO-05](../05/validations.md)), form QA và form R&D ([QUO-06/07](../06/validations.md)). Thay tính năng in cũ (cột «In» theo SKU, `window.print()`, CSS `@media print`), đã bỏ hoàn toàn. Không kết nối máy in: nút tải về một file PDF.

## Hành vi

- Nút icon máy in ở **đầu mỗi form**, canh phải, ngang hàng tiêu đề form. `aria-label` và tooltip: «In form Sales» / «In form QA» / «In form R&D»; `data-testid` `print-form-sales` / `print-form-qa` / `print-form-rnd`. Code: `PrintFormButton.tsx` (cùng `FormHeaderRow`), `canPrintForm.ts`, `lib/downloadUrl.ts`, `printQuotationForm` trong `api/quotations.ts`.
- Bấm → `POST /quotations/{code}/print` body `{ "form": "sales" | "qa" | "rnd" }` → `200 { url, fileName }`. `url` là presigned GET (S3, `Content-Disposition: attachment`). Frontend tạo `<a>` ẩn (`href=url`, `download=fileName`, `rel="noopener"`), click rồi gỡ; trình duyệt tự tải file, không đổi trang. Backend trả URL khi file đã có trên S3 (file-generator chạy đồng bộ), nên không polling, không retry; bấm lần đầu có thể mất 1–3 giây. Key file là hash của (template + nội dung template/logo + dữ liệu), bấm lại cùng nội dung dùng lại file cũ (giờ in là giờ của lần sinh đầu).
- Đang gọi API: nút khóa và hiện spinner thay icon (`aria-busy`), bấm đúp chỉ gọi một lần.
- Lỗi (403, 404, 409, 400, 500, mất mạng): toast lỗi, nội dung từ `quotationsErrorMessage` (403 «Bạn không có quyền thực hiện thao tác này.», 404 «Không tìm thấy báo giá.», 409 lấy `error.message` của backend, lỗi khác theo bảng chung). Không tải file; nút mở khóa để bấm lại.

## Điều kiện hiện nút (`canPrintForm(form, workflowStatus)`)

Nút **ẩn hẳn** khi không đủ điều kiện (không tắt mờ). Frontend không thêm luật theo role: quyền xem tab do route guard, quyền in do backend (403).

| Form | Hiện khi `workflowStatus` ∈ | Ẩn khi |
|------|-----------------------------|--------|
| Sales | `qa_rnd_review`, `executor_consolidation`, `approved`, `rejected`, `closed` | `draft`, `cancelled` |
| QA | `executor_consolidation`, `approved`, `rejected`, `closed` | `draft`, `qa_rnd_review`, `cancelled` |
| R&D | `executor_consolidation`, `approved`, `rejected`, `closed` | `draft`, `qa_rnd_review`, `cancelled` |

## PDF do backend sinh (template quyết định, frontend không can thiệp)

| Form | Template | Tiêu đề tài liệu | Hướng giấy |
|------|----------|------------------|------------|
| Sales | `BM02-QT01-BH` | YÊU CẦU BÁO GIÁ | ngang |
| QA | `FORM-QA` | QUY ĐỊNH TIÊU CHUẨN KỸ THUẬT | ngang |
| R&D | `BM03-QT02-LTM` | QUY ĐỊNH PHƯƠNG ÁN SẢN XUẤT CHUẨN | đứng |

Tên file lấy từ `fileName` backend trả về.

Form R&D (PASX): header gồm logo, tên công ty, «Mã tài liệu: BM03-QT02-LTM»; dưới «Mã báo giá» có dòng «Khách hàng: <tên>» (lấy từ `customerName` trong dữ liệu in); cuối trang có 4 cột chữ ký SẢN XUẤT, PHÒNG R&D, PHÒNG QA, BGĐ (mỗi cột: «(Ký, ghi rõ họ tên)», khoảng trống ký, đường kẻ, «Họ tên: …»).
