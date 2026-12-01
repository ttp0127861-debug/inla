---
name: inla-screen-ui-spec
description: Screen spec from INLA-S/document/ui + code (routes, fields, validation). Use for mô tả màn hình, screen spec, or a screen ID (AUTH-, DASH-, QUO-, CUS-, TASK-, RPT-, ADM-, SHR-).
---

# INLA-S — Mô tả màn hình (UI spec + code)

Bản đầy đủ (workspace `INLA/`): `INLA/.cursor/skills/inla-screen-ui-spec/SKILL.md` — nội dung tương đương, path dùng tiền tố `INLA-S/`.

## Đường dẫn cố định

| Nguồn | Path (workspace `INLA-S/`) |
|-------|---------------------------|
| **Per-screen docs** | `document/ui/` |
| Screen inventory | `document/Screen_Inventory_Quotation_Management_MVP.md` |
| UI workflow | `document/UI_Workflow_Quotation_Management_MVP.md` |
| Domain specs | `document/*_Specification_*.md` |
| Deltas | `document/spec-deltas/*.md` |
| Field annex | `document/annex/*-field-map.md` |
| Frontend | `frontend/docs/screens.md`, `frontend/src/App.tsx` |

Từ root project `INLA/`: **`INLA-S/document/ui/`**

## Khi nào chạy

Trigger: *mô tả màn hình*, *screen description*, *document ui*, **Screen ID**, tên màn (vd. *Quản lý khách hàng* → **CUS-01**).

## Workflow (bắt buộc)

1. Resolve **Screen ID** (inventory / route / tên VI).
2. `shared/AppShell/layout.md` rồi `document/ui/{MODULE}/{NN}/screens.md` (+ `layout.md` nếu có; không duplicate shell). Quy ước: [document/ui/README.md](../../../document/ui/README.md).
3. Đọc inventory + spec-deltas + domain spec.
4. Trace code: `App.tsx` → `frontend/src/pages/<domain>/` → validation → `frontend/src/api/` → OpenAPI backend nếu cần.
5. **Khác biệt spec ↔ code**.
6. Output theo template bảng field đầy đủ (label, control, options, required, client/API validation, UX).

Template output đầy đủ: xem hub skill tại `INLA/.cursor/skills/inla-screen-ui-spec/SKILL.md` § "Template output".

## Ghi file

`document/` chỉ user sửa tay — agent **không ghi**. User yêu cầu lưu → output đầy đủ trong chat theo file đích `document/ui/{MODULE}/{NN}/*.md` + dòng index cho `document/ui/README.md`, nhắc user tự lưu. (Index tham chiếu: [references/ui-folder-index.md](references/ui-folder-index.md).)

## References

- [screen-code-map.md](references/screen-code-map.md)
- [ui-folder-index.md](references/ui-folder-index.md)
- [screen-folder-layout.md](references/screen-folder-layout.md)
- [document/ui/README.md](../../../document/ui/README.md)