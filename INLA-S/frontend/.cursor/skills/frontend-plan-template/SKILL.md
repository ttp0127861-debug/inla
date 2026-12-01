---
name: frontend-plan-template
description: Plan template and approval wording for the frontend plan gate. Use whenever posting a plan — lên plan, kế hoạch. Before drafting a plan that touches a screen, read that screen's rules in document/ui (skill frontend-screen-ui-spec).
---

# Frontend implementation plan

## Trước khi viết plan

Nếu plan đụng một màn (page, route, layout, form, bảng, modal, validation, nút, phân quyền): làm mục **Bắt buộc trước plan và trước khi sửa code** trong skill `frontend-screen-ui-spec` trước. Trong plan, liệt kê file `../document/ui/…` đã đọc và rule ràng buộc thay đổi. Chưa đọc thì chưa đăng plan.

## Template

```markdown
## Mục tiêu
[One sentence on what "done" means]

## Giả định / đã làm rõ
[Bullets, or "Chưa rõ — cần confirm:" with questions]

## Phạm vi
- In scope: …
- Out of scope: …

## Cách làm (tóm tắt)
1. …
2. …

## File dự kiến chạm
- `path` — …

## Đã đọc (bắt buộc nếu đụng màn)
- `../document/ui/{MODULE}/{NN}/…` — rule ràng buộc: …

## Kiểm tra sau khi làm
- [ ] `npm test` (nếu `package.json` có script `test`) — test thêm/sửa: …
- [ ] `npm run build` / `tsc -b` / …
- [ ] Sửa regression → test mới chặn lỗi đó (skill `frontend-testing`), hoặc lý do không test được + dòng checklist tay

## Câu hỏi / lựa chọn (nếu có)
[Options for user to confirm]
```

When the task writes per-screen UI specs, list paths under `../document/ui/` (rule `02-document-ui-write-scope.mdc`, skill `frontend-screen-ui-spec`). That tree is in write scope; `../document/` outside `ui/` is not. Plan gate still applies.

End with: **"Bạn confirm plan này (hoặc chỉnh lại) để mình bắt đầu sửa code?"**

## When requirements are unclear

- Do **not** assume missing product, API, UX, or scope details.
- Use **AskQuestion** when choices are discrete; otherwise list options and ask the user to pick.
- If the prompt is too vague to plan safely, say what is missing before any plan is final.

## What counts as approval

The user, in this thread:

- Confirms the plan ("ok", "confirm", "approve", "làm đi", "triển khai", "go ahead", …), or
- Answers your listed choices so the plan is no longer blocked, or
- Says to proceed with the stated scope.

After approval, implement the **approved** plan only; if scope changes mid-flight, pause and post a short delta plan for confirm.
