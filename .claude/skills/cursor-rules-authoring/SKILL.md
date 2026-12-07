---
name: cursor-rules-authoring
description: Edit, add or restructure Cursor rules (.mdc) and skills (SKILL.md) for INLA / INLA-S agents — fix review findings, add a new module agent, sync duplicated skills, change ownership or routing. Use when the user asks to sửa, cập nhật, thêm, tạo rule/skill/agent for Cursor, or to apply findings from cursor-rules-review.
---

# Sửa / thêm Cursor rules & skills (INLA)

## Quy trình bắt buộc

1. **Xác định phạm vi**: các file sẽ chạm (đường dẫn đầy đủ trong bộ rules), nội dung đổi, điều **không** làm.
2. **Câu hỏi mở**: những điểm cần quyết định của user (ai sở hữu thư mục, ranh giới module, sự thật về code chưa xác minh). Không tự chọn thay user khi ảnh hưởng hành vi agent.
3. **Chờ approve** — trừ khi user đã nêu rõ phạm vi và nội dung đổi trong prompt.
4. **Sửa nhỏ nhất**: giữ cấu trúc, giọng văn, ngôn ngữ của file; câu từ chối giữ nguyên văn.
5. **Lan truyền**: nếu đổi một sự thật (module mới, tên file, chủ sở hữu) → cập nhật **mọi** nơi nhắc tới nó (xem «Nơi cần đồng bộ»), và bản chép của skill.
   - **Xóa hoặc đổi tên** file/thư mục rule/skill → thêm đường dẫn **cũ** (từ `INLA/`) vào `cleanup-removed-cursor-files.ps1` ở gốc, đúng nhóm sub-project. Giải nén bản nguồn vào repo không xóa file cũ.
6. **Kiểm tra**: chạy `.claude/skills/cursor-rules-review/scripts/check-rules.ps1`; grep thêm từ khóa đã đổi để chắc không sót.
7. **Báo cáo**: bảng file → trước/sau; điều chưa làm; nhắc user chép sang repo `INLA/` nếu cần, và chạy `cleanup-removed-cursor-files.ps1` nếu có file bị xóa/đổi tên.
8. Nếu thay đổi làm lỗi thời bối cảnh trong [references/inla-rules-context.md](references/inla-rules-context.md) (bảng agent, quyết định đã chốt, việc cần kiểm tra) → cập nhật file đó. Xóa/đổi tên file → thêm đường dẫn cũ vào `cleanup-removed-cursor-files.ps1`.

## Nơi cần đồng bộ

