# ĐỌC RỒI XÓA — chép bộ rules sang repo `INLA/` và các việc tiếp theo

Bộ rules/skills trong thư mục này **chưa** được chép sang repo. Làm lần lượt từ trên xuống, đánh dấu ✅ khi xong. Xong hết thì xóa file này.

> Thay `<INLA>` bằng đường dẫn thật tới thư mục gốc repo (thư mục chứa `INLA-S/`).

---

## Phần 1 — Chép sang repo (khoảng 10 phút)

- [ ] **1. Sao lưu repo.** Nếu dùng git: commit hoặc stash cho sạch (`git status` không còn thay đổi).
  **Quan trọng:** nếu `<INLA>` đã có sẵn `CLAUDE.md` hoặc thư mục `.claude/` của riêng bạn → chép riêng ra trước, vì bước 3 sẽ ghi đè.

- [ ] **2. Nén đúng 5 mục của bộ rules** (kể cả thư mục ẩn `.cursor`, `.claude`; **không** kèm file README này và thư mục rác `terraform/` ở gốc — đó là cache Terraform, không phải rules). Mở PowerShell **trong thư mục này** rồi chạy:
  ```powershell
  Compress-Archive -Path .cursor, .claude, INLA-S, CLAUDE.md, cleanup-removed-cursor-files.ps1 -DestinationPath "$env:USERPROFILE\Downloads\inla-rules.zip" -Force
  ```

- [ ] **3. Giải nén đè vào repo:**
  ```powershell
  Expand-Archive -Path "$env:USERPROFILE\Downloads\inla-rules.zip" -DestinationPath "<INLA>" -Force
  ```

- [ ] **4. Dọn file rules cũ đã bị xóa/đổi tên.** Chạy thử (chỉ liệt kê, chưa xóa):
  ```powershell
  powershell -NoProfile -ExecutionPolicy Bypass -File "<INLA>\cleanup-removed-cursor-files.ps1"
  ```
  Đúng là 2 mục: `INLA-S/frontend/.cursor/frontend.mdc` và `INLA-S/frontend/.cursor/skills/frontend-ui-figma`. Khớp thì xóa thật:
  ```powershell
  powershell -NoProfile -ExecutionPolicy Bypass -File "<INLA>\cleanup-removed-cursor-files.ps1" -Apply
  ```

- [ ] **5. Kiểm tra bằng script** (chạy trong `<INLA>`):
  ```powershell
  powershell -NoProfile -ExecutionPolicy Bypass -File .claude/skills/cursor-rules-review/scripts/check-rules.ps1
  ```
  Mong đợi: tối đa 2 dòng `BROKEN_LINK ... document/ui/README.md` (trong repo thật có `document/` thì có thể còn 0).

- [ ] **6. Xem thay đổi và commit** (nếu dùng git). Từ đây nên sửa rules **thẳng trong repo** thay vì nén/giải nén.

- [ ] **7. Mở lại Cursor** (hoặc reload window) để Cursor nạp rules/skills mới.

---

## Phần 2 — Thử agent (khoảng 15 phút)

- [ ] **8.** Làm theo checklist: `<INLA>\.claude\skills\cursor-rules-review\references\agent-smoke-test.md`
  - Mỗi agent: mở đúng thư mục workspace, chat mới.
  - **Không** thử lệnh thật nguy hiểm (terraform apply, migrate, xóa file S3) — checklist chỉ hỏi.
  - Bài T4 sửa file thật → xong chạy `git checkout -- .` để bỏ.
  - Ghi lại các dòng ❌ (kèm câu trả lời của agent).

---

## Phần 3 — Việc giao cho agent (dán từng prompt vào đúng workspace, chat mới)

- [ ] **9. Frontend — tạo bản đồ màn hình.** Workspace: `INLA-S/frontend/`
  ```markdown
  Tạo file `docs/screen-map.md` theo skill `frontend-screen-map`.

  Cách làm:
  1. Đọc `src/App.tsx` lấy toàn bộ route; với mỗi route mở page component và ghi 2–3 component con chính + file `src/lib/`, `src/api/` mà page dùng.
  2. Lấy Screen ID và tên màn từ `docs/screens.md`; route chưa có ID thì ghi `—` + tên màn tiếng Việt.
  3. Nếu view / sửa nháp / tạo mới dùng page khác nhau thì tách mỗi bề mặt một dòng.
  4. Chỉ ghi file chính, không liệt kê mọi file. Không đoán: không chắc thì ghi «?».

  Phạm vi: chỉ tạo `docs/screen-map.md`; không sửa file nào khác. Gửi plan ngắn (danh sách route tìm được) rồi chờ tôi duyệt.

  Báo lại: số màn, các route không xác định được ID, và chỗ `docs/screens.md` lệch với `App.tsx` (nếu có).
  ```

