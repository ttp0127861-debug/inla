---
name: frontend-quotation-change
description: Method and request template for quotation screen changes (QUO-*, BM02) — UX/UI, validation, business rules. Use for sửa màn báo giá. Before planning or editing, read that screen's rules in document/ui (skill frontend-screen-ui-spec).
---

# Changing quotation screens

Quotation screens are large and regression-prone. Work **small, explicit, test-guarded**.

## Scope one change at a time

- One concern per task: **layout/UX**, **validation**, or **business rule** — do not mix in one plan.
- One area: a single BM02 section or tab, and name the **surface(s)**: view / edit draft / create.
- Refactors (splitting `Bm02LineItemsEditor.tsx` etc.) are a **separate task with no behavior change**, guarded by tests — never bundled with features.
- If the request mixes several concerns, propose splitting it in the plan.

## Read only what is needed

- **Trước plan hoặc sửa code:** đọc `../document/ui/QUO/{NN}/` của màn (và `QUO/_shared` nếu file đó link). Skill `frontend-screen-ui-spec`. Plan nêu file đã đọc và rule ràng buộc.
- Use the files the user `@`-mentions; otherwise look them up in `docs/screen-map.md` (skill `frontend-screen-map`) and list them at the top of the plan — no broad scans.
- **Lưu nháp vs Lưu & xử lý (product owner decision):** no data rule may block **Lưu nháp** — no completeness, business rule, range, length, value set, flag pair or "at least one line". The only block is a missing customer or contact. Also kept: Sales permission, the button disabled while the form is unchanged (`formDirty`), the double-click guard, and number inputs that refuse invalid characters while typing. Values of the right type are sent as typed, including out of range. **Lưu & xử lý** (submit) keeps full validation. Never add a draft-save check; do not confuse the two paths.
- Field names, required/enum/length/pattern: the owning module's `openapi.yaml` (skill `frontend-api-contract`). Decisive business rules (pricing, status transitions) live in **backend quotation** — frontend mirrors them; if they differ, report instead of inventing.

## Request template (ask the user to fill gaps)

```markdown
Màn: QUO-xx — <tên>, bề mặt: view / sửa nháp / tạo mới
Vùng: <section/tab cụ thể>
File: @<file1> @<file2>  — hoặc để trống: agent tra `docs/screen-map.md` (skill frontend-screen-map)
Spec: ../backend/quotation/openapi.yaml — phần <path> (nếu biết)

Yêu cầu:
| Field | Quy tắc | Khi nào | Thông báo lỗi (nguyên văn) | Bề mặt / role |
|---|---|---|---|---|

Không đổi: <layout / field khác / API / …>
Test: thêm test cho từng quy tắc (fail trước, pass sau).
```

If any column is missing (exact error text, when to validate, which surface/role), **ask before planning** — do not guess Vietnamese wording or trigger timing.

## Plan must include

- Surfaces touched (view / edit draft / create) and which stay untouched.
- The **"Không đổi"** list restated.
- For each rule: where it lives (prefer a pure function in `src/lib/`, e.g. BM02 rules/validation module — not inline in JSX) and its test.
- Regression risks from `bm02-editor-regression-gate.mdc` that the diff can hit.

## Implement

1. Business rules / validation: write the test first (skill `frontend-testing`), see it fail, then implement until it passes.
2. Keep client validation equal to the spec (stricter only if the user asks).
3. Minimal diff; no unrelated renames, formatting, or "cleanups".

## Finish

- `npm test` (when present) + `npm run build`.
- If the task is to record UI rules in docs, write under `../document/ui/QUO/{NN}/` (skill `frontend-screen-ui-spec`). Do not edit `../document/` outside `ui/`.
- Report: files changed, **every behavior change (including indirect)**, tests added, and which manual checks from `bm02-editor-regression-gate` the user should run on which surfaces.