| Khi đổi… | Cập nhật ở |
|---|---|
| Danh sách module backend | `INLA-S/.cursor/rules/orchestrator.mdc` (bảng Routing) · `INLA-S/.cursor/skills/orchestrator/references/inla-s-map.md` · `orchestrator/specialist-prompts/SKILL.md` · `orchestrator/solution-design/SKILL.md` · `orchestrator/references/review-checklists.md` · `INLA-S/backend/.cursor/rules/backend.mdc` (Domain reference + Routing) · `backend/.cursor/skills/backend-specialist-prompts`, `backend-structure` · `INLA-S/terraform/.cursor/rules/terraform.mdc` (Structure) + `terraform/references/api-stack.md` · `references/inla-rules-context.md` (bảng agent) |
| Rule file của frontend | `inla-s-map.md`, `orchestrator/specialist-prompts`, `references/inla-rules-context.md` (bảng agent) |
| `plan-before-implement` | 6 bản trong `INLA-S/backend/{.,db,users,customer,quotation,s3}/.cursor/skills/` (bản s3 giữ dòng cuối riêng). Terraform dùng skill riêng `terraform-plan-gate` (sửa `.tf` không cần duyệt; duyệt `terraform plan` trước apply) — đổi quy tắc duyệt chung thì xem lại cả skill đó |
| Hợp đồng API theo module (chỉ `openapi.yaml` của module, không có spec gộp; backend ghi chú «Frontend impact») | rule `users.mdc`, `customer.mdc`, `quotation.mdc`, `s3.mdc` · skill `users-openapi`, `users-api-endpoint`, `users-module/reference.md`, `customer-api-change`, `quotation-openapi`, `s3-api-change` · `backend.mdc`, `backend-specialist-prompts`, `backend-structure` (+ `reference.md`), `backend-review` · orchestrator: `inla-s-map`, `module-review`, `review-checklists`, `solution-design`, `specialist-prompts` |
| Quy tắc đọc `../db/SCHEMA.md` trước SQL | `customer.mdc`, `quotation.mdc` (cả mục Read scope), `customer-data-access` · phía db: `db.mdc` § Schema authority, `inla-s-db-schema` (s3 không có DB — `s3.mdc` § Tech Stack/Forbidden) |
| Đường gọi nội bộ s3 ↔ quotation (`deleteQuotationObjects`, `checkStorageAccess`) | `s3.mdc`, `quotation.mdc`, skill `s3-auth-access`, `s3-storage-access`, `s3-module` · `backend-structure` · `review-checklists.md` · `terraform/references/api-stack.md` · `references/inla-rules-context.md` |
| Frontend đọc `../backend/<module>/openapi.yaml` (điều kiện kích hoạt, bảng tra module) | `00-frontend-scope.mdc`, `frontend-specialist.mdc`, `frontend-api-auth`, `frontend-api-contract` |
| Chủ sở hữu `contracts/`, `document/` | rule của **mọi** agent đang nhắc tới đường dẫn đó (grep tên đường dẫn) |

## Format Cursor

### Rule `.mdc`

```markdown
---
description: <một câu: rule này cho ai, khi nào>
globs:                # để trống, hoặc pattern file cho Auto Attached
alwaysApply: true     # true = luôn nạp; false = theo globs hoặc agent tự chọn theo description
---
```

- Cursor nạp `.cursor/rules` của **workspace đang mở** (và rule lồng trong thư mục con khi agent đụng file ở đó). Rule ở thư mục cha **không** được nạp → đừng dựa vào nó; chép ý cần thiết vào rule của agent.
- Giữ rule ngắn; quy trình chi tiết / template / bảng tra → skill.

### Skill `SKILL.md`

```markdown
---
name: <kebab-case, duy nhất trong workspace>
description: <làm gì>. Use when <tình huống, từ khóa VI/EN user hay dùng>.
---
```

- Tài liệu tra cứu dài → `references/*.md`, link tương đối từ `SKILL.md`.
- Link tương đối tính từ **thư mục chứa file**; kiểm tra đủ số `../`.

## Template: agent module backend mới

Khi thêm module `backend/<m>/` (vd. `s3`), tạo/đối chiếu:

- `INLA-S/backend/<m>/.cursor/rules/<m>.mdc` với các mục: identity + workspace · Mandatory refusal (câu `Tôi là agent của backend <m>, tôi không thể chỉnh sửa file nằm ngoài scope!`) · Allowed without refusal · Implementation gate · Tech stack · Authorization · Scope (write) · API Spec Ownership · Patterns · Contract (read-only) · Quality · Forbidden · Skills.
- Skills: `<m>-module` (hub), `<m>-api-change`, `<m>-auth-access`, domain/data skill, và bản chép `plan-before-implement`.
- Sau đó cập nhật toàn bộ dòng «Danh sách module backend» trong bảng đồng bộ ở trên.

Mẫu tham khảo tốt nhất hiện có: `INLA-S/backend/customer/.cursor/rules/customer.mdc` và `INLA-S/backend/s3/.cursor/rules/s3.mdc`.

## Không làm

- Không viết code ứng dụng, không tạo file ngoài bộ rules (trừ khi user yêu cầu).
- Không bịa output Terraform, route, env var, tên Lambda. Chưa chắc → ghi chú «cần kiểm tra trong repo».
- Không đổi câu từ chối, không nới quyền ghi của agent nếu user chưa quyết.
