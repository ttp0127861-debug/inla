---
name: backend-specialist-prompts
description: Paste-ready prompts for backend module agents (db, users, customer, quotation, s3). Use when handing off implementation.
---

# Specialist prompts

## Plan gate

Do **not** send a specialist prompt until the user approved an implementation plan in this chat. Embed the agreed plan in the prompt below. See [plan-before-implement](../plan-before-implement/SKILL.md).

## Template

```markdown
Working_folder: `INLA-S/backend/<module>` (relative to the project root `INLA/`)

**Approved implementation plan:** (paste from orchestrator chat)

**Goal:** …

**Constraints:**
- Follow `<module>/.cursor/rules/*.mdc`
- Smallest correct diff
- Update `openapi.yaml` if API changes (except db); note likely affected frontend code if fields/validation change
- …

**Files likely touched:**
- …

**Definition of done:**
- …

**Verify:**
```powershell
…
```
```

Replace `<module>` with `db`, `users`, `customer`, `quotation`, or `s3`.

## Route by keyword

| User intent | Workspace |
|-------------|-----------|
| migration, SCHEMA.md, seed, `inla-s-db`, Neon | `backend/db` |
| Cognito, staff user, role, EXECUTOR, `/users` | `backend/users` |
| customer, contact, MST, sales relation, KH- | `backend/customer` |
| quotation, workflow, task, SLA, QUO-, attachment confirm/list (storageKey reference), ATT rules | `backend/quotation` |
| any file/image operation: presign, upload/download URL, delete object, bucket, `storageKey` format | `backend/s3` |

## Multi-module tasks

Order suggestions (adjust per task):

1. **db** — schema/migration if needed
2. **s3** — if files/images are involved: `storageKey` format, parent scope check, presign routes (before the module that stores the key)
3. **customer** or **quotation** — domain APIs (incl. storing `storageKey` references)
4. **users** — only if identity/admin surface changes
5. **frontend** — if any module changed fields/validation, prompt the frontend agent with the module(s) and fields affected (it reads each module's `openapi.yaml`)

## Outside backend

| Area | Where |
|------|--------|
| Terraform / AWS resources | `INLA-S/terraform` workspace |
| Frontend API client | `INLA-S/frontend` workspace |
| Contract SYNC consumption | **User** edits `contracts/` manually; specialists only read SYNC, integrate values in their module, and list consumed blocks |

Ask user for **approval** before prompting an agent to read paths outside `backend/` unless the user already named those paths.