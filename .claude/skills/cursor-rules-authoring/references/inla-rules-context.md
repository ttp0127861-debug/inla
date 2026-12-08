# Bối cảnh bảo trì Cursor rules/skills INLA

Nạp file này khi review/sửa `.cursor/rules/*.mdc` hoặc `.cursor/skills/**` (skill `cursor-rules-authoring`, `cursor-rules-review`). **Trong phạm vi việc này**, Claude Code chỉ review/sửa/bổ sung rules/skills — **không** viết code ứng dụng.

## Nghiệp vụ (user xác nhận 2026-11-27)

- **INLA-S = Sales (bán hàng)** — phần mềm quản lý **báo giá thùng giấy carton**.
- Cốt lõi: SALES nhập thông tin sản phẩm theo yêu cầu khách hàng (dòng báo giá, biểu mẫu BM02); các bộ phận kiểm tra **kỹ thuật (R&D), chất lượng (QA), phương án sản xuất**, rồi đề xuất **giá cho một đơn vị sản phẩm** (kế toán, giám đốc duyệt).
- Kèm theo: báo cáo, đánh giá, nhận xét, tổng hợp quy trình xử lý, kết quả báo giá, **SLA từng phòng ban**; quản trị và vận hành hệ thống cơ bản (người dùng/role, khách hàng).
- INLA-Q, INLA-M: chưa rõ nghiệp vụ — hỏi user khi bắt đầu.
- Trong rules Cursor, bối cảnh này chỉ ghi **một câu** ở `INLA-S/.cursor/rules/orchestrator.mdc` (user chọn để tiết kiệm token) — không thêm vào rule luôn bật của agent khác.

## Bản nguồn và repo thật

- Thư mục bản nguồn **ánh xạ 1-1** với repo `INLA/`: `./.cursor/` = `INLA/.cursor/`, `./INLA-S/...` = `INLA/INLA-S/...`. Khi đã giải nén vào `INLA/`, chính repo là nơi sửa.
- Code thật (`backend/*/src`, `frontend/src`, `terraform/*.tf`, `document/`) có thể không có trong bản nguồn. Khẳng định về code chưa đọc được → ghi *cần kiểm tra trong repo*.
- Không bịa output Terraform, route, env var, tên Lambda.
- Sau khi sửa: chạy `.claude/skills/cursor-rules-review/scripts/check-rules.ps1` (chỉ quét thư mục `.cursor/`).
- Xóa/đổi tên file rules/skills → thêm đường dẫn **cũ** vào `cleanup-removed-cursor-files.ps1` (gốc, nhóm theo sub-project).

## Quy ước

- **Đường dẫn:** tương đối từ root `INLA/` (vd. `INLA-S/backend/quotation`) hoặc từ workspace agent (vd. `../../contracts/...`). Không dùng đường dẫn tuyệt đối theo máy.
- **Mỗi agent = một workspace.** Mỗi rule agent có: identity, write scope, read scope, câu từ chối nguyên văn, implementation gate, tech stack, forbidden.
- **Mỗi đường dẫn ghi được có đúng một agent sở hữu** (hoặc «user làm tay»).
- **Nhiều sub-project (INLA-S, sau này INLA-Q, INLA-M):** `INLA/.cursor/` chỉ chứa rule/skill **chung** cho mọi sub-project; rule/skill riêng nằm trong `INLA-<X>/…/.cursor/`. Không thêm nội dung riêng INLA-S vào `INLA/.cursor/`. `check-rules.ps1` § MODULE_COVERAGE đang hard-code `INLA-S/` — mở rộng khi có sub-project mới.
- **Tiết kiệm token:** mô tả skill (`description`) **một dòng**, dạng «làm gì. Use when/for … — từ khóa VI», ~100–180 ký tự (mô tả được gửi mỗi request). Rule luôn bật **không** liệt kê lại danh sách skill — chỉ ghi skill **bắt buộc** kèm điều kiện. Nội dung chi tiết đặt trong skill, không đặt trong rule `alwaysApply: true`.
- **Bản chuẩn của file bị chép nhiều nơi:**
  - `plan-before-implement` → `INLA-S/backend/.cursor/skills/plan-before-implement/SKILL.md`; bản trong `db/ users/ customer/ quotation/` giống hệt; bản `s3/` chỉ khác dòng cuối.
  - Sửa bản chuẩn → đồng bộ bản chép trong **cùng** thay đổi.

