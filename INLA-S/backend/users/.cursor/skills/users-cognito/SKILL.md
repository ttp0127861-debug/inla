---
name: users-cognito
description: Cognito admin operations (services/cognito.js, groups, attributes, EXECUTOR conflict). Use for create user, role change, enable/disable, SDK errors.
---

# Cognito layer (services/cognito.js)

## Client setup

- `CognitoIdentityProviderClient` with default credentials (Lambda execution role)
- `UserPoolId: process.env.USER_POOL_ID` on every command
- Do not instantiate alternate clients or hard-code pool IDs

## DTO mapping (`present`)

- Attributes from `Attributes` / `UserAttributes`
- Role = first matching name in `ROLES` from user's groups
- `enabled` from `user.Enabled`; `username` is Cognito username (email)

## Role changes

- Use `AdminAddUserToGroupCommand` / `AdminRemoveUserFromGroupCommand`
- Before enabling EXECUTOR, enforce single enabled executor (throws `ExecutorConflict` → 409 via `mapError`)

## Create flow

- `AdminCreateUserCommand` with temp password + email delivery
- Set attributes (name, phone E.164, custom:level)
- Add to role group; on failure after user exists, `AdminDeleteUserCommand` rollback (never target caller)

## List / scale

- `ListUsers` with pagination token; cap 1000 users
- `groupNamesFor` per user; batch with `mapInChunks(..., 8, ...)` to limit concurrent Admin API calls

## Error handling

Prefer letting AWS errors reach `mapError` in `lib/http.js`. Add new `error.name` branches there only when product needs a distinct HTTP code/message.

## Validation first

All user input passes `services/validation.js` before SDK calls (`cleanEmail`, `cleanPhone`, `cleanRole`, `cleanLevel`).

## Testing mindset

Without live Cognito, unit-test validation and handler parsing; integration tests belong outside this module unless added under `backend/users/`.