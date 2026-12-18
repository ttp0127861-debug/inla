# Spec delta — Clone báo giá copy file đính kèm theo bước

| | |
|--|--|
| **Ngày** | 2026-12-18 |
| **Phạm vi** | `POST /quotations/{code}/clone` (Sales clone nháp, ADMIN clone theo bước), Lambda `s3` (action nội bộ `copyQuotationObjects`), popup «Sao chép báo giá» |
| **Thay** | CLN-007 / CLN-008 «Clone không copy attachment, `copyAttachmentIds` bị từ chối 400» trong [2026-11-16 quotation-header §4, cập nhật 2026-12-17](2026-11-16-quotation-header.md) và Business Rules mục 7 |

## 1. Nguyên tắc

File của bước nào đi theo đúng bước đó. Người dùng không chọn từng file.

| Clone | File đi theo |
|--|--|
| Sales clone nháp của mình | file Sales |
| ADMIN, bước `sales_draft` hoặc `sales_submitted` | file Sales |
| ADMIN, bước `qa_rnd` | file Sales + file R&D |
| ADMIN, bước `executor` | file Sales + file R&D + file EXECUTOR |

QA không có file. Chỉ file còn sống (chưa xóa mềm); nguồn không bị đổi.

## 2. Mỗi file được copy

- Là attachment mới của báo giá đích: cùng dòng, section, tên file, loại và dung lượng. Object S3 mới nằm dưới `quotations/{mã mới}/{dòng}/{section}/{tên file}`.
- Người upload (`uploadedBy`) là người clone.
- Không lưu tham chiếu tới attachment nguồn và UI không hiển thị (đã chốt OQ-ATT-05).
- Không ghi `quotation_cycle_attachments` (bảng đó chỉ ghi lúc R&D hoàn thành một chu kỳ).

## 3. Lỗi

- Copy object S3 trước, ghi DB sau. S3 lỗi (hoặc Lambda `s3` không gọi được) thì cả clone bị hủy: 500, không tạo báo giá.
- DB lỗi sau khi S3 đã copy: có object không ai dùng dưới `quotations/{mã mới}/`. Backend ghi log mã mới để dọn tay.

## 4. API

- `copyAttachmentIds` bỏ khỏi request body. Client cũ còn gửi thì bị bỏ qua (không 400).
- Response và mã lỗi khác giữ nguyên, thêm 500 khi copy file lỗi.

## 5. Giao diện

Không thêm chỗ chọn file. Mô tả trong popup đổi từ «tệp đính kèm không được sao chép» sang nói rằng tệp đính kèm được sao chép theo bước.
