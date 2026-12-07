# INLA — hướng dẫn cho agent tự động (Claude Code trên CI, Cursor)

INLA-S (Sales): phần mềm báo giá thùng carton theo **đơn giá**; không tính tổng từ đơn giá × số lượng.

## Cấu trúc

- `INLA-S/frontend/` — React 19, TypeScript, Vite, Tailwind v4.
- `INLA-S/backend/{users,customer,quotation,s3}/` — Lambda Node ≥ 20 CommonJS; mỗi module sở hữu `openapi.yaml`.
- `INLA-S/backend/db/` — Neon Postgres; `SCHEMA.md` là nguồn chuẩn.
- `INLA-S/document/` — đặc tả; `spec-deltas/` mới hơn thay phần cũ.
- `INLA-S/terraform/`, `terraform/` — hạ tầng.

## Đọc trước khi sửa

Rule nằm trong `.cursor/rules/*.mdc`, skill trong `.cursor/skills/<tên>/SKILL.md` của từng vùng:

| Vùng | Rule | Skill |
|---|---|---|
| `INLA-S/frontend/` — báo giá | `frontend-specialist`, `03-read-screen-ui-before-change`, `bm02-editor-regression-gate` | `frontend-quotation-change`, `frontend-quotation-domain`, `frontend-api-contract`, `frontend-testing`, `frontend-ui` |
| `INLA-S/frontend/` — còn lại | `frontend-specialist`, `03-read-screen-ui-before-change` | `frontend-architecture`, `frontend-api-auth`, `frontend-api-contract`, `frontend-testing`, `frontend-ui` |
| `INLA-S/backend/quotation/` | `quotation` | `quotation-domain`, `quotation-lambda-patterns`, `quotation-openapi`, `quotation-workflow-auth` |
| `INLA-S/backend/customer/` | `customer` | `customer-module`, `customer-api-change`, `customer-auth-access`, `customer-data-access` |
| `INLA-S/backend/users/` | `users` | `users-module`, `users-api-endpoint`, `users-cognito`, `users-openapi` |
| `INLA-S/backend/s3/` | `s3` | `s3-module`, `s3-api-change`, `s3-auth-access`, `s3-storage-access` |
| `INLA-S/backend/db/` | `db` | `inla-s-db-overview`, `inla-s-db-client`, `inla-s-db-schema` |

Sửa màn hình: đọc thêm `INLA-S/document/ui/{MODULE}/{NN}/`. Review hoặc quét UX frontend (Claude Scan Issues, Claude UX Scan, triage issue `ux`): theo rule `ux-review` của frontend. Viết SQL: đọc thêm `INLA-S/backend/db/SCHEMA.md`.

**Áp dụng:** stack, pattern, quy ước, điều cấm kỹ thuật, hợp đồng API, regression gate.

**Không áp dụng:** vai trò và ranh giới workspace của agent Cursor (câu từ chối, «chỉ sửa trong module X», orchestrator cấm sửa code), và bước chờ user duyệt plan — lần chạy tự động không có người duyệt.

## Quy tắc

- Đổi field hoặc validation API: sửa `openapi.yaml`, handler và frontend trong cùng thay đổi.
- Quyền theo role chỉ khai báo ở `INLA-S/frontend/src/auth/routeAccess.ts`; điều kiện bản ghi ở lib nghiệp vụ; backend tự kiểm tra mọi API.
- Mã báo giá chỉ có dạng `QUO-YYMMDD-XXX-NNN`.
- Được sửa `terraform/`, migration và `.github/`. Lần chạy tự động trên CI vẫn không sửa `.github/workflows/` (GITHUB_TOKEN không push được file workflow), cấu hình agent (`.claude/`, `.cursor/`, `AGENTS.md`, `CLAUDE.md`), `*.tfstate*`, `*.tfvars`, `.terraform/` (script `forbiddenPaths` chặn). Migration: thêm file mới, không sửa file đã có, không tự chạy migrate. Không đọc `.env`, `*.tfstate`.

## Quyết định đã chốt — không báo là lỗi, không làm ngược lại

- Báo giá theo đơn giá. Giá trị báo giá cuối, VAT, điều khoản thanh toán do EXECUTOR **nhập tay**; số lượng chỉ để tham khảo.
- Kế toán không còn trong quy trình: `draft → qa_rnd_review → executor_consolidation → director_review → approved/rejected`. ACCOUNTING chỉ đọc. `accounting_review` và `quotation_accounting_data` giữ lại để đọc lịch sử.
- Nháp chỉ SALES tạo ra được xem; ADMIN không xem và không hủy được nháp.
- Ai mở được báo giá thì xem được mọi tab, kể cả SALES xem giá. Chỉ quyền **sửa form** theo role.
- Báo giá ngoài phạm vi trả 404, không phải 403.
- Superuser / một account nhiều role: đang để bàn sau, không đề xuất.
- Kiểm tra quyền khi presign ở `s3`: user đang xử lý riêng, không báo.
- File trùng tên cùng dòng và section thì **ghi đè** là cố ý; không thêm UUID vào `storageKey`.
- Mỗi module sở hữu `openapi.yaml`; `backend/api-spec.yaml` và `api-spec:merge` là legacy.
- Không dùng Figma, không đổi framework UI/CSS/state. Không thêm E2E trong `frontend/`; SIT Playwright chỉ ở `INLA-S/sit/`, chạy tay trên dev (workflow `sit.yml`).
- `SharedPages.tsx` là trang mẫu; dữ liệu cứng trong đó không phải lỗi.

## Kiểm tra

- frontend: `npm test`, `npm run lint`, `npm run build`
- backend `users`, `customer`, `quotation`, `s3`: `npm test`
- backend `db`: chưa có script test
