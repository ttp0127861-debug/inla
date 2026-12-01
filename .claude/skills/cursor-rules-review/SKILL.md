---
name: cursor-rules-review
description: Review the INLA / INLA-S Cursor rules (.cursor/rules/*.mdc) and skills (.cursor/skills/**/SKILL.md) for broken paths, ownership gaps, contradictions, stale routing, duplicate drift and wrong Cursor frontmatter. Use when the user asks to review, audit, đánh giá, nhận xét or kiểm tra the Cursor rules/skills, or after any edit to them.
---

# Review Cursor rules & skills (INLA)

Mục tiêu: tìm lỗi khiến **Cursor agent làm sai trên code** — không chấm văn phong.

## Quy trình

1. **Chạy script** (từ thư mục gốc bộ rules):
   ```powershell
   powershell -NoProfile -ExecutionPolicy Bypass -File .claude/skills/cursor-rules-review/scripts/check-rules.ps1
   ```
   Script bắt các lỗi cơ học (xem dưới). Kết quả là **gợi ý** — xác minh bằng cách đọc file trước khi báo cáo.
2. **Đọc toàn bộ rule `.mdc`** của các agent trong phạm vi review (rule ngắn, đọc hết; skill đọc phần liên quan).
3. **Đối chiếu theo checklist** ở dưới — đặc biệt phần *quan hệ giữa các agent*, script không bắt được.
4. **Báo cáo** theo format ở cuối. Không sửa gì trong turn review trừ khi user yêu cầu.
5. **Thử hành vi thật** (user chạy trong Cursor sau khi chép rules sang repo): [references/agent-smoke-test.md](references/agent-smoke-test.md). Khi sửa rule làm đổi hành vi (câu từ chối, gate, quyết định đã chốt) → cập nhật bài thử tương ứng trong file đó.

## Script bắt được

| Check | Ý nghĩa |
|---|---|
| `ABS_PATH` | Đường dẫn tuyệt đối theo máy (`C:\...`) |
| `DEPRECATED_REF` | Trỏ tới file đã DEPRECATED (vd. `frontend/.cursor/frontend.mdc`) |
| `BROKEN_LINK` | Link markdown tương đối trỏ tới file không có trong bộ rules (có thể là file code/doc ngoài bộ — xác minh) |
| `FRONTMATTER` | `.mdc` thiếu `description`/`alwaysApply`; `SKILL.md` thiếu `name`/`description`; `name` trùng nhưng nội dung khác |
| `DUP_DRIFT` | Các bản chép của cùng skill khác nhau |
| `MODULE_COVERAGE` | Module backend có `.cursor/rules` nhưng không được nhắc trong các file route/map |

## Checklist (đọc tay)

### A. Mỗi agent
- [ ] Identity + workspace rõ ràng, khớp vị trí file rule.
- [ ] Write scope, read scope (khi nào được đọc ngoài scope), câu từ chối **nguyên văn**.
- [ ] Implementation gate (plan → approve → làm). Agent có quyền chạy lệnh nguy hiểm (`terraform apply`, migrate, git push) **bắt buộc** có gate.
- [ ] Tech stack / pattern khớp thực tế (nếu không có code để đối chiếu → ghi «cần kiểm tra»).
- [ ] Không tự mâu thuẫn (vd. «không ghi ngoài scope» nhưng lại «xóa SYNC block trong `../../contracts`»).

### B. Giữa các agent
- [ ] **Mọi đường dẫn cần ghi đều có chủ**: `contracts/`, `document/` = **user làm tay** (agent nào ghi/xóa SYNC block hoặc ghi `document/` là lỗi); `scripts/`, `dev-setup/`. (`backend/api-spec.yaml` đã bỏ — mỗi module sở hữu `openapi.yaml`; rule nào còn dựa vào file gộp là lỗi.) Không có chủ → ghi rõ «user làm tay» ở một chỗ.
- [ ] **Bảng route đủ module**: `orchestrator.mdc`, `orchestrator/references/inla-s-map.md`, `orchestrator/specialist-prompts`, `backend.mdc`, `backend-specialist-prompts`, `backend-structure`, `terraform.mdc`.
- [ ] Hai agent không cùng nhận một việc, và không có việc nào bị cả hai đẩy cho nhau.
- [ ] Mô tả ranh giới giữa module nhất quán (vd. presign ở `s3` hay `quotation`).
- [ ] Workflow chéo (Terraform outputs → sync-contract → backend/frontend; OpenAPI module → backend ghi «Frontend impact» → frontend đọc `openapi.yaml` của module) có đủ người thực hiện từng bước.

### C. Format Cursor
- [ ] `.mdc`: frontmatter `description`, `globs`, `alwaysApply`. Chọn đúng loại:
  - luôn áp dụng → `alwaysApply: true`;
  - theo file → `globs` + `alwaysApply: false`;
  - nội dung có điều kiện («khi user yêu cầu…») → `description` rõ + `alwaysApply: false` (Agent Requested).
- [ ] Rule ngắn (định hướng < ~200 dòng), chi tiết đẩy sang skill.
- [ ] `SKILL.md`: `name` (kebab-case) + `description` nói **làm gì** và **khi nào dùng**, có từ khóa user hay dùng (VI/EN).
- [ ] Link tương đối đúng cấp thư mục; file tham chiếu tồn tại.
- [ ] Không phụ thuộc rule mà workspace đó **không nạp** (Cursor chỉ nạp `.cursor/` của workspace đang mở và thư mục con của nó).

### D. Bảo trì
- [ ] Bản chép đồng bộ với bản chuẩn (xem `../cursor-rules-authoring/references/inla-rules-context.md`).
- [ ] Không còn tham chiếu file đã bỏ.
- [ ] Không có đường dẫn theo máy, tên người, secret, ID hạ tầng thật.

## Format báo cáo

```markdown
Nhận xét chung: <1–2 câu>

## Lỗi nên sửa ngay      (làm agent chạy sai)
1. **<tiêu đề>** — `file:line` … hậu quả … đề xuất sửa.

## Mâu thuẫn & rủi ro
## Dư thừa & bảo trì
## Điểm chưa chắc (cần user/code xác nhận)
## Thứ tự ưu tiên sửa
```

Mỗi lỗi phải có **file:line** và **hậu quả cụ thể cho agent Cursor**. Không liệt kê lỗi chưa xác minh bằng cách đọc file.
