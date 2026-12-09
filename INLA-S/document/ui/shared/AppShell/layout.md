# App shell — Layout chung (INLA-S)

Mô tả khung UI bọc hầu hết màn sau đăng nhập. **Ground truth:** `frontend/src/components/ui/AppShell.tsx`, `Sidebar.tsx`, `Header.tsx`, `App.tsx`.

## Khi nào có App shell

| Có shell | Không shell |
|----------|-------------|
| Route con của `Route element={<AppShell />}` sau `RequireAuth` + `RequirePath` | `/` (login), `/forgot`, `/reset`, `/session-expired`, `/login-required` |

`ToastHost` gắn ở root `App` — **ngoài** shell, toast phủ toàn viewport.

## Cấu trúc tổng thể

```text
┌─────────────────────────────────────────────────────────────────┐
│  h-screen, flex row, bg --color-surface-background               │
│  overflow hidden (viewport cố định, scroll trong main/sidebar)  │
├──────────────┬──────────────────────────────────────────────────┤
│  SIDEBAR     │  Cột phải: flex col, flex-1, min-w-0             │
│  z-20        │  ┌─────────────────────────────────────────────┐ │
│  print-hide  │  │ HEADER (shrink-0, print-hide, z-220)         │ │
│  w=240px     │  │ h=64px, border-bottom, bg white               │ │
│              │  └─────────────────────────────────────────────┘ │
│              │  ┌─────────────────────────────────────────────┐ │
│              │  │ MAIN (flex-1, overflow-y auto)               │ │
│              │  │ px-4 py-6 md:px-8 md:py-8                    │ │
│              │  │ <Outlet /> = nội dung từng màn               │ │
│              │  └─────────────────────────────────────────────┘ │
└──────────────┴──────────────────────────────────────────────────┘
```

**Mermaid (tương đương):**

```mermaid
flowchart LR
  subgraph shell["AppShell"]
    S[Sidebar]
    subgraph right["Cột nội dung"]
      H[Header]
      M["main — Outlet"]
    end
  end
  S --- H
  H --- M
```

## Mobile (< `md`, 768px)

- Sidebar tĩnh ẩn (`hidden md:block`). Header có nút hamburger `☰` (`md:hidden`, `aria-label="Mở menu"`, `aria-expanded`, `aria-controls="app-nav-drawer"`, vùng bấm 40px).
- Bấm nút → drawer `fixed inset-0 z-[1200]` (`role="dialog"`, `aria-modal`) chứa `Sidebar`, nền mờ `--color-scrim-drawer`. Phủ lên header. Focus vào drawer khi mở, trả về nút menu khi đóng.
- Đóng: Esc, bấm nền, bấm một mục menu (`onNavigate`), hoặc đổi `pathname`.
- Header `px-4` (từ `md` `px-6`); breadcrumb `truncate`; badge vai trò và tên người dùng ẩn dưới `sm`, tên `max-w-40 truncate`.
- Main `px-4 py-6` (từ `md` `px-8 py-8`). Mục con Quản trị `min-h-10` (từ `md` `min-h-9`).
- Tự động: `AppShell.test.tsx`. Kiểm tay 390×844 / 1440×900 (jsdom không có breakpoint CSS).

## Design tokens liên quan

| Token | Giá trị | Dùng cho |
|-------|---------|----------|
| `--sidebar-width` | `240px` | Chiều rộng sidebar; một số drawer/overlay chừa `left: sidebar-width` |
| `--header-height` | `64px` | Chiều cao header |
| `--color-surface-background` | (tokens.css) | Nền vùng ngoài / hover nav |
| `--color-border` | | Viền sidebar, header, admin subnav |
| `--color-nav-active` | | Nền item nav đang active |
| `--radius-md` | | Bo góc link nav, profile |

File: `frontend/src/styles/tokens.css`.

---

## Sidebar (`Sidebar.tsx`)

### Vị trí & kích thước

