---
name: frontend-api-auth
description: apiJsonRequest, Cognito session, 401/403 handling, role navigation. Use when calling APIs or changing access rules. Before planning or editing a screen, read its rules in document/ui (skill frontend-screen-ui-spec).
---

# API and auth patterns

## Trước plan hoặc sửa code

Đổi gọi API hoặc phân quyền trên một màn: đọc `../document/ui/{MODULE}/{NN}/` trước (skill `frontend-screen-ui-spec`). Chưa đọc thì chưa plan và chưa sửa.

## HTTP client (`src/api/http.ts`)

- Use `apiJsonRequest<T>(path, init?)` for authenticated JSON calls.
- Automatically attaches `Authorization: Bearer` from Cognito via `accessToken()`.
- Sets `Content-Type: application/json` when `body` is present.
- Errors become `HttpRequestError` with `status` and `code`.
- **401 / UNAUTHORIZED:** triggers `triggerUnauthorized()` (navigation to re-login).
- **403 / FORBIDDEN:** triggers `triggerForbidden()`.
- Network failure: status `0`, code `NETWORK`, Vietnamese user message.

### Adding an endpoint

1. Add typed functions in `src/api/<resource>.ts` (mirror existing files).
2. Take path, method, request and response shapes from the owning module's `../backend/<module>/openapi.yaml` (pre-approved read-only) — follow [frontend-api-contract](../frontend-api-contract/SKILL.md). Other backend files: read only when the user approves or asks to scan.
3. Map response shapes in the page or a small mapper under `src/lib/` or next to the page.
4. Surface errors in UI with existing patterns (shared outcome/toast pages where applicable).

## Cognito (`src/auth/cognito.ts`)

- `Amplify.configure` with pool/client IDs (see README for pool ids).
- `AuthUser`: email, username, name, initials, groups, role, level.
- `groupOrder` and `homeByGroup` drive post-login landing paths.
- `sectionsByRole` + `sectionsFor` control sidebar sections.
- `canAccessPath` is the path matrix `RequirePath` calls today. Do not add a branch for a new route. Declare the URL guard on the route — see [frontend-architecture](../frontend-architecture/SKILL.md).
- `canAccessReportTab` stays the report-tab check until that route declares its own guard.

## React auth (`src/auth/AuthContext.tsx`)

- States: `loading` | `authenticated` | `anonymous`.
- `signInWithPassword`, `completeNewPassword`, `signOutUser`, `clearSession`.
- Wrap app in `AuthProvider` (already in `App.tsx`).

## Route guards (`src/App.tsx`)

- `RequireAuth` — redirects anonymous users to `/` with `from` state.
- `RequirePath` — generic gate. It runs the guard the matched route declares and redirects to `/shared/forbidden` when that guard returns false. It does not grow per-screen path rules. Admin-only `/admin` stays on `RequireAdmin`.
- `IdleSessionMonitor` — session policy while authenticated.

## Session policy

- `src/auth/sessionPolicy.ts` — central hooks for unauthorized/forbidden navigation.
- Prefer reusing these instead of ad-hoc `navigate()` on API errors.

## Do not

- Store tokens manually; use Amplify session APIs.
- Bypass `apiJsonRequest` for app APIs unless streaming/upload requires a dedicated path (see existing upload components).