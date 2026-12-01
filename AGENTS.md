# INLA — hướng dẫn cho agent tự động (Codex, Gemini)

INLA-S (Sales): phần mềm báo giá thùng carton theo **đơn giá**; không tính tổng từ đơn giá × số lượng.

## Cấu trúc

- `INLA-S/frontend/` — React 19, TypeScript, Vite, Tailwind v4.
- `INLA-S/backend/{users,customer,quotation,s3}/` — Lambda Node ≥ 20 CommonJS; mỗi module sở hữu `openapi.yaml`.
- `INLA-S/backend/db/` — Neon Postgres; `SCHEMA.md` là nguồn chuẩn.
- `INLA-S/document/` — đặc tả; `spec-deltas/` mới hơn thay phần cũ.
- `INLA-S/terraform/`, `terraform/` — hạ tầng.

## Đọc trước khi sửa

| Vùng | Đọc |
|---|---|
| `INLA-S/frontend/` | `INLA-S/frontend/.cursor/rules/*.mdc`; sửa màn hình → thêm `INLA-S/document/ui/{MODULE}/{NN}/` |
| `INLA-S/backend/<module>/` | `INLA-S/backend/<module>/.cursor/rules/*.mdc`; SQL → thêm `INLA-S/backend/db/SCHEMA.md` |

**Áp dụng:** stack, pattern, quy ước, điều cấm kỹ thuật, hợp đồng API, regression gate.

**Không áp dụng:** vai trò và ranh giới workspace của agent Cursor (câu từ chối, «chỉ sửa trong module X», orchestrator cấm sửa code), và bước chờ user duyệt plan — lần chạy tự động không có người duyệt.

## Quy tắc

- Đổi field hoặc validation API: sửa `openapi.yaml`, handler và frontend trong cùng thay đổi.
- Quyền theo role chỉ khai báo ở `INLA-S/frontend/src/auth/routeAccess.ts`; điều kiện bản ghi ở lib nghiệp vụ; backend tự kiểm tra mọi API.
- Mã báo giá chỉ có dạng `QUO-YYMMDD-XXX-NN`.
- Không sửa `terraform/`, migration, `.github/`, cấu hình agent. Không đọc `.env`, `*.tfstate`.

## Kiểm tra

- frontend: `npm test`, `npm run lint`, `npm run build`
- backend `users`, `quotation`, `s3`: `npm test`
- backend `customer`, `db`: chưa có script test