- `<aside>`: `h-full`, `w-[var(--sidebar-width)]`, `shrink-0`, nền trắng, `border-r`, `overflow-y-auto`.
- Padding: `px-4 pt-5 pb-6`, cột `items-center gap-2` (logo + nav full width trong nav).

### Logo

- Component `Logo`: ảnh La Print `157×70`, link ra website La Print (mặc định).
- Đặt trên cùng sidebar, trước `nav`.

### Điều hướng

- `aria-label="Điều hướng chính"`.
- Danh sách **mẫu** (lọc theo role — xem bảng dưới):

| id section | Label UI | Route | Ghi chú |
|------------|----------|-------|---------|
| `overview` | Tổng quan | `homeFor(groups)` — dashboard theo role | `NavLink` `end: true` |
| `quotations` | Báo giá | `/quotations` | prefix match (`end: false`) |
| `tasks` | Công việc | `/tasks` | SALES, QA, R&D, EXECUTOR |
| `customers` | Khách hàng | `/customers` | |
| `reports` | Báo cáo | `/reports` | |
| `admin` | Quản trị (nhóm) | — | Accordion + 2 con |

**Con nhóm Quản trị:**

| Label | Route |
|-------|-------|
| Quản lý người dùng | `/admin` |
| Cấu hình SLA | `/admin/sla` |

Lọc: `sectionsFor(role)` trong `auth/cognito.ts` — chỉ giữ item có `id` trong danh sách section của role.

| Role (primary) | Sections hiện trên sidebar |
|----------------|----------------------------|
| ADMIN | overview, quotations, customers, reports, admin |
| DIRECTOR | overview, reports |
| EXECUTOR | overview, tasks, reports |
| SALES | overview, tasks, customers |
| QA, R&D | overview, tasks |
| ACCOUNTING | overview, reports |

«Công việc» (`tasks`, route `/tasks`) chỉ có ở SALES, QA, R&D, EXECUTOR; ADMIN, ACCOUNTING, DIRECTOR không có menu và không mở được route (`routeAccess.ts`). Màn này đọc `GET /tasks` (task inbox của role), mỗi lần một trang 20 dòng, giữ nguyên thứ tự API trả về; cuộn tới đáy danh sách mới gọi trang kế. SALES có thêm bộ lọc SLA (Tất cả / Quá hạn / Gần đến hạn / Trong hạn), đổi bộ lọc thì tải lại từ trang 1. Dòng nháp của SALES (task `sales_draft`): Công đoạn «Soạn nháp», Hạn xử lý và Cảnh báo SLA «—», mở `/quotations/{code}/edit`. Phạm vi dữ liệu theo role: [spec-deltas/2026-12-08-task-inbox-by-role.md](../../../spec-deltas/2026-12-08-task-inbox-by-role.md).

Role lấy từ `user.role` (đã resolve từ Cognito groups).

### Trạng thái link (`NavLink`)

- Chiều cao hàng: `h-11`, icon SVG `20×20`, `text-sm`, `gap-3`, `rounded-[var(--radius-md)]`, `px-3`.
- **Active:** nền `--color-nav-active`, chữ semibold brand primary; thanh dọc `w-1 h-7` brand primary `absolute` bên trái.
- **Inactive:** muted; hover nền surface + chữ strong.
- Focus: ring `rgba(99,53,23,0.25)` 3px.

### Nhóm Admin (accordion)

- Nút mở/đóng: `aria-expanded`, caret `▸` / `▾`.
- Khi mở: subnav `ml-2 pl-2 border-l`, link con `min-h-9`.
- Auto mở nếu pathname khớp con admin (`adminChildIsActive` — SLA tách logic khỏi `/admin/users`).

---

## Header (`Header.tsx`)

- `h-[var(--header-height)]`, `flex`, `justify-between`, `items-center`, nền trắng, `border-b-[0.84px]`, `px-6`.
- **Trái:** một dòng breadcrumb text `text-sm` muted — cố định tiền tố  
  `Hệ thống quản lý báo giá thùng carton INLA-S / {crumb}`  
  `crumb` do `AppShell.crumbFor(pathname)`:

