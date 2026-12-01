---
name: frontend-ui
description: Design tokens, Tailwind v4, shared UI components. Use for layout, forms, tables, modals, visual consistency. Before planning or editing a screen, read its rules in document/ui (skill frontend-screen-ui-spec).
---

# UI, tokens, and components

## Design source

- **Trước plan hoặc sửa UI một màn:** đọc rules trong `../document/ui/{MODULE}/{NN}/` (skill `frontend-screen-ui-spec`). Chưa đọc thì chưa plan và chưa sửa code.
- Screen inventory: `docs/screens.md`
- Per-screen specs the user asks to save: `../document/ui/{MODULE}/{NN}/` (skill `frontend-screen-ui-spec`, rule `02-document-ui-write-scope.mdc`). Do not write `../document/` outside `ui/`.
- Visual reference = existing screens and `src/components/ui/`. For a new look, match the closest existing screen; do not invent pixel values — ask the user when no existing pattern fits.

## Tokens (`src/styles/tokens.css`)

Use CSS variables already defined, e.g.:

- Surfaces: `--color-surface-background`, `--color-surface-base`
- Brand/action: `--color-brand-title`, `--color-action-primary`, hovers/rings
- Text: `--color-text-strong`, `--color-text-body`, `--color-text-muted`
- Layout: `--header-height`, `--sidebar-width`, `--radius-md`, form spacing vars

Import chain: `src/index.css` → Tailwind + `tokens.css` + `forms.css`.

## Tailwind usage

- Prefer utility classes with `var(--color-*)` arbitrary values, matching `Button.tsx`, `Field.tsx`, `DataTable.tsx`.
- Reuse spacing/type patterns from sibling components in the same feature.
- Avoid new global CSS unless the pattern is repeated across many screens (then extend `forms.css` or tokens).

## Component library (`src/components/ui/`)

| Component | Use for |
|-----------|---------|
| `Button` | Primary/secondary/error/text/ghost; supports `Link` variant |
| `Field`, `CompactFormField`, `ViewOnlyField` | Form rows, read-only display |
| `DataTable`, `tableShell`, `DataTableSkeleton` | Lists and loading |
| `Modal`, `CollapsibleSection`, `Tabs` | Overlays and sections |
| `WorkflowStatusBadge`, `SlaIndicatorBadge`, `EntityStatusIcon` | Domain status chips |
| `Dropzone` | File upload UX |
| `Sidebar`, `Header`, `Logo` | Chrome |

Before inventing a new primitive, grep `src/components/ui/` for an existing one.

## Forms and validation

- Customer patterns: `customerValidation.ts`, `customerFormShared.ts`
- Quotation/BM02: `bm02FieldMeta.ts`, `LineItemsEditor.tsx`, `Bm02LineItemsEditor.tsx`
- Keep validation messages consistent with nearby pages (often Vietnamese copy).

## Tables and empty states

- `ListPanelState`, `TableEmptyState` — use for loading/empty/error in lists.

## Quality

- Match hover/focus/disabled states like `Button.tsx` (focus rings, opacity on disabled).
- After UI changes: `npm run build` and spot-check responsive layout in the shell.