## Bảng agent

| Agent | Workspace (từ `INLA/`) | Rule chính | Ghi được | Câu từ chối |
|---|---|---|---|---|
| Orchestrator INLA-S | `INLA-S/` | `.cursor/rules/orchestrator.mdc` | chỉ `.cursor/rules/*.mdc`, `.cursor/skills/orchestrator/**` | Tôi là orchestrator, tôi không được phép sửa code. |
| Backend orchestrator | `INLA-S/backend/` | `.cursor/rules/backend.mdc` | chỉ `.cursor/rules/*.mdc`, `.cursor/skills/**` | Tôi là orchestrator của backend, tôi không thể chỉnh sửa files! |
| DB | `INLA-S/backend/db/` | `db.mdc` | `backend/db/**` | Tôi là agent của backend db, tôi không thể chỉnh sửa file nằm ngoài scope! |
| Users | `INLA-S/backend/users/` | `users.mdc` | `backend/users/**` | Tôi là agent của backend user, tôi không thể chỉnh sửa file nằm ngoài scope! |
| Customer | `INLA-S/backend/customer/` | `customer.mdc` | `backend/customer/**` | Tôi là agent của backend customer, tôi không thể chỉnh sửa file nằm ngoài scope! |
| Quotation | `INLA-S/backend/quotation/` | `quotation.mdc` | `backend/quotation/**` | Tôi là agent của backend quotation, tôi không thể chỉnh sửa file nằm ngoài scope! |
| S3 | `INLA-S/backend/s3/` | `s3.mdc` | `backend/s3/**` | Tôi là agent của backend s3, tôi không thể chỉnh sửa file nằm ngoài scope! |
| Frontend | `INLA-S/frontend/` | `rules/00-frontend-scope.mdc`, `01-implement-plan-gate.mdc`, `frontend-specialist.mdc`, `bm02-editor-regression-gate.mdc`, `ux-review.mdc` (tiêu chí UX, `alwaysApply: false`; Claude Scan Issues, Claude triage và Claude UX Scan trong `.github/` dùng rule này) | `frontend/**` | Tôi là agent của frontend, tôi không thể chỉnh sửa file nằm ngoài scope! |
| Terraform | `INLA-S/terraform/` | `terraform.mdc` | `terraform/**` | Tôi là agent của terraform, tôi không thể chỉnh sửa file nằm ngoài scope! |
| (chỉ khi workspace = `INLA/`) | `INLA/` | `confirm-before-act.mdc` | — | — |

`INLA-S/frontend/.cursor/frontend.mdc` (DEPRECATED) đã xóa khỏi bản nguồn (2026-11-27) — có trong `cleanup-removed-cursor-files.ps1`; không trỏ tới nó.

## Quyết định đã chốt (2026-11-27) — không đề xuất lại