| Path prefix | `crumb` |
|-------------|---------|
| `/admin` | Quản trị |
| `/reports` | Báo cáo |
| `/customers` | Khách hàng |
| `/tasks` | Công việc |
| `/quotations` | Báo giá |
| *(còn lại trong shell, vd. `/dashboard`)* | Tổng quan |

Không có breadcrumb đa cấp / link từng segment — chỉ **một nhãn** theo prefix.

- **Phải** (`gap-4`):
  1. Badge role — `roleDisplayLabel(role)`, nền `#f5ebe6`, brand primary.
  2. Link **profile** → `/profile`: avatar tròn `size-9`, initials, tên, chevron.
  3. Nút **Đăng xuất** — border, icon logout, gọi `signOut`.

---

## Main (`AppShell` — vùng nội dung)

- `<main>`: `flex-1`, `min-h-0`, `min-w-0`, `overflow-x-clip`, `overflow-y-auto` — **scroll dọc ở đây**, không scroll cả window.
- Padding nội dung màn: **`px-4 py-6 pb-6`**, từ `md:` **`px-8 py-8`**.
- Tab báo giá (`sticky -top-8`) kéo lên đúng bằng `py-8` để khi cuộn không còn khe giữa header và tab — form SKU không lọt vào dải đó.
- BM02 sticky `top` (thead, summary, thanh cuộn ngang) tính trong scrollport của `main`: chiều cao tab cộng `top` của tab. Không dùng tọa độ viewport (`main.top + chiều cao tab`) làm `top` — dòng summary đang mở sẽ freeze thấp hơn tab đúng bằng chiều cao header.
- Render `<Outlet />` — mỗi page (QUO-01, CUS-01, dashboard, …) chỉ định nghĩa phần **bên trong** `main`.

**Quy ước màn con:** không lặp sidebar/header; dùng `PageTitle`, `Card`, `DataTable`, modal overlay full viewport (vẫn nằm trong `main` DOM tree trừ khi `fixed` toàn màn).

---

## Z-index & in ấn

| Vùng | z-index | Ghi chú |
|------|---------|---------|
| Drawer mobile | `z-[1200]` | Chỉ dưới `md`, phủ cả header |
| Sidebar wrapper | `z-20` | Nổi trên cột nội dung `z-0` |
| Cột nội dung | `z-0` | Bọc header + `main` |
| Header | `z-[220]` | Nền trắng. Nổi trên sticky trong `main` (BM02 ≤ 90, tab quote 200) để form SKU không đè header khi cuộn |
| `main` | không đặt | Không tạo stacking context (`z-0` đã bỏ) để overlay `z-[1200]` vẫn phủ header |
| Sidebar + Header | class `print-hide` | Ẩn khi in (nếu có CSS print tương ứng) |

Dialog/drawer full-screen dùng `z-[1200]` (`OVERLAY_BACKDROP_CLASS`, hoặc cùng mức trên dialog khách hàng / xóa nháp) để phủ header. Drawer quote có thể `left: var(--sidebar-width)` để không che sidebar.

---

## Liên kết tài liệu màn

Mô tả **chỉ phần trong `main`** của từng Screen ID: `document/ui/{MODULE}/{NN}/layout.md` (vd. [QUO-01 layout](../../QUO/01/layout.md)).

## File code tham chiếu

| Thành phần | Path |
|------------|------|
| Shell | `frontend/src/components/ui/AppShell.tsx` |
| Sidebar | `frontend/src/components/ui/Sidebar.tsx` |
| Header | `frontend/src/components/ui/Header.tsx` |
| Gắn route | `frontend/src/App.tsx` (`RequireAuth` → `RequirePath` → `AppShell`) |
| Section nav | `frontend/src/auth/cognito.ts` (`sectionsFor`, `homeFor`) |