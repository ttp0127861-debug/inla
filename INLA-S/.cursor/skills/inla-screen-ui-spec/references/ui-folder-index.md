# Index — `document/ui/`

Index chuẩn là bảng trong `document/ui/README.md` (user duy trì tay) — **đọc README để tra**, không duy trì bản index riêng ở đây. Dòng dưới chỉ là ví dụ định dạng.

| Path | Screen ID | Tên (VI) | Route |
|------|-----------|----------|-------|
| `QUO/01/` | QUO-01 | Danh sách báo giá | (route: cần kiểm tra trong `frontend/src/App.tsx`) |

## Cách resolve khi chưa có file

1. Grep Screen ID trong `Screen_Inventory_Quotation_Management_MVP.md`.
2. Grep route trong `frontend/src/App.tsx` và `spec-deltas/`.
3. Viết mô tả từ code; nếu user cần lưu → **xuất nội dung trong chat** theo file đích `document/ui/{MODULE}/{NN}/screens.md` (+ buttons/validations) và dòng index cho `document/ui/README.md`; user tự lưu — agent không ghi `document/`.
