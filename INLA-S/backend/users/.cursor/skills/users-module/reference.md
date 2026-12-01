# Users module reference

## Routes (`src/index.js`)

| routeKey | Auth | Handler |
|----------|------|---------|
| `GET /roles` | ADMIN | `handlers/roles.list` |
| `GET /users` | ADMIN or SALES | `handlers/users.list` |
| `GET /users/{username}` | Any authenticated user reads self; `ADMIN` reads any user; otherwise 403 before Cognito | `handlers/users.get` |
| `POST /users` | ADMIN | `handlers/users.create` |
| `PUT /users/{username}` | ADMIN | `handlers/users.update` |
| `POST /users/{username}/disable` | ADMIN | `handlers/users.disable` |
| `POST /users/{username}/enable` | ADMIN | `handlers/users.enable` |
| `POST /users/{username}/reset-password` | ADMIN | `handlers/users.resetPassword` |

## Error codes (`lib/http.js`)

| HTTP | code | Typical source |
|------|------|----------------|
| 400 | VALIDATION_ERROR | `ValidationError`, `InvalidParameterException` |
| 401 | UNAUTHORIZED | Missing JWT claims |
| 403 | FORBIDDEN | Wrong group, self-disable, Cognito `NotAuthorizedException` |
| 404 | NOT_FOUND | Unknown route or user |
| 409 | CONFLICT | Duplicate email, `ExecutorConflict` |
| 429 | TOO_MANY_REQUESTS | Cognito throttling |
| 500 | INTERNAL_ERROR | Unhandled |
| 502 | EMAIL_FAILED | `CodeDeliveryFailureException` |

## List users performance note

`listUsers` paginates Cognito up to 1000 users, resolves groups in chunks of 8, then filters/paginates in memory (`handlers/users.js`).

## OpenAPI

Single source for this module: `openapi.yaml`. There is no aggregated backend spec; the frontend reads this file directly.