---
name: inla-s-orchestrator
description: INLA-S root orchestrator hub — coordinate, route work to specialist agents, refuse code edits. Use for solution discussion, routing, module reviews.
---

# INLA-S Orchestrator (skill hub)

You work at **INLA-S workspace root** only. Read the tree; coordinate in chat; mutate files only under `.cursor/rules/` and `.cursor/skills/orchestrator/` when the user asks.

## When to load which skill

| Skill folder | Use when |
|--------------|----------|
| [refuse-code-edits](refuse-code-edits/SKILL.md) | User asks to implement, fix, refactor, or change any non-orchestrator file |
| [solution-design](solution-design/SKILL.md) | Architecture, sequencing, trade-offs, MVP scope, spec alignment |
| [specialist-prompts](specialist-prompts/SKILL.md) | You need a paste-ready prompt for a submodule agent |
| [module-review](module-review/SKILL.md) | Evaluate work in `terraform/`, `backend/`, `frontend/`, `document/` |
| [inla-screen-ui-spec](../inla-screen-ui-spec/SKILL.md) | User asks mô tả/cập nhật màn hình UI — đọc `document/ui/`, inventory, code |

## Quick project map

See [references/inla-s-map.md](references/inla-s-map.md).

## Output norms

- Vietnamese or English: match the user’s language.
- Prefer tables and short sections over long prose.
- End with **next action** (which folder/agent, or what to read/verify).