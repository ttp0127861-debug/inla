# QUO-06 — Validations & rules

| Thuộc tính | Giá trị |
|------------|---------|
| Screen ID | QUO-06 (QUO-07 R&D cùng tab) |
| Route | `/quotations/:code/qa` |
| Code | `QuotePages.tsx` (`QuoteQaPage` và subcomponent QA/R&D trong file) |

Lớp route trước khi render: [access-and-routing.md](../_shared/access-and-routing.md). Route `/qa` và `/rnd` chỉ QA và R&D. Shell chặn `draft` trước khi form render.

`isAdmin` / `hasRole` trong file là helper cục bộ — khác `quotationAccess.viewerHasRole`. Xem mục helper trong file route chung.

## Sửa, lưu, hoàn thành

| Rule | Nguồn trong file / lib |
|------|-------------------------|
| Sửa QA/R&D form | `canEditQaRndForm`: đúng role, `workflowStatus === "qa_rnd_review"`, task `qa_review` / `rnd_review` mở (`pending` / `in_progress`); **ADMIN không edit** |
| Field enable | `qaLineFormEditable` / `rndLineFormEditable` (server hỗ trợ persist hoặc per-line GET) |
| Lưu QA/R&D | `canPersistQa` / `Rnd`: role + API support + `validateQaLines` / `validateRndLines` (bục/nén/kết cấu giấy; R&D: pallet, phương án SX, …) |
| Hoàn thành task | `canComplete*`: trên + task `in_progress`; complete R&D có thể kèm development minutes |
| Thêm kết cấu giấy QA | Trong file: `canAdd` = QA, **không ADMIN** |
| Upload R&D (block QA tab) | `RndAttachmentBlock`: R&D, **không ADMIN** |
| Cache dòng | Đổi `code` quotation → clear sales/QA/RND cache; prune expand/dirty theo danh sách line |
