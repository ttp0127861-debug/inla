---
name: users-api-endpoint
description: Add or change users Lambda routes, handlers and auth middleware. Use for new user APIs or authorization changes.
---

# API endpoint workflow (backend/users)

## Checklist

```
- [ ] Route registered in src/index.js (match API Gateway routeKey exactly)
- [ ] Correct middleware: `requireAdmin`, `requireSignedIn` (profile read), or `requireUserDirectory` (list)
- [ ] Unit tests in `test/` cover auth and error branches for the changed route
- [ ] Handler in src/handlers/ (thin: parse event → service → json/fail)
- [ ] Validation in services/validation.js if new fields
- [ ] Cognito calls in services/cognito.js (not in handler)
- [ ] openapi.yaml paths, schemas, responses, examples
- [ ] Frontend impact noted in reply if fields/validation changed (no frontend edits)
- [ ] README.md routes table if user-facing behavior changed
```

## Implementation pattern

1. **Route** — Add `if (key === "METHOD /path")` in `src/index.js` after auth check pattern used by similar routes.
2. **Handler** — Export async function; use `readBody` / `usernameFrom` patterns from `handlers/users.js`.
3. **Errors** — Throw `ValidationError` for bad input; let Cognito errors bubble to `mapError` unless you need a specific `fail()`.
4. **Auth** — `GET /users`: `requireUserDirectory` (`ADMIN` or `SALES`). `GET /users/{username}`: `requireSignedIn`, then the handler allows `ADMIN` or `isSelf` and returns `403` before Cognito otherwise. Everything mutating: `requireAdmin` before the route branch.

## API Gateway contract

- Username path param is URL-encoded email (`decodeUsername` in `middleware/auth.js`).
- JSON body only; invalid JSON → `ValidationError`.

## Do not

- Add `DATABASE_URL` or Postgres
- Add delete-user route unless product explicitly asks (today: rollback-only delete in cognito service)
- Edit files outside `backend/users/`

## Cross-check

After code change, grep `openapi.yaml` for `operationId` and status codes matching `json()` / `fail()` return paths.