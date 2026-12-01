---
name: frontend-testing
description: Vitest + RTL tests, mocking src/api, one test per fixed regression. Use for tests, regressions, BM02 view/edit changes — kiểm thử. Before planning or editing a screen, read its rules in document/ui (skill frontend-screen-ui-spec).
---

# Frontend testing

## Trước plan hoặc sửa code

Test hoặc sửa hành vi một màn: đọc rules trong `../document/ui/{MODULE}/{NN}/` trước (skill `frontend-screen-ui-spec`). Chưa đọc thì chưa plan và chưa sửa.

## Scope (current)

- Tool: **Vitest + React Testing Library** (jsdom). Script: `npm test` (non-watch, CI-style run).
- First target: **quotation view / edit / create** (BM02 editor) — see `bm02-editor-regression-gate.mdc`.
- **No E2E** (Playwright etc.) unless the user asks — needs real backend + Cognito.
- If `package.json` has no `test` script yet, tests are not set up: say so in the plan; setting them up is a separate approved task.

## What to test (priority)

1. **Pure logic** in `src/lib/` (e.g. `bm02LineItems.ts` mappers, validation) — cheapest, most stable.
2. **Component behavior** per surface: view (`disabled`), edit draft, create — each known regression in the gate's *Forbidden patterns* gets one test where jsdom can observe it (state kept on add row, API call counts, view-only lazy merge, `onChange` fires).
3. **Form validation** — client rules match the owning module's `openapi.yaml` (see `frontend-api-contract`).

## jsdom limits (keep manual)

jsdom has no layout: sticky headers, horizontal scroll proxy, scroll sync, and navigation freeze **cannot** be verified reliably. Keep those as manual checks in the regression gate. A render loop can still be caught (React "Maximum update depth" → fail the test on console error).

## Conventions

- Mock HTTP at the **`src/api/` module boundary** (`vi.mock`) — never call a real backend; assert call counts/args where regressions involved duplicate calls.
- Query by **role / label / text** as a user would; avoid CSS classes and implementation details, so tests survive UI restyling.
- One behavior per test; test name states the behavior in plain words (Vietnamese or English, consistent within a file).
- File placement: follow what the setup task chose (default: `*.test.ts(x)` next to the source file).
- No snapshot tests for large components.

## Rules

- **Every regression fixed → add a test** that fails before the fix and passes after (or, if jsdom cannot observe it, add a line to the area's regression gate checklist and say why).
- Done = `npm test` **and** `npm run build` pass.
- Do not delete or weaken an existing test to make a change pass — if behavior intentionally changes, say so in the plan and update the test with user approval.
