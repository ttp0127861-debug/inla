---
name: inla-screen-ui-spec
description: Screen spec from INLA-S/document/ui + code (routes, fields, validation). Use for mô tả màn hình, screen spec, or a screen ID (AUTH-, DASH-, QUO-, CUS-, TASK-, RPT-, ADM-, SHR-).
---

# INLA-S — Mô tả màn hình (UI spec + code)

## Đường dẫn cố định

| Nguồn | Path (từ repo `INLA/`) |
|-------|----------------------|
| **App shell (chung)** | `INLA-S/document/ui/shared/AppShell/layout.md` |
| **Per-screen docs** | `INLA-S/document/ui/{MODULE}/{NN}/` |
| Screen inventory (ID, route, priority) | `INLA-S/document/Screen_Inventory_Quotation_Management_MVP.md` |
| UI workflow | `INLA-S/document/UI_Workflow_Quotation_Management_MVP.md` |
| Domain specs | `INLA-S/document/*_Specification_*.md`, `Customer_Management_Specification_*.md` |
| Deltas (override UI) | `INLA-S/document/spec-deltas/*.md` |
| Field annex | `INLA-S/document/annex/*-field-map.md` |
| Frontend routes / IDs | `INLA-S/frontend/docs/screens.md`, `INLA-S/frontend/src/App.tsx` |

Từ root project `INLA/`: **`INLA-S/document/ui/`**

## Khi nào chạy workflow này

Trigger (VI/EN): *mô tả màn hình*, *viết spec UI*, *cập nhật tài liệu màn hình*, *screen description*, *document ui*, hoặc user nêu **Screen ID** / tên màn (vd. *Quản lý khách hàng*, *CUS-01*).

## Workflow (bắt buộc)

```text
- [ ] 1. Xác định Screen ID + tên + module
- [ ] 2. Tìm file trong document/ui/
- [ ] 3. Đọc baseline + spec-deltas liên quan
- [ ] 4. Trace code (route → page → validation → API)
- [ ] 5. So sánh spec ↔ code; ghi gap
- [ ] 6. Xuất mô tả theo template
```

### Bước 1 — Resolve màn hình

1. Nếu user cho **Screen ID** → dùng trực tiếp.
2. Nếu user cho **route** (vd. `/customers`) → đọc `spec-deltas` và `App.tsx`, hoặc grep inventory: `rg "CUS-01|/customers" INLA-S/document`.
3. Nếu user cho **tên tiếng Việt** → grep `Screen_Inventory_Quotation_Management_MVP.md` theo tên.
4. Ghi **module prefix**: AUTH, DASH, QUO, TASK, CUS, HIS, RPT, ADM, SHR.

### Bước 2 — Tìm thư mục `document/ui/`

Quy ước (xem `INLA-S/document/ui/README.md`):

**Screen ID** `QUO-01` → thư mục **`INLA-S/document/ui/QUO/01/`** (module + số 2 chữ số).

| File trong thư mục màn | Nội dung |
|------------------------|----------|
| `layout.md` | (tùy chọn) Bố cục trong `main`; chrome → `shared/AppShell/layout.md` |
| `screens.md` | **Entry** — controls, bảng, states, API tóm tắt | 
| `buttons.md` | Nút, link, modal actions |
| `validations.md` | Client/API, enum, phân quyền |
| `README.md` | (tùy chọn) index + link các file con |
| `*.md` khác | Thêm khi cần (fields, modals, …) |

**Resolve path:**

```bash
# QUO-01 → INLA-S/document/ui/QUO/01/
ls INLA-S/document/ui/QUO/01/
rg -l "QUO-01" INLA-S/document/ui/
```

1. Đọc `shared/AppShell/layout.md` — không lặp sidebar/header trong từng màn; đọc `layout.md` màn nếu có.
2. Đọc `screens.md` (và `README.md` nếu có) — chỉ nội dung riêng màn + link shell.
3. Đọc thêm `buttons.md`, `validations.md`, … theo scope prompt.
4. Chưa có thư mục → đề xuất đường dẫn `document/ui/{MODULE}/{NN}/` (tối thiểu `screens.md`) để **user tự tạo** — agent không ghi `document/`.

### Bước 3 — Đọc spec nền

