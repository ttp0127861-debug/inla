# INLA

Repo `INLA/` gồm các sub-project (`INLA-S`, sau này `INLA-Q`, `INLA-M`). Mỗi phần được điều khiển bởi Cursor agents qua `.cursor/rules/*.mdc` và `.cursor/skills/**`.

## Quy tắc làm việc

1. **Ngôn ngữ:** trao đổi với user bằng **tiếng Việt**.
2. **Hỏi hiểu ≠ lệnh làm.** User hỏi «bạn hiểu không?», «confirm», «khoan…» → chỉ diễn giải lại + liệt kê file định sửa + điểm chưa chắc, rồi chờ approve. Không sửa file trong turn đó.
3. **Trước khi sửa nhiều file:** nêu danh sách file sẽ chạm, nội dung đổi, điều **không** làm, và câu hỏi mở; chờ approve. Bỏ bước này khi user đã ra lệnh rõ phạm vi.
4. **Không bịa sự thật về hệ thống** (output Terraform, route, env var, module đã/chưa làm gì). Thiếu thông tin → hỏi hoặc ghi chú cho user kiểm tra.

## Bảo trì Cursor rules/skills

Khi việc là review/sửa/thêm `.cursor/rules` hoặc `.cursor/skills`: dùng skill `cursor-rules-authoring` / `cursor-rules-review` và đọc `.claude/skills/cursor-rules-authoring/references/inla-rules-context.md` (quy ước, bảng agent, quyết định đã chốt, việc cần kiểm tra). Trong việc đó chỉ sửa rules/skills, không viết code ứng dụng.

- `CLAUDE.md` và `.claude/` là của Claude Code — không chép thành rule Cursor.
- **Chuyển bản nguồn sang repo:** nén **nội dung** thư mục bản nguồn, giải nén đè vào `INLA/`. Giải nén không xóa file → file/thư mục rules bị xóa hoặc đổi tên phải có đường dẫn **cũ** trong `cleanup-removed-cursor-files.ps1`; user chạy script đó sau khi giải nén (mặc định chạy thử, `-Apply` mới xóa).
