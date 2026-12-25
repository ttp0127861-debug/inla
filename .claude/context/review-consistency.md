# review-consistency: context của INLA

INLA đã có skill riêng là `inla-cross-module-consistency`, workflow `claude-review.yml` cũng dùng nó. **Dùng skill đó**, không chạy song song `review-consistency`.

- Đọc: `.claude/skills/inla-cross-module-consistency/SKILL.md`.
- Chuỗi phải khớp: `INLA-S/frontend` ↔ `backend/<module>/openapi.yaml` ↔ handler ↔ `backend/db/SCHEMA.md` ↔ `INLA-S/terraform` ↔ `INLA-S/document`.
