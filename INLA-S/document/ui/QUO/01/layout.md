# QUO-01 — Layout

Route: `/quotations` · Screen ID: QUO-01

## Khung chung (App shell)

Màn dùng **cùng layout** với các page trong `AppShell` sau đăng nhập. Chi tiết shell (sidebar, header, vùng `main`, token khoảng cách): [`document/ui/shared/AppShell/layout.md`](../../shared/AppShell/layout.md).

| Vùng | QUO-01 |
|------|--------|
| Sidebar | Chung `Sidebar.tsx` — mục **«Báo giá»** chỉ có trong `sectionsFor("ADMIN")`. Role khác không thấy menu. Khi ADMIN đang ở pathname bắt đầu `/quotations`, mục này active. |
| Header | Chung — breadcrumb segment **«Báo giá»** (`AppShell` / `crumbFor`). |
| Main | `<Outlet />` — chỉ phần dưới là nội dung riêng màn. |

Không tab con shell, không breadcrumb phụ trong `main`.

## Nội dung trong `main` (chỉ QUO-01)

Thứ tự **trên → dưới**, full width trong padding main của shell (`QuoteListPage`):

1. **PageTitle** — H1 «Danh sách báo giá»; aside bên phải: **Sao chép (Clone)** khi group có `ADMIN`, **+ Tạo báo giá mới** khi group có `SALES` — xem [buttons.md](buttons.md).
2. **Card filter** — một hàng: ô tìm + 3 select + **Lọc** / **Đặt lại** (`mb-4`).
3. **Notice lỗi** (nếu có) — trên bảng.
4. **DataTable** — bảng list (`min-w` scroll ngang trong main).
5. **Modal xóa nháp** — overlay toàn viewport (`z-40`), không đổi layout shell.

## Tham chiếu code

- Shell: `frontend/src/components/ui/AppShell.tsx`, `Sidebar.tsx`, `App.tsx` (`Route element={<AppShell />}`).
- Nội dung màn: `frontend/src/pages/quotation/QuotePages.tsx` (`QuoteListPage`).

Chi tiết field/cột: [screens.md](screens.md).