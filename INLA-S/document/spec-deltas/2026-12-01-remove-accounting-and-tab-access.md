# Spec delta — Bỏ bước Kế toán, quyền xem tab và nháp

| | |
|--|--|
| **Ngày** | 2026-12-01 |
| **Phạm vi** | Workflow báo giá, form Tổng hợp, quyền xem nháp, quyền mở tab, mã báo giá |
| **Thay** | Mọi câu đưa Kế toán vào quy trình, cho ADMIN xem nháp, hoặc ẩn tab báo giá theo role |

## 1. Workflow

```text
draft → qa_rnd_review → executor_consolidation → director_review → approved / rejected
```

- `accounting_review` không còn là bước xử lý. Giá trị này giữ trong enum để đọc lịch sử.
- Vào mỗi bước, hệ thống tạo task của bước đó và bắt đầu tính SLA.
- Báo giá đang ở `accounting_review` được chuyển sang `director_review` (migration `046`).
- ACCOUNTING chỉ đọc: không có task, không có form. `/quotations/:code/accounting` và API ghi Kế toán bị bỏ.

## 2. Form Tổng hợp (EXECUTOR)

| Trường | Quy tắc |
|---|---|
| Giá trị báo giá cuối | EXECUTOR tự nhập, không âm. Bắt buộc khi hoàn thành. |
| Thuế VAT (%) | EXECUTOR nhập, mặc định 10. |
| Điều khoản thanh toán | EXECUTOR nhập, tùy chọn, tối đa 500 ký tự. |

Báo giá theo **đơn giá**. Không tính tổng từ đơn giá × số lượng. Số lượng là căn cứ để EXECUTOR đưa giá.

Trường «Điều chỉnh tài chính» và «Ghi chú kế toán» bỏ khỏi giao diện và API; dữ liệu cũ giữ trong `quotation_accounting_data`.

## 3. Quyền xem

- **Nháp:** chỉ SALES tạo ra báo giá đó. ADMIN không xem và không hủy được nháp. Người khác nhận 404.
- **Không phải nháp:** SALES xem báo giá của mình; QA, R&D, EXECUTOR, ACCOUNTING, DIRECTOR, ADMIN xem mọi báo giá.
- Ai mở được báo giá thì xem được **mọi tab**, kể cả SALES xem giá và dữ liệu phê duyệt.

## 4. Quyền sửa

| Form | Role |
|---|---|
| Nháp | SALES (chủ sở hữu) |
| QA | QA |
| R&D | R&D |
| Tổng hợp | EXECUTOR |
| Phê duyệt | DIRECTOR |

Role khai báo tại một nơi (`frontend/src/auth/routeAccess.ts`). Page chỉ thêm điều kiện bản ghi: trạng thái, task còn mở, chủ sở hữu. Không đủ điều kiện thì form chỉ đọc. Backend tự kiểm tra mọi API.

## 5. Khác

- Route `/quotations/:code/send` bỏ. Gửi xử lý thực hiện trên form Sales.
- Mã báo giá chỉ có dạng `QUO-YYMMDD-XXX-NNN`.
