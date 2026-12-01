# Index — `INLA-S/document/ui/`

Index chuẩn là bảng trong `INLA-S/document/ui/README.md` (user duy trì tay) — **đọc README để tra**, không duy trì bản index riêng ở đây. Dòng dưới chỉ là ví dụ định dạng.

| File | Screen ID | Tên (VI) | Route |
|------|-----------|----------|-------|
| `QUO/01/` | QUO-01 | Danh sách báo giá | (route: cần kiểm tra trong `INLA-S/frontend/src/App.tsx`) |

## Cách resolve khi chưa có file

1. Grep Screen ID trong `INLA-S/document/Screen_Inventory_Quotation_Management_MVP.md`.
2. Grep route trong `INLA-S/frontend/src/App.tsx` và `INLA-S/document/spec-deltas/`.
3. Viết mô tả từ code; nếu user cần lưu → **xuất nội dung trong chat** theo file đích `INLA-S/document/ui/{MODULE}/{NN}/screens.md` (+ buttons/validations) và dòng index cho `document/ui/README.md`; user tự lưu — agent không ghi `document/`.
