---
name: frontend-architecture
description: Folder layout, routing, feature domains. Use when adding pages, routes, navigation or restructuring src/. Before planning or editing a screen, read its rules in document/ui (skill frontend-screen-ui-spec).
---

# INLA-S frontend architecture

## Trước plan hoặc sửa màn

Thêm, đổi route, hoặc sửa page: đọc `../document/ui/{MODULE}/{NN}/` của màn đó trước (skill `frontend-screen-ui-spec`). Chưa đọc thì chưa plan và chưa sửa code.

## Route access

Một cổng ở router (`RequirePath` trong `src/App.tsx`). Cổng đó không chứa rule của màn nào: nó chỉ gọi guard do chính route khai báo, rồi chuyển tới `/shared/forbidden` nếu guard trả `false`.

Mỗi route tự khai báo nhóm nào được mở URL đó. Điều kiện cần dữ liệu bản ghi (nháp, chủ sở hữu, task) nằm trong page của route đó. Nút hoặc link dẫn tới route dùng cùng khai báo, không viết một điều kiện thứ hai.

`canAccessPath` là ma trận path mà `RequirePath` đang gọi hôm nay. Không thêm nhánh path vào hàm đó cho route mới.

## Entry and app shell

| File | Role |
|------|------|
| `src/main.tsx` | React root, mounts `App` |
| `src/App.tsx` | All `Routes`, auth guards (`RequireAuth`, `RequirePath`, `RequireAdmin`), layout `AppShell` |
| `src/components/ui/AppShell.tsx` | Header + sidebar chrome |

## Domain map (`src/pages/`)

| Folder | Purpose |
|--------|---------|
| `auth/` | Login, reset password, session expired |
| `dashboard/` | Role-specific dashboards (ADMIN, DIRECTOR, EXECUTOR, SALES, QA, R&D) |
| `customer/` | List, detail, contacts, sales, quotes, validation shared modules |
| `quotation/` | Quote CRUD, line items (BM02), QA/R&D flows, consolidation |
| `reports/` | Business / dept / ops / resubmit reports + `useReportQuery` |
| `admin/` | Users, SLA config |
| `history/` | Tasks, SLA history |
| `shared/` | Forbidden, validation, toasts, generic outcome pages |

## Supporting layers

- `src/api/` — JSON HTTP wrappers per resource; shared `http.ts`
- `src/lib/` — pure helpers (pagination, labels, BM02 metadata, Vietnam provinces, …)
- `src/auth/` — Cognito + `AuthContext` + idle session + navigation on 401/403
- `docs/screens.md` — screen IDs and routes overview
- `docs/screen-map.md` — screen → route → entry files (skill `frontend-screen-map`)

## Adding a route (checklist)

1. Implement page component under the correct `src/pages/<domain>/` file (many routes are barrel-exported from `*Pages.tsx`).
2. Register route in `src/App.tsx` inside the appropriate layout/`Require*` wrappers.
3. Declare that route's URL guard (which groups may open it) on the route. `RequirePath` only runs that guard. Record-level checks stay in the route's page. A button or link to the route, including the sidebar, uses the same declaration. Do not add a path branch to `canAccessPath`.
3a. Update `docs/screen-map.md` (skill [frontend-screen-map](../frontend-screen-map/SKILL.md)) — also when renaming/moving/deleting a route or page.
4. Run `npm test` (when the script exists — skill [frontend-testing](../frontend-testing/SKILL.md)) and `npm run build`.

## Scripts

```bash
npm run dev      # Vite HMR
npm run build    # tsc -b && vite build
npm run lint     # oxlint
npm test         # only if package.json has a "test" script (Vitest — see frontend-testing)
```

## Env

- API base: `VITE_USERS_API_URL` (see `src/api/http.ts`); fallback URL is defined there for local/dev.