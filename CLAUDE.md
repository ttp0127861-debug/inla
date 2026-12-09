# INLA

Repo `INLA/` gồm các sub-project (`INLA-S`, sau này `INLA-Q`, `INLA-M`). Mỗi phần được điều khiển bởi Cursor agents qua `.cursor/rules/*.mdc` và `.cursor/skills/**`.

## Quy tắc làm việc

1. **Ngôn ngữ:** trao đổi với user bằng **tiếng Việt**.
2. **Hỏi hiểu ≠ lệnh làm.** User hỏi «bạn hiểu không?», «confirm», «khoan…» → chỉ diễn giải lại + liệt kê file định sửa + điểm chưa chắc, rồi chờ approve. Không sửa file trong turn đó.
3. **Trước khi sửa nhiều file:** nêu danh sách file sẽ chạm, nội dung đổi, điều **không** làm, và câu hỏi mở; chờ approve. Bỏ bước này khi user đã ra lệnh rõ phạm vi.
4. **Không bịa sự thật về hệ thống** (output Terraform, route, env var, module đã/chưa làm gì). Thiếu thông tin → hỏi hoặc ghi chú cho user kiểm tra.
5. **Tự commit và push lên `main`** khi việc đã xong và đã chạy kiểm tra ở bảng dưới; không cần hỏi lại, không tạo nhánh hay PR. Chỉ commit file của việc đang làm, không kèm thay đổi dở dang khác của user trong working tree. Không force push. `terraform apply/destroy` và `deploy-*.bat` do user chạy; migrate/seed chỉ chạy khi user yêu cầu.

## Cấu trúc

INLA-S (Sales): phần mềm báo giá thùng carton.

- `INLA-S/frontend/` — React 19, TypeScript, Vite, Tailwind v4.
- `INLA-S/backend/{users,customer,quotation,configuration,s3}/` — Lambda Node ≥ 20 CommonJS; mỗi module sở hữu `openapi.yaml`, là hợp đồng API duy nhất.
- `INLA-S/backend/db/` — Neon Postgres; `SCHEMA.md` là nguồn chuẩn, đổi schema bằng migration mới.
- `INLA-S/document/` — đặc tả nghiệp vụ; `INLA-S/terraform/` — AWS; `terraform/` (gốc) — GitHub repo.

## Viết code ứng dụng

Claude Code không tự nạp rule Cursor. **Trước khi sửa, đọc rule của vùng đó** (và skill liên quan trong `.cursor/skills/` cùng thư mục):

| Vùng sửa | Đọc trước |
|---|---|
| `INLA-S/frontend/` | `INLA-S/frontend/.cursor/rules/*.mdc`; sửa màn hình → thêm `INLA-S/document/ui/{MODULE}/{NN}/` |
| `INLA-S/backend/<module>/` | `INLA-S/backend/<module>/.cursor/rules/*.mdc`; viết SQL → thêm `backend/db/SCHEMA.md` |
| `INLA-S/terraform/` | `INLA-S/terraform/.cursor/rules/terraform.mdc` |

- **Báo cáo** (`frontend/src/pages/reports/`, `api/reports.ts`, `GET /reports/*` ở backend quotation, `document/ui/RPT/`): nạp skill `inla-reports` và `inla-ux-design` (`.claude/skills/`) trước khi làm. Việc look and feel, thiết kế lại màn hoặc dashboard khác: nạp `inla-ux-design`.
- **Áp dụng:** stack, pattern, quy ước, điều cấm kỹ thuật, quyền sở hữu hợp đồng, cổng plan, regression gate.
- **Không áp dụng:** vai trò và ranh giới workspace của agent Cursor (câu từ chối, «chỉ sửa trong module X», orchestrator cấm sửa code). Claude Code làm được việc xuyên frontend/backend/db trong phạm vi user giao.
- `INLA-S/document/` (gồm `document/ui`): tự cập nhật khi việc đang làm đổi nghiệp vụ, field, luật hoặc hành vi màn hình, để tài liệu khớp code; nêu file tài liệu đã sửa khi báo xong. Không viết lại hay đổi nghiệp vụ trong tài liệu ngoài phạm vi việc được giao. `contracts/`: user làm tay.
- Đổi field/validation API: sửa `openapi.yaml`, handler và frontend trong cùng việc.
- Rule và code lệch nhau → báo user, không tự chọn bên nào.

## Kiểm tra trước khi báo xong

Chạy trong thư mục của phần đã sửa, báo đúng kết quả:

