---
name: frontend-screen-ui-spec
description: Read and write per-screen UI rules under INLA-S document/ui. Before planning or editing any frontend screen (page, route, layout, form, table, modal, validation, button, access), read that screen's document/ui rules. Also use for mô tả màn hình, document ui, screen spec, or a screen ID (QUO-, CUS-, AUTH-, DASH-, …).
---

# Frontend — screen UI spec (`document/ui`)

Frontend agents **may write** this tree. Rule: `.cursor/rules/02-document-ui-write-scope.mdc`. Plan gate: `01-implement-plan-gate.mdc`.

## Bắt buộc trước plan và trước khi sửa code

Canonical rule: `.cursor/rules/03-read-screen-ui-before-change.mdc` (always apply). Steps below match that rule.

Khi task **lập plan** hoặc **sửa code** một màn (page, route, layout, form, bảng, modal, validation, nút, phân quyền):

1. Xác định Screen ID qua `docs/screen-map.md` và route trong `src/App.tsx` (skill `frontend-screen-map`).
2. **Đọc** `../document/ui/{MODULE}/{NN}/` của màn đó trước khi viết plan hoặc sửa file. Đọc mọi file có trong thư mục (`README.md`, `validations.md`, `screens.md`, `buttons.md`, `layout.md`, …) và file `_shared` mà các file đó link tới.
3. Nhiều màn dùng chung một component → đọc thư mục `document/ui` của **từng** màn diff có thể chạm.
4. Plan phải nêu path đã đọc và rule nào ràng buộc thay đổi. Chưa đọc xong thì chưa plan và chưa sửa code.
5. Thư mục hoặc `validations.md` chưa có → ghi gap trong plan. Không bịa rule từ bộ nhớ.
6. Doc và code lệch nhau → nêu lệch trong plan trước khi sửa. Không âm thầm bỏ rule đã ghi trong `document/ui`, và không sửa code cho khớp doc cũ nếu user không yêu cầu.

Không áp dụng cho task chỉ sửa `.cursor/` (rules/skills) hoặc câu hỏi không plan và không sửa code.

## Write scope

| Allowed | Forbidden |
|---------|-----------|
| `../document/ui/` and every subdirectory (from workspace `frontend/`) | `../document/` **outside** `ui/` (inventory, annex, spec-deltas, domain specs) |
| | `../backend/`, `../contracts/`, `../terraform/`, parent trees other than `document/ui/` |

Do **not** use the refusal sentence in `00-frontend-scope.mdc` when the edit is only under `document/ui/`.

`docs/screen-map.md` stays in `frontend/` (skill `frontend-screen-map`). Do not move that map into `document/`.

## Layout (match `document/ui/README.md`)

```text
document/ui/{MODULE}/{NN}/
  README.md
  screens.md
  buttons.md
  validations.md
  layout.md          # optional — layout inside main only
```

Screen ID `QUO-01` → `document/ui/QUO/01/`. Shared chrome stays in `document/ui/shared/AppShell/layout.md` — link it, do not copy the shell into each screen.

H1 in `screens.md`: `# {ID} — Tên màn hình (màn hình)`. H1 in `validations.md`: `# {ID} — Validations & rules`.

When adding a screen folder, add one row to `document/ui/README.md` index.

## Workflow

1. Resolve Screen ID from `frontend/docs/screen-map.md` (confirm route in `src/App.tsx`).
2. Read existing `document/ui/{MODULE}/{NN}/` if present; update in place. Do not duplicate `QUO/01` content that is already accurate.
3. Ground truth is **frontend code** (page, `quotationAccess` / guards, validation libs). Mention API behavior only when the UI calls it and the user asked, or when a rule in the page depends on it.
4. The generic router gate and shared helpers such as `quotationAccess` go in **one** file such as `document/ui/QUO/_shared/access-and-routing.md`; screen files link to it. The URL guard of one screen (which groups may open it) and its record checks stay in that screen's `validations.md`.
5. Field catalogs that already live in annex/reference stay as links — do not paste them into `document/ui/`.

## What a `validations.md` should contain

- Route and page guard (redirect, who can open).
- Who can mutate (role, workflow status, task status).
- Client checks before save / submit / complete, including UI messages that exist in code. Sales **Lưu nháp** blocks only on missing customer/contact (plus permission, unchanged form, double click); it has no data checks — do not document any.
- When buttons are enabled.
- Lib/function names the page calls (`canSalesEditDraft`, `validateLineItemDrafts`, …).

## Out of scope for this skill

- Cursor agent rules (`.cursor/rules`), except this skill may cite them.
- Application code changes. If the task is docs only, do not edit `src/`.
