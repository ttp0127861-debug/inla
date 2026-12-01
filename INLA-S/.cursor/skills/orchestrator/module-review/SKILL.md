---
name: orchestrator-module-review
description: Review INLA-S modules (terraform, backend, frontend, document) against specs, contracts and agent rules without editing. Use to audit specialist output.
---

# Module review (INLA-S)

Read-only review. Do not fix; report gaps and optional specialist prompts.

## Workflow

1. **Scope** — which folder(s) and feature under review.  
2. **Criteria** — pick checklist from [references/review-checklists.md](../references/review-checklists.md).  
3. **Evidence** — cite paths and line ranges when possible.  
4. **Verdict** — Pass / Pass with gaps / Blocked.  
5. **Follow-ups** — specialist prompts or spec questions for the user.

## Review report template

```markdown
## Scope
## Verdict
## Aligned with spec
- ...
## Gaps / risks
| Area | Finding | Severity | Suggested owner |
## Suggested next prompts
(short or link to specialist-prompts skill)
```

## Cross-module checks (common)

- Feature in `document/` (baseline + relevant `spec-deltas/`) reflected in API and UI.  
- New endpoints and field changes in the owning sub-module `openapi.yaml` (no aggregate spec); frontend matches that module spec.  
- Infra values exposed in `terraform/outputs.tf`; backend uses contract/env not hard-coded IDs.  
- DB schema/migrations traceable via `backend/db/repo/document-index.md` when data model changed.

## Severity

- **P0** — wrong security, data loss, broken contract, spec violation on core workflow  
- **P1** — incomplete feature, missing API/doc, migration risk  
- **P2** — style, minor doc, nice-to-have  

## Depth

- **Quick**: README + obvious entrypoints + sample files.  
- **Thorough**: follow checklist section for that module + spot-check related spec files.

User may ask for quick or thorough; default to quick unless they specify audit.