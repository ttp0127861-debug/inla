# review-code: context của INLA

INLA đã có skill review riêng là `inla-code-review` (`.claude/skills/`), workflow `claude-review.yml` cũng dùng nó. **Review code trong repo này thì dùng `inla-code-review`**, không chạy song song `review-code`. File này chỉ để `review-code` khỏi phải khảo sát lại nếu bị gọi.

- Hệ thống: INLA-S, phần mềm báo giá thùng carton cho nhân viên INLA.
- Đọc: `CLAUDE.md`, `AGENTS.md` (mục «Quyết định đã chốt»: không báo là lỗi), `.claude/skills/inla-code-review/SKILL.md`.
- Nghiệp vụ: `INLA-S/document/`; hợp đồng API: `INLA-S/backend/<module>/openapi.yaml`; schema: `INLA-S/backend/db/SCHEMA.md`.
- Test và luồng chính: `CLAUDE.md` mục «Chiến lược test», `INLA-S/sit/MAIN-FLOWS.md`.