| Phần | Lệnh |
|---|---|
| frontend | `npm test`, `npm run lint`, `npm run build` |
| backend `users`, `customer`, `quotation`, `configuration`, `s3` | `npm test` |
| backend `db` | chưa có script test — nói rõ là chưa kiểm tra tự động |
| terraform | `terraform fmt -check`, `terraform validate` |
| `.github/` (workflow, script) | `node --test ".github/scripts/*.test.mjs"` ở gốc repo; `actionlint` cho file trong `.github/workflows/` |

## Chiến lược test (unit test, IT, SIT)

Ba tầng, phạm vi tăng dần: **SIT > IT > UT**. Mỗi hành vi kiểm ở **đúng một tầng thấp nhất kiểm được nó**; tầng cao hơn không lặp lại.

| Tầng | Vị trí | Kiểm gì |
|---|---|---|
| UT | `INLA-S/frontend` (vitest), `INLA-S/backend/<module>/test` (node:test) | **Validation** (rule giá trị, bắt buộc, độ dài, cặp cờ, khóa nút theo dữ liệu, xử lý lỗi của UI, idempotency phía client). Nhiều case, mock phụ thuộc ngoài |
| IT | `INLA-S/it` (gọi API dev, không trình duyệt) | **Bảo mật: role, quyền, phạm vi dữ liệu, token** (role × endpoint × trạng thái) kiểm trực tiếp trên API; hợp đồng và dữ liệu sau thao tác qua nhiều bước |
| SIT | `INLA-S/sit` (Playwright, UI thật trên dev) | UI/UX mà UT không kiểm được (điều hướng thật, upload S3, layout, phiên) và **happy case / main flow của mọi chức năng** (danh sách ở `INLA-S/sit/MAIN-FLOWS.md`) |

- **Validation không làm ở IT hay SIT.** Case validation đang nằm ở IT/SIT thì chuyển thành UT: viết UT trước, chạy pass, rồi mới xóa case IT/SIT tương ứng.
- **Ngoại lệ validation cần DB thật** (trigger, ràng buộc unique/check, race): giữ ở IT; IT không làm được thì SIT. Ghi lý do ngắn trong test hoặc README của bộ đó.
- **Role/quyền không làm ở SIT** (route guard UI đã có UT): kiểm ở IT bằng API; SIT chỉ giữ tối đa một case nối dây thật nếu UT không phủ được.
- **Mọi chức năng** có ít nhất một happy case hoặc main flow ở SIT. Thêm chức năng mới thì cập nhật `MAIN-FLOWS.md`.
- Thêm hoặc đổi test: xác định tầng theo bảng trên trước, không thêm vào SIT chỉ vì «tiện». Case tạo dữ liệu thật ở SIT tốn quota mã báo giá, nên gộp nhiều kiểm tra vào một lần gửi khi được.

## Review PR

Review một PR hoặc diff thì dùng 3 skill trong `.claude/skills/`: `inla-code-review` (đúng sai, nghiệp vụ, test), `inla-security-review` (quyền, dữ liệu, SQL) và `inla-cross-module-consistency` (frontend ↔ `openapi.yaml` ↔ handler ↔ `SCHEMA.md` ↔ terraform ↔ đặc tả). Workflow `claude-review.yml` dùng đúng 3 skill này.

## Chuẩn bị production (go-live)

Bàn, viết tài liệu hoặc lập/review plan chạy production: nạp skill `inla-golive` (điều phối, luật chung, bộ tài liệu `INLA-S/document/golive/`) rồi skill vai liên quan: `inla-pm`, `inla-architect`, `inla-ba`, `inla-qa-lead`, `inla-ops`, `inla-director` (hỗ trợ user trong vai giám đốc phát triển soạn/review/trình plan cho INLA). Việc này chỉ tạo tài liệu và plan, không sửa code, terraform hay test.

## Bảo trì Cursor rules/skills

Khi việc là review/sửa/thêm `.cursor/rules` hoặc `.cursor/skills`: dùng skill `cursor-rules-authoring` / `cursor-rules-review` và đọc `.claude/skills/cursor-rules-authoring/references/inla-rules-context.md` (quy ước, bảng agent, quyết định đã chốt, việc cần kiểm tra). Trong việc đó chỉ sửa rules/skills, không viết code ứng dụng.

- `CLAUDE.md` và `.claude/` là của Claude Code — không chép thành rule Cursor.
- **Chuyển bản nguồn sang repo:** nén **nội dung** thư mục bản nguồn, giải nén đè vào `INLA/`. Giải nén không xóa file → file/thư mục rules bị xóa hoặc đổi tên phải có đường dẫn **cũ** trong `cleanup-removed-cursor-files.ps1`; user chạy script đó sau khi giải nén (mặc định chạy thử, `-Apply` mới xóa).