1. Mục tương ứng trong **Screen_Inventory** (loại Page/Modal, role, priority MUST/SHOULD).
2. **spec-deltas** có ID hoặc route (vd. `2026-11-08-customer-ui-mvp.md` cho CUS-*).
3. **Domain spec** (customer → `Customer_Management_Specification_*.md`; quotation → Business Rules + annex BM02/BM03).
4. **Role_Permission_Matrix** nếu liên quan visibility/action.

### Bước 4 — Trace code (implementation = ground truth cho UI hiện tại)

| Layer | Where to look |
|-------|----------------|
| Routes / guards | `INLA-S/frontend/src/App.tsx`, `src/auth/cognito.ts` |
| Page UI | `INLA-S/frontend/src/pages/<domain>/` |
| Shared UI | `INLA-S/frontend/src/components/ui/` |
| Validation | `*Validation*.ts`, `*FormShared*.ts`, `src/lib/` |
| API client | `INLA-S/frontend/src/api/*.ts` |
| Backend rules | `INLA-S/backend/<service>/openapi.yaml`, handlers |

**Map nhanh domain → folder** (chi tiết: [references/screen-code-map.md](references/screen-code-map.md)):

- CUS → `frontend/src/pages/customer/`
- QUO → `frontend/src/pages/quotation/`
- AUTH → `frontend/src/pages/auth/`
- DASH → `frontend/src/pages/dashboard/`
- RPT → `frontend/src/pages/reports/`
- ADM → `frontend/src/pages/admin/`
- HIS → `frontend/src/pages/history/`
- SHR → `frontend/src/pages/shared/`

Đọc **toàn bộ** component page chính + module validation/helpers import trực tiếp. Với form: liệt kê từng field từ JSX + hàm validate. Với bảng: cột từ column defs, filter state, empty/loading components.

### Bước 5 — Gap analysis

Trong output, luôn có mục **Khác biệt spec ↔ code** khi có delta hoặc inventory cũ hơn code.

## Template output (chat hoặc nội dung file `.md`)

```markdown
# {Screen ID} — {Tên màn hình}

| Thuộc tính | Giá trị |
|------------|---------|
| Screen ID | … |
| Loại | Page / Tab / Modal / State |
| Route(s) | … |
| Role | … |
| Priority | MUST / SHOULD |
| Thư mục ui/ | `document/ui/{MODULE}/{NN}/` hoặc *(chưa có)* |
| File đã đọc | `screens.md`, `buttons.md`, … |
| Code chính | `frontend/src/pages/…` |

## Mục đích
…

## Layout & chrome
- App shell, breadcrumb, title, primary CTA
- Sections / tabs / collapsible

## Danh sách control (chi tiết)

### {Nhóm: Filter bar | Form | Table | Modal | …}

| # | Label UI | Control | Binding/state | Giá trị / options | Bắt buộc | Validation (client) | Validation (API/DB) | Ghi chú UX |
|---|----------|---------|---------------|-------------------|----------|---------------------|---------------------|------------|
| 1 | … | text/select/… | … | … | … | … | … | … |

## Hành động & luồng
| Action | Nút/Link | Điều kiện hiển thị | Kết quả / điều hướng |
|--------|----------|---------------------|----------------------|

## Trạng thái UI
- Loading, empty, error, unauthorized, conflict — copy hiển thị nếu có

## Phân quyền
Theo role matrix + `canAccessPath` / API 403

## API liên quan
Method, path, query/body fields used on screen

## Khác biệt spec ↔ code
- …

## Nguồn đã đọc
- …
```

## Ghi file `document/ui/`

`document/` là tài liệu chung — **chỉ user sửa tay**; mọi agent chỉ đọc.

Khi user yêu cầu **lưu** / **cập nhật tài liệu**:

- **Không ghi file.** Output đầy đủ trong chat, chia theo file đích: `INLA-S/document/ui/{MODULE}/{NN}/screens.md`, `buttons.md`, `validations.md`, … kèm dòng cần thêm vào `document/ui/README.md` (index).
- Nhắc user tự lưu các file đó.

## Thêm chi tiết

- Tra cứu module ↔ paths: [references/screen-code-map.md](references/screen-code-map.md)
- Tra cứu index file ui (cập nhật khi thêm màn): [references/ui-folder-index.md](references/ui-folder-index.md)
- Cấu trúc thư mục màn: [references/screen-folder-layout.md](references/screen-folder-layout.md)