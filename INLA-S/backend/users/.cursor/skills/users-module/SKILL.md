---
name: users-module
description: Users Lambda hub (Cognito, USER_POOL_ID, routing, packaging). Use when working in backend/users.
---

# Users module hub

**Before coding:** [plan-before-implement](../plan-before-implement/SKILL.md) — user must approve the plan.

## Quick map

- **Handler entry:** `src/index.js` — `event.routeKey`, `USER_POOL_ID` guard, `requireAdmin` / `requireSignedIn` / `requireUserDirectory`
- **Auth:** `src/middleware/auth.js` — mutating routes need `ADMIN`. `GET /users` allows `ADMIN` or `SALES`. `GET /users/{username}` allows any authenticated user to read themselves; `ADMIN` may read any user; other reads return `403` before Cognito.
- **Cognito:** `src/services/cognito.js` — all Admin* commands; usernames are emails
- **Validation:** `src/services/validation.js` — `ROLES`, `LEVELS`, E.164 phones (`84…`)
- **HTTP:** `src/lib/http.js` — `{ error: { code, message } }`
- **Spec:** `openapi.yaml` — must stay in sync with code

## Business rules (do not break)

- Exactly one role group per user: `ADMIN`, `DIRECTOR`, `EXECUTOR`, `SALES`, `QA`, `R&D`, `ACCOUNTING`
- At most **one enabled** `EXECUTOR`
- `level`: `manager` | `staff` → Cognito `custom:level`
- No public delete API; `AdminDeleteUser` only for create rollback
- Self-disable forbidden (`handlers/users.js` + `isSelf`)

## Env & deploy

- Required: `USER_POOL_ID` (Terraform/Lambda)
- Package: `npm install` in this folder; build the zip with `deploy-user-api.bat package` only when the user asks (see `README.md`). **Never** run the script's terraform apply step — applying infra belongs to the terraform agent / user (two-layer plan gate).

## Workspace

Agents in this folder only **write** under `backend/users/`. See `.cursor/rules/users.mdc`.

## When to load sibling skills

| Task | Skill |
|------|--------|
| New/changed route | [users-api-endpoint](../users-api-endpoint/SKILL.md) |
| Spec/schemas/errors | [users-openapi](../users-openapi/SKILL.md) |
| Cognito behavior, limits, rollback | [users-cognito](../users-cognito/SKILL.md) |

## Additional detail

- Route table and error codes: [reference.md](reference.md)