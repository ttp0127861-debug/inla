---
name: frontend-quotation-domain
description: Quotation and BM02 line-item flows, labels, access helpers. Use when editing quote pages, line editors or quotation libs. Before planning or editing, read the screen's rules in document/ui (skill frontend-screen-ui-spec).
---

# Quotation domain

## Trước plan hoặc sửa code

Đọc rules màn trong `../document/ui/QUO/{NN}/` (skill `frontend-screen-ui-spec`) trước khi lập plan hoặc sửa page, editor, hay lib mà màn đó dùng. Chưa đọc thì chưa plan và chưa sửa.

## Primary locations

| Area | Files |
|------|--------|
| Routes / list / detail | `src/pages/quotation/QuotePages.tsx`, `QuoteFlows.tsx` |
| Context / detail shell | `quotationContext.tsx` |
| Line items | `LineItemsEditor.tsx`, `Bm02LineItemsEditor.tsx`, `PriceFormatGrid.tsx` |
| List UI helpers | `quotationListUi.tsx`, `quoteLineReviewUi.tsx` |
| API | `src/api/quotations.ts` |
| Libs | `src/lib/lineItems.ts`, `bm02LineItems.ts`, `bm02FieldMeta.ts`, `bm02ProductionOptions.ts`, `bm02BoxCategories.ts`, `quotationLabels.ts`, `quotationAccess.ts` |

## Patterns

- Heavy screens split into focused components; follow existing editor props/state in `Bm02LineItemsEditor.tsx` when extending fields.
- Use `quotationAccess.ts` for role/capability checks instead of duplicating group logic.
- Labels and enums: centralize in `quotationLabels.ts` when reused across tabs.
- Customer inline create: `QuoteInlineCustomerDrawer.tsx`; image upload: `SalesImageUpload.tsx`.

## Related pages

- Customer quotes tab: `src/pages/customer/CustomerPages.tsx`
- Reports touching resubmits: `src/pages/reports/`

## BM02 editor changes

When editing `Bm02LineItemsEditor.tsx`, `SalesImageUpload.tsx`, lazy GET `.../line-items/{n}/sales`, or view `SaleViewForm` (`QuoteRequestPage`) line table:

1. Read and follow **`.cursor/rules/bm02-editor-regression-gate.mdc`** (checklist + forbidden patterns).
2. Treat **view / edit draft / create** as three surfaces; verify every surface the diff can touch.
3. View uses `disabled` + full scroll chrome; draft uses `salesDraftSurface` and **disables** h-scroll proxy — regressions often appear on **only one** surface.

For **changing** quotation screens (scope, request template, plan contents), use skill `frontend-quotation-change`.

For **writing** quotation screen rules/specs into `../document/ui/QUO/`, use skill `frontend-screen-ui-spec` (write scope: `02-document-ui-write-scope.mdc`).

## Testing changes

- `npm test` (when set up) — automated tests for the three surfaces; conventions in skill `frontend-testing`.
- `npm run build` — quotation modules are large; type errors often surface in line-item typings first.
- Exercise the route under test in `App.tsx` (QA, consolidation, approval, files, history tabs).
- BM02-specific manual gate: see `bm02-editor-regression-gate.mdc` (navigation freeze, expand cache, scroll proxy).