---
name: backend-review
description: Review INLA-S backend code and specs for correctness, boundaries and conventions. Use for code review or audit from backend/.
---

# Backend review

## Before reviewing

1. Confirm scope: single module vs cross-cutting.
2. Read the relevant `*.mdc` rule in that module if reviewing specialist-owned code.
3. For DB shape, prefer `db/SCHEMA.md` and migrations over guessing from handlers.

## Checklist

### API & contract

- [ ] Module `openapi.yaml` matches handlers and status codes; each `event.routeKey` in `src/index.js` matches a path/method
- [ ] Field renamed/removed/added or validation changed → likely affected frontend code is named
- [ ] Error shape `{ error: { code, message } }` where module uses `lib/http.js`
- [ ] No reliance on legacy `api-spec.yaml` / `api-spec:merge` — module `openapi.yaml` is the only contract

### Data & audit

- [ ] Writes use `runWithRequestContext` in DB-backed Lambdas (not raw ad-hoc writes for audited tables)
- [ ] No JS `INSERT` into `audit_events` (customer/quotation rules)
- [ ] `DATABASE_URL` only; handler fails fast if unset

### Auth

- [ ] Cognito groups / SALES scoping match OpenAPI (404 vs 403 patterns)
- [ ] Users module: `USER_POOL_ID` from env only

### Security & config

- [ ] No hard-coded pool IDs, ARNs, or connection strings in code under review
- [ ] Secrets not logged

### Quality

- [ ] Smallest-change principle in specialist diffs
- [ ] Tests updated where quotation logic is non-trivial (`quotation/test/`)

## Output format

Use for user-facing review in orchestrator chat:

```markdown
## Verdict
[approve / needs specialist work / blocked]

## Findings
- 🔴 Critical: ...
- 🟡 Suggestion: ...
- 🟢 Note: ...

## Specialist routing
Workspace: `backend/<module>/`
Prompt: (paste-ready block)

## Verify
Commands or manual steps
```

Do not apply fixes — route to specialist workspace.