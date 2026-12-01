# QUO-01 — Validations & rules

Lớp route trước khi render: [access-and-routing.md](../_shared/access-and-routing.md). `/quotations` mở cho ADMIN, DIRECTOR, EXECUTOR, SALES, QA, R&D và ACCOUNTING. Group không có trong allow-list không mở được. Rule riêng list nằm bên dưới.

## Filter → query (`GET /quotations`)

| Param | Client | Backend (`parseListFilters`) |
|-------|--------|------------------------------|
| `q` | Gửi nếu non-empty sau trim | Trim, max 200; ILIKE mã BG hoặc tên KH |
| `workflowStatus` | Enum trong select | `cleanEnum(WORKFLOW_STATUSES)` — invalid → **400** |
| `businessOutcome` | Enum trong select | `cleanEnum(BUSINESS_OUTCOMES)` — invalid → **400** |
| `cycleType` | UI gửi nếu chọn | **Rejected** — `throw invalid("cycleType")` → **400** |
| `pageSize` | Cố định `50` | Pagination params (UI không gửi `page`) |

OpenAPI ghi `cycleType` not supported — khớp implementation.

## Không có validation client trước Lọc

User có thể bấm Lọc với tổ hợp bất kỳ; lỗi hiển thị qua `quotationsErrorMessage` ở `Notice` phía trên bảng.

## Quyền — ai thấy gì trên list

| Hành vi | Rule (frontend + delta 2026-11-16) |
|---------|--------------------------------------|
| Rows returned | API scope theo role (404 ngoài scope, không 403 leak) |
| Nút Sao chép (Clone) | `viewerIsAdmin`: group chứa `ADMIN` (một hoặc nhiều group) |
| Nút Tạo báo giá mới | `viewerIsSales`: group chứa `SALES` (một hoặc nhiều group) |
| Icon Sao chép trên dòng | `canCloneQuotationFromList`: group có `SALES` hoặc `ADMIN`, và không phải `draft` |
| Xóa nháp | `canDeleteQuotationDraft`: có nhóm SALES, owner, `workflowStatus === "draft"` |
| Link edit draft | SALES owner + draft trong `quotationListLinkTo` |
| Mở `/quotations` | ADMIN, DIRECTOR, EXECUTOR, SALES, QA, R&D, ACCOUNTING |
| Sidebar «Báo giá» | Chỉ `sectionsFor("ADMIN")`. Role khác không có mục này |
| ADMIN | Không có `/quotations/:code/edit` hay `/send` trong allow-list |

## DELETE nháp

| Điều kiện | HTTP |
|-----------|------|
| SALES, owner, `draft` | 204 |
| Không draft | 409 |
| Role khác (kể cả ADMIN) | 403 |
| SALES không owner | 404 |

## Enum tham chiếu (filter options)

**WorkflowStatus:** `draft`, `qa_rnd_review`, `executor_consolidation`, `accounting_review`, `director_review`, `approved`, `rejected`, `cancelled`

**BusinessOutcome:** `not_updated`, `sent_to_customer`, `won`, `lost`

**CycleType (UI only, API reject):** `new`, `re_submit`