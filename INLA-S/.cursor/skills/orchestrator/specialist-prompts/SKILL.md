---
name: orchestrator-specialist-prompts
description: Paste-ready prompts for INLA-S agents (terraform, backend db/users/customer/quotation/s3, frontend). Use when routing implementation.
---

# Specialist prompts (INLA-S)

## Routing (default)

| If the task involves… | Open workspace / rules | Primary paths |
|------------------------|-------------------------|---------------|
| Cognito, IAM, API GW, IaC | `terraform/` | `terraform/infra`, `iam`, `api`; root `outputs.tf` |
| Shared DB, migrations, seeds | `backend/db/` | `backend/db/` |
| Auth / users API | `backend/users/` | `openapi.yaml`, handlers |
| Customer domain | `backend/customer/` | module + OpenAPI |
| Quotation domain (incl. storing attachment `storageKey` references) | `backend/quotation/` | module + OpenAPI |
| Any file/image operation: presign upload/download, delete object, bucket, `storageKey` format | `backend/s3/` | module + OpenAPI |
| Cross-module API planning / review | `backend/` (parent rules) | each sub-module owns its `openapi.yaml`; no aggregate spec |
| UI, screens, workflows | `frontend/` | `frontend/.cursor/rules/*.mdc` |

When multiple modules: **one prompt per agent** or one prompt with explicit **Out of scope** per module.

## Prompt template (paste-ready)

Use [references/prompt-template.md](../references/prompt-template.md). Minimum sections:

1. **Context** — MVP feature / ticket intent  
2. **Goal** — measurable outcome  
3. **Spec / contract** — `document/...`, OpenAPI paths, terraform outputs names  
4. **Scope** — files/modules allowed; **Forbidden** (other trees)  
5. **Tasks** — numbered, testable  
6. **Definition of done** — OpenAPI updated, migrations, plan output, UI states, etc.  
7. **Verify** — commands the specialist should run (not the orchestrator)

## Backend-specific bullets (include when relevant)

- If the task involves infra/env values, tell the specialist to read `contracts/change-request-backend.ts` SYNC blocks (read-only; the user removes consumed blocks).  
- API changes → owning sub-module `openapi.yaml` only (no aggregate spec); field/validation changes → note frontend impact and add a frontend prompt.  
- Postgres: `DATABASE_URL` only; migrations via `node-pg-migrate`.  

## Terraform-specific bullets

- App-facing values only in **root** `outputs.tf`.  
- Terraform 1.17.x, AWS provider ~> 5.0.  
- Do not run `sync-contract.ps1` from terraform agent.  

## Multi-step orchestration

For cross-cutting features, output a **numbered plan** with prompts labeled `Prompt A — terraform`, `Prompt B — backend/db`, etc., and state **blocking** relationships (B after A + sync).

## Language

Write prompts in the language the user used (Vietnamese or English) unless they ask for English-only prompts.