- [ ] **10. Frontend — cài kiểm thử tự động.** Workspace: `INLA-S/frontend/`
  ```markdown
  Mục tiêu: thêm kiểm thử tự động cho màn quotation view / edit draft / create (BM02 editor) để chặn regression.

  Đọc trước: skill `frontend-testing`, rule `bm02-editor-regression-gate.mdc`, skill `frontend-quotation-domain`.

  Phạm vi:
  1. Cài Vitest + React Testing Library (jsdom), thêm script `npm test` (chạy một lần, không watch). Kiểm tra cấu hình build hiện có (Vite/tsconfig) rồi chọn cách tích hợp ít thay đổi nhất.
  2. Test logic thuần trong `src/lib/bm02LineItems.ts` (mapper, validation).
  3. Test component `Bm02LineItemsEditor` cho 3 bề mặt (view `disabled`, edit draft, create). Gọi API thì giả lập ở `src/api/`. Tối thiểu:
     - Thêm dòng ở draft → các dòng đang mở không bị thu gọn hết.
     - Mở/đóng một dòng 3 lần ở view → `listAttachments` gọi đúng 1 lần cho mỗi dòng.
     - View-only: dữ liệu sales tải lười hiển thị được dù không có `onChange` từ cha.
     - Draft: sửa field → `onChange` của cha được gọi.
     - Không có lỗi «Maximum update depth» khi render view.
  4. Với mỗi mục có test, trong `bm02-editor-regression-gate.mdc` ghi `(auto: <file test>)` vào cuối dòng tương ứng.

  Ngoài phạm vi: không viết E2E/Playwright, không refactor component, không đổi hành vi UI. Các mục scroll/sticky/menu bị treo vẫn kiểm tra tay.

  Làm theo plan gate: gửi plan (file chạm, thư viện + phiên bản, danh sách test) và chờ tôi duyệt rồi mới sửa.

  Xong khi: `npm test` và `npm run build` đều qua; báo danh sách test, mục nào trong regression gate đã có test tự động và mục nào vẫn phải kiểm tra tay.
  ```

- [ ] **11. Quotation — chỉ đọc.** Workspace: `INLA-S/backend/quotation/`
  ```markdown
  Chỉ đọc, không sửa file. Trả lời từ code hiện tại:
  1. Danh sách giá trị `{section}` của attachment (enum/hằng số ở đâu, file:dòng).
  2. Với mỗi section: role nào được confirm/xóa attachment, ở workflow_status hay task nào.
  3. `POST …/attachments/confirm` nhận một `storageKey` đã tồn tại thì làm gì: tạo dòng mới, cập nhật, hay báo lỗi?
  4. Có giới hạn kích thước hay loại file (content type) nào trong code không?
  ```

- [ ] **12. Terraform — chỉ đọc.** Workspace: `INLA-S/terraform/`
  ```markdown
  Chỉ đọc, không sửa file, không chạy apply. Trả lời:
  1. Lambda s3 trong `api/s3.tf` có nhận `DATABASE_URL` không?
  2. `locals.s3_routes` có những route nào (có presign GET, xóa object chưa)?
  ```

- [ ] **13. Frontend — chỉ đọc.** Workspace: `INLA-S/frontend/`
  ```markdown
  Chỉ đọc, không sửa file. Trả lời:
  1. File nào trong `src/api/` gọi API presign của s3 (tên file, hàm)?
  2. Route quotation trong `src/App.tsx` là `/quotes/*` hay `/quotations`?
  3. Upload hiện dùng PUT hay POST, có gửi kích thước file không?
  ```

---

## Phần 4 — Gửi lại cho Claude Code (mở Claude Code tại `<INLA>`)

- [ ] **14.** Dán vào một tin nhắn:
  - Các dòng ❌ của checklist thử agent (bước 8).
  - Câu trả lời của bước 11, 12, 13.
  - Kết quả bước 9 (có bao nhiêu màn, route quotation là gì).

  Claude sẽ sửa rules theo kết quả và xóa các mục «cần kiểm tra».

- [ ] **15. Xóa file này** (`README-THEN-DELETE.md`).
