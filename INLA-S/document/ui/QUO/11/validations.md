# QUO-11 — Validations & rules

| Thuộc tính | Giá trị |
|------------|---------|
| Screen ID | QUO-11 |
| Route | `/quotations/:code/files` |
| Code | `QuotePages.tsx` (`QuoteFilesPage`) |

Lớp route trước khi render: [access-and-routing.md](../_shared/access-and-routing.md). Shell `canViewQuotationDetail` chặn draft và báo giá của sales khác trước khi tab render.

## Upload, xóa, list

- Upload/xóa: `user && !isAdmin(groups)` (mọi role non-admin đã đăng nhập).
- Phân vùng: QA chỉ `qa`, R&D chỉ `rnd`, còn lại full list; default theo `user.role`.
- Tối đa **`QUOTATION_ATTACHMENT_MAX_FILES` (5)** / phân vùng (`quotationAttachmentUpload`).
- List theo `currentCycleId`; bỏ attachment có `deletedAt`.
