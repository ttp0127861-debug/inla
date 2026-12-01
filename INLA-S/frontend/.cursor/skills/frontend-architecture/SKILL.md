---
name: frontend-architecture
description: Folder layout, routing, feature domains. Use when adding pages, routes, navigation or restructuring src/. Before planning or editing a screen, read its rules in document/ui (skill frontend-screen-ui-spec).
---

# INLA-S frontend architecture

## Trước plan hoặc sửa màn

Thêm, đổi route, hoặc sửa page: đọc `../document/ui/{MODULE}/{NN}/` của màn đó trước (skill `frontend-screen-ui-spec`). Chưa đọc thì chưa plan và chưa sửa code.

## Route access

Hai lớp, mỗi lớp một câu hỏi; không viết một điều kiện ở cả hai lớp.

1. **Role — chỉ ở `src/auth/routeAccess.ts`.** `permittedByGroup`: group nào mở được URL (`RequirePath` gọi `canAccessPath`). `formEditGroups` / `canEditForm`: group nào sửa được form trong báo giá. Page không tự so group.
2. **Bản ghi — ở lib nghiệp vụ** (vd. `src/lib/quotationAccess.ts`), page chỉ gọi: trạng thái, task mở, chủ sở hữu. Không đủ điều kiện → form chỉ đọc; không được xem bản ghi → `/shared/forbidden`.

Ai mở được báo giá thì thấy mọi tab; không ẩn tab theo role. Menu chính (`sectionsByRole`) là lựa chọn hiển thị, không phải quyền. Backend tự kiểm tra mọi API.

## Entry and app shell

| File | Role |
|------|------|
| `src/main.tsx` | React root, mounts `App` |
| `src/App.tsx` | All `Routes`, auth guards (`RequireAuth`, `RequirePath`), layout `AppShell` |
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
3. Add the route pattern to the groups that may open it in `permittedByGroup` (`src/auth/routeAccess.ts`) with a case in `routeAccess.test.ts`. Record-level checks go in the domain lib. A button or link to the route uses `canAccessPath`.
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