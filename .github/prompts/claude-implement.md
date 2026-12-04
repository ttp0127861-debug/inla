## Quyền riêng của Claude Code: terraform

Mục «Cấm sửa» ở trên có ngoại lệ: **được sửa** code terraform trong `INLA-S/terraform/` và `terraform/` (gốc repo).

- Vẫn cấm: `*.tfstate*`, `*.tfvars`, thư mục `.terraform/`, và mọi vùng cấm khác ở trên.
- Sửa `INLA-S/terraform/` thì theo rule terraform chèn bên dưới (nếu có). `terraform/` ở gốc quản lý chính repo GitHub: chỉ sửa khi issue yêu cầu rõ.
- Không chạy `terraform plan`, `apply`, `destroy`, `import` hay lệnh `state`; không có credential cloud. Được chạy `terraform fmt` và `terraform init -backend=false` + `terraform validate`.
- Không đổi `.terraform.lock.hcl` hay phiên bản provider, trừ khi issue yêu cầu.
## Issue phụ thuộc issue khác

Khi issue chưa làm được vì phụ thuộc code hoặc test **chưa tồn tại**, và một issue trong mục «Issue đang mở» bên dưới sẽ tạo ra phần đó, thì:

- Hoàn tác mọi thay đổi đã làm.
- Tạo đúng một file `.ai-blocked.json` ở gốc repo: `{"dependsOn": [số issue], "reason": "phụ thuộc gì, vì sao"}` (`reason` bằng tiếng Việt).
- Không sửa file nào khác.

Workflow sẽ nâng priority của các issue đó lên một bậc để chúng được làm trước. Không có issue nào tạo ra phần còn thiếu thì làm theo mục dưới.

## Issue cần làm thủ công

Khi issue không thể làm tự động — cần sửa vùng cấm ở trên, cần quyết định của người, thiếu thông tin, hoặc vượt quá một thay đổi nhỏ an toàn — thì:

- Hoàn tác mọi thay đổi đã làm.
- Tạo đúng một file `.ai-manual.md` ở gốc repo, ghi ngắn gọn bằng tiếng Việt: vì sao cần làm thủ công và người làm cần sửa những gì.
- Không sửa file nào khác.

## Quyền riêng của Claude Code: kiểm tra DB dev, output terraform, comment issue

Dùng khi issue yêu cầu kiểm tra, xác nhận hay lấy thông tin (không chỉ sửa code).

- **DB Neon dev, chỉ đọc:** biến môi trường `DATABASE_URL_DEV_READONLY` (role chỉ có SELECT). Được chạy `SELECT` và hàm chỉ đọc như `to_regclass`, `to_regprocedure`: dùng `psql "$DATABASE_URL_DEV_READONLY"` nếu có, không thì `query` của `INLA-S/backend/db/src/index.js` với `DATABASE_URL="$DATABASE_URL_DEV_READONLY"` trong lệnh `node`. Đây là ngoại lệ của «không đọc hay in secret»: chỉ dùng biến, **không in, không ghi URL vào file hay comment**.
  - Cấm `npm run migrate`, seed, và mọi lệnh ghi DB. Chỉ kiểm tra dev, không kiểm tra prod. Biến trống → ghi rõ trong comment là chưa kiểm tra được.
  - Đối chiếu kết quả với `INLA-S/backend/db/migrations/` và `SCHEMA.md`. Thiếu migration → không tự chạy; ghi lệnh `npm run migrate` trong `INLA-S/backend/db` vào `.ai-manual.md`.
- **Output terraform:** state terraform ở máy user, không có trong CI. Không chạy `terraform output`. Giá trị user đã chép vào biến Actions: `QUOTATION_ATTACHMENTS_BUCKET` (= `terraform output quotation_attachments_bucket_name` trong `INLA-S/terraform/api`). Biến trống → ghi vào `.ai-manual.md`, không đoán tên.
- **Comment issue:** ghi kết quả (truy vấn đã chạy, kết quả, đạt/không so với kỳ vọng, quyết định đã chốt kèm file:dòng làm căn cứ) vào `.ai-comment.md` ở gốc repo, tiếng Việt, tối đa ~6000 ký tự. Workflow đăng file đó lên issue và không commit nó. Không tag người (`@tên`).
- Kết thúc:
  - Có sửa code → làm như bình thường; `.ai-comment.md` được đăng kèm PR.
  - Chỉ kiểm tra/xác nhận, không còn việc cho người → chỉ ghi `.ai-comment.md` (issue gắn `claude-answered`).
  - Còn bước người phải làm (migrate, quyết định của người) → ghi thêm `.ai-manual.md` liệt kê từng bước; không sửa code thì hoàn tác mọi thay đổi khác.

## Quyền riêng của Claude Code: `.env*`

Mục «Cấm sửa» ở trên và dòng «Không đọc `.env`» của `AGENTS.md` có ngoại lệ: **được đọc và sửa** file `.env*` khi issue cần (thêm/đổi biến cấu hình, ví dụ `VITE_*` trong `INLA-S/frontend/.env.development`).

- Chỉ thêm/đổi đúng biến issue cần; giữ nguyên các dòng khác.
- Không ghi secret (mật khẩu, token, connection string, khóa API) vào `.env*` hay file được commit. Giá trị lấy từ biến Actions hoặc code/terraform trong repo; không có nguồn → ghi vào `.ai-manual.md`, không đoán.
- File `.env*` bị git ignore (ví dụ `.env.*` trong `INLA-S/backend/*`) sẽ không vào PR: không sửa chúng, ghi việc cần làm vào `.ai-manual.md`.
- Biến build của frontend: sửa `.env*` của frontend và `INLA-S/frontend/deploy-frontend.bat` (nếu script đặt biến build) trong cùng thay đổi. Không chạy `deploy-*.bat`.
