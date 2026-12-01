# Specialist prompt template (copy and fill)

```markdown
## Context
[Brief background: user goal, MVP feature name]

## Goal
[One measurable outcome]

## Spec / contract references
- document: [paths]
- API: [openapi paths or operations]
- Infra: [terraform output names if any]

## Workspace
Open: `[folder]/` — follow that folder’s Cursor rules.

## In scope
- [modules and file patterns]

## Out of scope / forbidden
- Do not modify: [other trees per agent rules]

## Tasks
1. ...
2. ...

## Definition of done
- [ ] ...
- [ ] OpenAPI / migrations / outputs updated as applicable

## Verify (you run)
- [commands: npm test, terraform plan, etc.]

## Notes
[edge cases, links to spec-deltas, dependencies on other PRs]
```