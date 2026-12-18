# INLA-S — Tài liệu nghiệp vụ (Markdown)

**Source of truth:** các file `*.md` ở thư mục gốc `document/` (đã chuyển từ Word, 2026-11-06).

## Per-screen UI (`ui/`)

Mô tả chi tiết từng màn (field, validation, UX): **[ui/README.md](ui/README.md)**. Agents dùng skill `frontend-screen-ui-spec` khi user yêu cầu viết/cập nhật mô tả màn hình.

## Baseline spec

| File | Mô tả |
|------|--------|
| [Requirement_Summary_Quotation_Management_MVP.md](Requirement_Summary_Quotation_Management_MVP.md) | Tóm tắt MVP |
| [MVP_Feature_List_Quotation_Management.md](MVP_Feature_List_Quotation_Management.md) | Feature list |
| [Data_Field_Specification_Quotation_Management_MVP.md](Data_Field_Specification_Quotation_Management_MVP.md) | Field SAL/QA/RND/EXC/… |
| [Business_Rules_Quotation_Management_MVP.md](Business_Rules_Quotation_Management_MVP.md) | Business rules |
| [Workflow_State_Machine_Quotation_Management_MVP.md](Workflow_State_Machine_Quotation_Management_MVP.md) | State machine |
| [Role_Permission_Matrix_Quotation_Management_MVP.md](Role_Permission_Matrix_Quotation_Management_MVP.md) | Phân quyền |
| [Screen_Inventory_Quotation_Management_MVP.md](Screen_Inventory_Quotation_Management_MVP.md) | Màn hình |
| [UI_Workflow_Quotation_Management_MVP.md](UI_Workflow_Quotation_Management_MVP.md) | UI workflow |
| [SLA_Alert_Specification_Quotation_Management_MVP.md](SLA_Alert_Specification_Quotation_Management_MVP.md) | SLA |
| [Customer_Management_Specification_Quotation_Management_MVP.md](Customer_Management_Specification_Quotation_Management_MVP.md) | Customer |
| [Open_Questions_Assumptions_Quotation_Management_MVP.md](Open_Questions_Assumptions_Quotation_Management_MVP.md) | OQ / assumptions |

## Cập nhật chưa gộp vào baseline (apply thủ công hoặc PR riêng)

| Delta / Annex | Nội dung |
|---------------|----------|
| [spec-deltas/2026-11-06-BM03-qa-rnd-split.md](spec-deltas/2026-11-06-BM03-qa-rnd-split.md) | BM03, QA-09…15 (QA-12…15 đã bỏ ở `052`), RND-11, bỏ RND-03/04 |
| [spec-deltas/2026-11-06-PRICE-FORMAT-line-items.md](spec-deltas/2026-11-06-PRICE-FORMAT-line-items.md) | Line items, bỏ EXC-04, PRICE-FORMAT |
| [spec-deltas/2026-11-08-BM02-sales-request-form.md](spec-deltas/2026-11-08-BM02-sales-request-form.md) | Form Sales theo BM02-QT01-BH |
| [spec-deltas/2026-11-15-customer-contact-history.md](spec-deltas/2026-11-15-customer-contact-history.md) | Người liên hệ: cột, status 0/1, snapshot theo version |
| [spec-deltas/2026-11-15-customer-history.md](spec-deltas/2026-11-15-customer-history.md) | Khách hàng: cột, bỏ `updated_at`/`updated_by`, mỗi version tự chứa bản sao người liên hệ |
| [spec-deltas/2026-11-16-quotation-header.md](spec-deltas/2026-11-16-quotation-header.md) | Header báo giá: mã theo ngày, hai cặp khách/contact, bỏ `version`/`updated_at`/`updated_by`, snapshot header |
| [spec-deltas/2026-11-16-quotation-access.md](spec-deltas/2026-11-16-quotation-access.md) | Quyền xem/sửa/xóa/hủy báo giá; bỏ `executor_intake`; gửi xử lý vào `qa_rnd_review` |
| [spec-deltas/2026-12-01-remove-accounting-and-tab-access.md](spec-deltas/2026-12-01-remove-accounting-and-tab-access.md) | Bỏ bước Kế toán; EXECUTOR nhập giá cuối, VAT, điều khoản; nháp chỉ chủ sở hữu; mở mọi tab |
| [spec-deltas/2026-12-08-executor-consolidation.md](spec-deltas/2026-12-08-executor-consolidation.md) | Bước Tổng hợp: EXECUTOR duyệt/từ chối từng SKU, Hoàn thành → approved/rejected (không qua Giám đốc), bỏ giá trị báo giá cuối, Lưu không kiểm luật |
| [spec-deltas/2026-12-08-remove-director-accounting.md](spec-deltas/2026-12-08-remove-director-accounting.md) | Bỏ bước Giám đốc (`director_review`, QUO-10, SHR-04/05); xóa dữ liệu Kế toán; DIRECTOR / ACCOUNTING chỉ đọc (migration `055`) |
| [spec-deltas/2026-12-08-sla-configuration.md](spec-deltas/2026-12-08-sla-configuration.md) | Cấu hình SLA của Admin: 2 công đoạn, phiên bản có thời điểm hiệu lực, ngưỡng 50% cố định, lịch sử (migration `057`, `/sla-configurations`) |
| [spec-deltas/2026-12-08-attachment-sections.md](spec-deltas/2026-12-08-attachment-sections.md) | Chỉ SALES (`sales`) và R&D (`rnd`) tải tệp; section khác: presign get → 404, put/delete / confirm / xóa → 403 |
| [spec-deltas/2026-12-08-sales-closing.md](spec-deltas/2026-12-08-sales-closing.md) | Sales chốt kết quả (QUO-13): task `sales_closing` 24h/2h, won/lost theo SKU + giá bán thực tế, trạng thái `closed`, bỏ `sent_to_customer` và PATCH outcome (migration `058`/`059`) |
| [spec-deltas/2026-12-18-clone-attachments.md](spec-deltas/2026-12-18-clone-attachments.md) | Clone copy file đính kèm theo bước (Sales: file Sales; ADMIN: sales → + R&D → + EXECUTOR), copy S3 trước ghi DB, bỏ `copyAttachmentIds`; thay CLN-007/008 |
| [annex/](annex/) | BM03, PRICE-FORMAT, **BM02-field-map** |
| [reference/BM02-QT01-BH/](reference/BM02-QT01-BH/) | Ảnh + catalog biểu mẫu khách YCBG |

Sau khi gộp delta vào file baseline tương ứng, có thể xóa hoặc archive mục trong `spec-deltas/`.

## Template khách hàng

[index templates/README.md](templates/README.md)

- [BM03-QT02-LTM](templates/BM03-QT02-LTM/) — R&D biên bản  
- [PRICE-FORMAT](templates/PRICE-FORMAT/) — EXECUTOR báo giá  

## Mô hình dữ liệu (tóm tắt sau BM03 + line items)

```text
quotation_line_items        → Sales + EXC price per dòng
quotation_line_items_qa     → QA theo dòng (Data Field Spec §4; `052`)
quotation_rnd_data          → R&D task (RND-01, 02, 11, 05, 06)
quotation_development_minutes → BM03 việc B
quotation_executor_consolidation → EXC-05, note, task (không EXC-04)
```

## Traceability code

- DB: [backend/db/repo/document-index.md](../backend/db/repo/document-index.md)