- **Bỏ Figma:** skill `frontend-ui-figma` → **`frontend-ui`** (token/Tailwind/component). Tham chiếu hình ảnh = màn hình hiện có + `src/components/ui/` + `docs/screens.md`. Không thêm lại Figma; cấu hình MCP Figma user tự gỡ.
- **`contracts/` và `document/`** là tài liệu chung — **user làm tay**; ngoại lệ: agent frontend được ghi `document/ui/` (rule frontend 02). Agent khác chỉ đọc; dùng SYNC xong thì liệt kê block đã dùng để user tự xóa; `sync-contract.ps1` do user chạy.
- **Không có spec gộp ở backend.** Mỗi module (users/customer/quotation/s3) sở hữu `openapi.yaml` = hợp đồng duy nhất. `backend/api-spec.yaml`, `scripts/merge-api-spec.mjs` và `backend/package.json` đã xóa (2026-12-07); rules không nhắc tới chúng.
- **Hợp đồng chéo module:** frontend đọc `../backend/<module>/openapi.yaml` (skill `frontend-api-contract`) khi đổi tên/xóa field, đổi validation/constraint, thêm/đổi API call; backend ghi «Frontend impact». Customer/quotation đọc `../db/SCHEMA.md` trước SQL (s3 không có DB); db liệt kê module bị ảnh hưởng. Không dùng guard tự động cho hợp đồng chéo module (CI trong `.github/` chỉ chạy agent tạo/sửa/review issue và SIT).
- **Plan gate Terraform (2026-12-03, user duyệt bỏ lớp duyệt trước khi sửa):** `terraform.mdc` § Implementation gate + skill `terraform-plan-gate` (bản riêng): sửa `.tf` **không cần duyệt plan** — sửa luôn, chạy `fmt` + `validate`, báo tóm tắt (stack, resource, outputs, rủi ro destroy/replace); chỉ duyệt tóm tắt `terraform plan` (nêu destroy/replace) trước mỗi `apply`/`destroy`/`import`/state. Đóng gói zip Lambda do user làm.
- **Test frontend:** skill `frontend-testing` (Vitest + RTL, mock `src/api/`, mỗi regression đã sửa → 1 test; không E2E). Gate yêu cầu `npm test` **khi script tồn tại**. **Chỉ dùng test**, không thêm tài liệu hành vi màn hình (không đề xuất lại kiểu `frontend-screen-contract`).
- **File/ảnh:** `backend/s3` là module **duy nhất** thao tác file/ảnh (presign PUT/GET, xóa object). Module khác chỉ lưu/trả **`storageKey`**. Frontend dùng lại presigned GET trong cùng phiên trang tới khi hết hạn; cấm lưu bền. **s3 không kết nối DB (2026-12-05, user chốt):** không `inla-s-db`, không `DATABASE_URL`, không SQL. Trước mọi presign PUT/GET và xóa object, s3 **invoke đồng bộ Lambda quotation** (`{ source: "inla.s3", action: "checkStorageAccess", … }` kèm claims + Bearer, env `QUOTATION_LAMBDA_NAME`); quotation trả `{ allowed }`, luật quyền chỉ nằm ở quotation `storageAccess.js`. Không được phép → 404; invoke lỗi → 500. **Section có tệp (spec-delta `2026-12-08-attachment-sections`):** chỉ `sales`, `rnd`, `executor_consolidation`; key `qa` (tệp cũ) → get 404, put/delete 403 ngay sau khi parse key, không hỏi quotation; quotation `storageAccess.js` cũng trả `false`, `…/attachments/confirm` section `qa` → 403. `executor_intake` đã bỏ hẳn (migration `060`, user chốt 2026-12-08) → key sai → 400. GET còn đòi có dòng `quotation_attachments` khớp code, line, section, tên file. Terraform ghép tên `"${local.name_prefix}-quotation"` cho env s3 để tránh vòng phụ thuộc. **Không UUID trong key; trùng tên → ghi đè là cố ý.** Key do **client tạo**; định dạng + quy tắc `fileName` (NFC, giữ tiếng Việt) chỉ ở `s3-storage-access` § Storage key conventions. Upload dùng **presigned PUT có ký `ContentLength`**, giới hạn **50 MB/file mọi loại** (2026-12-04; frontend và quotation `validateAttachmentFile` chặn; code s3 chưa chặn — cần kiểm tra). **Xóa nháp (2026-12-04):** quotation gọi Lambda s3 qua Lambda Invoke bất đồng bộ (event nội bộ không `routeKey`, `S3_LAMBDA_NAME`) để xóa mọi object dưới `quotations/{code}/`; quotation vẫn không có S3 client. **Quyền:** ai sửa được dữ liệu của section thì upload/xóa file section đó, đúng giai đoạn đó — GET: mọi role đọc được quotation (SALES chỉ của mình); section SALES: SALES chủ khi còn `draft`; QA: không có file; R&D: chỉ R&D khi `qa_rnd_review` (tối đa 10/SKU); EXECUTOR: chỉ EXECUTOR khi `executor_consolidation` (tối đa 3/SKU, không bắt buộc, user chốt 2026-12-08); ADMIN chỉ xem; quotation `approved`/`rejected`/`closed`/`cancelled`: không ai upload/xóa (`s3-auth-access` bước 4).
- **Lưu nháp không có rule dữ liệu (2026-12-05, product owner chốt):**
  - Không rule nào chặn Lưu nháp: không độ đầy đủ, không rule nghiệp vụ, không khoảng giá trị, không độ dài, không tập giá trị, không cặp cờ, không bắt có dòng.
  - Ngoại lệ duy nhất: khách + liên hệ.
  - Vẫn giữ các giới hạn bảo mật/hợp đồng:
    - quyền Sales và quan hệ Sales–khách;
    - body, UUID, `lineNumber` duy nhất;
    - file đính kèm;
    - tối đa 200 dòng;
    - sai kiểu → 400 (UI không cho gõ ký tự sai kiểu);
    - nút khóa khi form chưa đổi.
  - Submit và mọi bước sau giữ validation đầy đủ.
  - Ghi trong `quotation.mdc` § Workflow, `frontend-quotation-change`, `frontend-screen-ui-spec`.
  - Không đề xuất thêm validate cho nháp.
