# INLA — hướng dẫn cho agent tự động (Claude Code trên CI)

INLA-S (Sales): phần mềm báo giá thùng carton theo **đơn giá**; không tính tổng từ đơn giá × số lượng.

## Cấu trúc

- `INLA-S/frontend/` — React 19, TypeScript, Vite, Tailwind v4.
- `INLA-S/backend/{users,customer,quotation,s3}/` — Lambda Node ≥ 20 CommonJS; mỗi module sở hữu `openapi.yaml`.
- `INLA-S/backend/db/` — Neon Postgres; `SCHEMA.md` là nguồn chuẩn.
- `INLA-S/document/` — đặc tả; `spec-deltas/` mới hơn thay phần cũ.
- `INLA-S/terraform/`, `terraform/` — hạ tầng.

## Đọc trước khi sửa

Repo không còn rule/skill Cursor (xóa 2026-12-09). Đọc code lân cận và tài liệu của vùng để bám pattern đang dùng:

| Vùng | Đọc |
|---|---|
| `INLA-S/frontend/` | Màn gần nhất đã có; sửa màn hình → `INLA-S/document/ui/{MODULE}/{NN}/` (tra route → màn ở `INLA-S/frontend/docs/screen-map.md`) |
| `INLA-S/backend/<module>/` | `openapi.yaml` và `README.md` của module |
| `INLA-S/backend/db/` | `INLA-S/backend/db/SCHEMA.md` (cũng đọc khi viết SQL) |
| `INLA-S/terraform/` | `INLA-S/terraform/api/README.md` và file `.tf` cùng thư mục |

Review hoặc quét UX frontend (Claude Scan Issues, Claude UX Scan, triage issue `ux`): chỉ báo lỗi UX đọc ra được từ code (thiếu trạng thái tải/rỗng/lỗi, thao tác xóa/hủy/từ chối không xác nhận, lỗi API thô hiện cho người dùng, chữ tiếng Anh hoặc sai dấu, form không sửa được mà không giải thích); đặc tả màn trong `INLA-S/document/ui/` thắng tiêu chí chung. Không báo góp ý thẩm mỹ.

Lần chạy tự động không có bước chờ user duyệt plan vì không có người duyệt.

## Quy tắc

- Đổi field hoặc validation API: sửa `openapi.yaml`, handler và frontend trong cùng thay đổi.
- Quyền theo role chỉ khai báo ở `INLA-S/frontend/src/auth/routeAccess.ts`; điều kiện bản ghi ở lib nghiệp vụ; backend tự kiểm tra mọi API.
- Mã báo giá chỉ có dạng `QUO-YYMMDD-XXX-NNN`.
- Được sửa `terraform/`, migration và `.github/`. Lần chạy tự động trên CI vẫn không sửa `.github/workflows/` (GITHUB_TOKEN không push được file workflow), cấu hình agent (`.claude/`, `AGENTS.md`, `CLAUDE.md`), `*.tfstate*`, `*.tfvars`, `.terraform/` (script `forbiddenPaths` chặn). Migration: thêm file mới, không sửa file đã có, không tự chạy migrate. Không đọc `.env`, `*.tfstate`.

## Quyết định đã chốt — không báo là lỗi, không làm ngược lại

- Báo giá theo đơn giá. Giá trị báo giá cuối, VAT, điều khoản thanh toán do EXECUTOR **nhập tay**; số lượng chỉ để tham khảo.
- Kế toán không còn trong quy trình: `draft → qa_rnd_review → executor_consolidation → director_review → approved/rejected`. ACCOUNTING chỉ đọc. `accounting_review` và `quotation_accounting_data` giữ lại để đọc lịch sử.
- Nháp chỉ SALES tạo ra được xem; ADMIN không xem và không hủy được nháp.
- Ai mở được báo giá thì xem được mọi tab, kể cả SALES xem giá. Chỉ quyền **sửa form** theo role.
- Báo giá ngoài phạm vi trả 404, không phải 403.
- Một account nhiều role (kể cả ADMIN + role nghiệp vụ): quyền là **hợp các nhóm**, frontend và backend cùng luật (user chốt 2026-12-09). ADMIN đứng riêng chỉ đọc. Superuser: để bàn sau, không đề xuất.
- Kiểm tra quyền khi presign ở `s3`: user đang xử lý riêng, không báo.
- File trùng tên cùng dòng và section thì **ghi đè** là cố ý; không thêm UUID vào `storageKey`.
- Mỗi module sở hữu `openapi.yaml`, là hợp đồng API duy nhất của module đó.
- Không dùng Figma, không đổi framework UI/CSS/state. Không thêm E2E trong `frontend/`; SIT Playwright chỉ ở `INLA-S/sit/`, chạy tay trên dev (workflow `sit.yml`).
- `SharedPages.tsx` là trang mẫu; dữ liệu cứng trong đó không phải lỗi.

## Kiểm tra

- frontend: `npm test`, `npm run lint`, `npm run build`
- backend `users`, `customer`, `quotation`, `s3`: `npm test`
- backend `db`: chưa có script test
