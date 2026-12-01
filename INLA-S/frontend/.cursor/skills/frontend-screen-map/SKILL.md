---
name: frontend-screen-map
description: Screen → route → entry files index (docs/screen-map.md). Use to find which files a screen uses when the user names a screen ID, route or "màn …" without file paths, and when adding/renaming routes or pages. After resolving the screen, read its document/ui rules before planning or editing code (skill frontend-screen-ui-spec).
---

# Screen map (navigation index)

The map lives in **`docs/screen-map.md`** (inside `frontend/`, owned by this agent) — not in this skill, so it stays with the code.

## Format

```markdown
| Màn (ID — tên) | Route | Page (file → component) | Component chính | lib / api |
|---|---|---|---|---|
| QUO-01 — Danh sách báo giá | `/…` | `src/pages/quotation/QuotePages.tsx` → `QuoteListPage` | … | `src/api/quotations.ts` |
```

- **Entry points only:** route, page component, 2–3 main child components, the `src/lib/` and `src/api/` files it depends on. Do not list every file.
- One row per screen (or per surface if view / edit / create use different pages).
- Screen IDs from `docs/screens.md`; if a route has no known ID, write `—` and the Vietnamese screen name.

## Use

1. User names a screen / route / visible screen name without files → look it up here, then **list the files you will touch at the top of the plan**.
2. Before trusting a row, confirm the route in `src/App.tsx` (cheap). If the row is wrong or missing, fix the map in the same change and say so.
3. Screen ID resolved → **đọc** `../document/ui/{MODULE}/{NN}/` (và file `_shared` được link) **trước** plan hoặc sửa code. Chi tiết: skill `frontend-screen-ui-spec`, mục bắt buộc.

## Keep it current

- Adding, renaming, moving or deleting a route, page, or a listed main component → update `docs/screen-map.md` **in the same change**.
- `docs/screen-map.md` stays inside `frontend/`. Per-screen UI specs (`screens.md`, `validations.md`, …) go under `../document/ui/` — write access is **`02-document-ui-write-scope.mdc`** and skill `frontend-screen-ui-spec`. Do not edit `../document/` outside `ui/`.