- **API ghi theo node workflow (2026-12-07, user chốt):** mỗi node chỉ có **một** route ghi ở cấp báo giá, body chứa dữ liệu node đó cho **mọi dòng**: `{ lineItems: [{ lineNumber, includes<Node>Detail, … }] }` (Sales: `PUT /quotations/{code}` + `includesSalesDetail`; QA: `PUT /quotations/{code}/qa` + `includesQaDetail`, commit `864f7b7`). Đúng tập dòng, atomic, dòng `false` giữ nguyên, dòng không đổi không UPDATE, người lưu sau thắng. Không PUT theo dòng; GET theo dòng giữ để mở rộng lười. R&D chuyển theo khuôn này ở việc R&D sau; response Sales sẽ đổi sang `{ lineItems }` sau. Nguyên tắc ngắn: **GET theo SKU, PUT theo bulk.** Ghi trong `quotation.mdc` § Workflow và skill quotation `quotation-domain`, `quotation-workflow-auth`.
- **Mã báo giá (2026-12-01):** chỉ `QUO-YYMMDD-XXX-NNN`; `BG-…` bỏ hẳn, không hỗ trợ mã cũ.
- **Đã xóa (2026-12-01, user duyệt):** rule `inla-screen-description`; skill `inla-screen-ui-spec` (2 bản), `refuse-code-edits`, `backend-orchestrator`, `backend-api-spec`, `inla-s-db-scope` — trùng rule luôn bật hoặc đã được thay bằng `frontend-screen-ui-spec`. Không thêm lại. Tài liệu màn hình `document/ui` do agent frontend viết.
- **`confirm-before-act.mdc`** chỉ hiệu lực khi workspace = `INLA/`; agent ở workspace con dựa vào skill/rule riêng.
- **Ngoại lệ Small change:** lệnh rõ, diff ≤ 10 dòng, trong write scope, không chạm hợp đồng chéo module, không xóa file → làm luôn, báo file/dòng. Ghi trong `plan-before-implement` (6 bản), `01-implement-plan-gate.mdc`, và gate của `users/customer/s3/db/quotation.mdc` (db: không áp cho migration/SCHEMA/SQL). Terraform không cần ngoại lệ này (sửa `.tf` vốn không cần duyệt).
- **Quyền đọc:** customer/s3 chỉ đọc danh sách pre-approved; db/customer/s3 chỉ đọc contract khi task nhắc SYNC/env.
- **Frontend:** template plan ở skill `frontend-plan-template`. Sửa màn quotation (UX/validation/business rule) theo skill `frontend-quotation-change`: một mối quan tâm mỗi task, yêu cầu dạng bảng + «Không đổi», test trước cho rule, rule đặt ở hàm thuần `src/lib/`, refactor tách riêng.
- **Bản đồ màn hình frontend:** dữ liệu ở `frontend/docs/screen-map.md` (trong repo, agent frontend sinh từ code và cập nhật khi đổi route/page) — **không** đặt dữ liệu trong skill vì giải nén bản nguồn sẽ ghi đè. Skill `frontend-screen-map` chỉ chứa cách dùng/quy tắc. Đây là mục lục chỉ đường (màn → route → file chính), **không** phải tài liệu hành vi màn hình (user đã bỏ loại đó).

## Cần kiểm tra trong repo / user chưa chốt

1. ~~Ma trận quyền section QA/R&D theo task đang mở~~ — đã chốt: R&D theo `qa_rnd_review`, EXECUTOR theo `executor_consolidation`, QA không có tệp (2026-12-08).
2. Terraform mới có route `POST /storage/presign`; route presign GET / xóa object chưa thấy.
3. Quotation `…/attachments/confirm` nhận lại cùng `storageKey` (ghi đè) có tạo dòng trùng không.
4. Trạng thái/task cụ thể ứng với «task đang mở» cho QA/R&D (tên `{section}` đã chốt theo `attachment_section_enum`).
5. Tên file client s3 trong `frontend/src/api/`; route quotation trên frontend (`/quotations` hay `/quotes/*`) trong `App.tsx`.

## Chấp nhận

- (không có)
