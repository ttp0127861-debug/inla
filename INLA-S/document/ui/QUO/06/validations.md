# QUO-06 — Validations & rules

| Thuộc tính | Giá trị |
|------------|---------|
| Screen ID | QUO-06 (QUO-07 R&D cùng tab) |
| Route | `/quotations/:code/qa` |
| Code | `QuotePages.tsx` (`QuoteQaPage` và subcomponent QA/R&D trong file) |

Lớp route trước khi render: [access-and-routing.md](../_shared/access-and-routing.md). Mọi người xem được báo giá đều mở được tab; chỉ QA và R&D sửa form của mình. Shell chặn `draft` trước khi form render.

Role sửa form: `canEditForm` (`routeAccess.ts`), gọi qua `quotationAccess.ts`.

## Sửa, lưu, hoàn thành

| Rule | Nguồn trong file / lib |
|------|-------------------------|
| Sửa QA/R&D form | `canEditQaRndForm`: đúng role và `workflowStatus === "qa_rnd_review"`; không xét task chung `qa_rnd_review` (`pending` / `in_progress` / `completed` đều sửa được); **ADMIN không edit** |
| Field enable | `qaLineFormEditable` / `rndLineFormEditable` (server hỗ trợ persist hoặc per-line GET) |
| Lưu QA/R&D | `canPersistQa` / `Rnd`: role + API support + `validateQaLines` / `validateRndLines` (bục/nén/kết cấu giấy; R&D: pallet, phương án SX, …) |
| Hoàn thành task | Chỉ R&D (`canCompleteRnd`): `canPersistRnd` (gồm `workflowStatus === "qa_rnd_review"`) **và** form QA hợp lệ (`validateQaLines`), kể cả khi form QA đang khóa với R&D; không xét task. Gọi complete task chung `qa_rnd_review` → `executor_consolidation`; có thể kèm development minutes. QA không có nút Hoàn thành |
| Thêm kết cấu giấy QA | Trong file: `canAdd` = QA, **không ADMIN** |
| Upload R&D (block QA tab) | `RndAttachmentBlock`: R&D, **không ADMIN** |
| Cache dòng | Đổi `code` quotation → clear sales/QA/RND cache; prune expand/dirty theo danh sách line |
