# QUO-01 — Danh sách báo giá (màn hình)

| Thuộc tính | Giá trị |
|------------|---------|
| Screen ID | QUO-01 |
| Thư mục ui/ | `document/ui/QUO/01/` |
| Loại | Page |
| Route | `/quotations` |
| Role | Route: ADMIN, DIRECTOR, EXECUTOR, SALES, QA, R&D, ACCOUNTING. Sidebar «Báo giá» chỉ ADMIN |
| Priority | MUST (Screen Inventory §5) |
| Code chính | `QuotePages.tsx` (`QuoteListPage`), `quotationListUi.tsx` |

Chi tiết nút: [buttons.md](buttons.md). Chi tiết validation: [validations.md](validations.md).

## Mục đích

Tìm kiếm, lọc báo giá trong phạm vi quyền; mở chi tiết hoặc sửa nháp (SALES owner); SALES xóa nháp của mình.

## App shell

Chrome chung (sidebar, header, `main`): [`document/ui/shared/AppShell/layout.md`](../../shared/AppShell/layout.md).

Trên route `/quotations`: breadcrumb segment **Báo giá**. Mục sidebar **Báo giá** chỉ có khi role là ADMIN (`sectionsFor("ADMIN")`); role đó đang ở path bắt đầu `/quotations` thì mục active.

Bố cục trong `main` (QUO-01): [layout.md](layout.md).

## Phần riêng màn (trong `main`)

- **Tiêu đề:** `PageTitle` — «Danh sách báo giá».
- **Aside:** nút tạo báo giá mới (clone chỉ qua icon ở hàng bảng) — xem [buttons.md](buttons.md).

## Bộ lọc

Card trên bảng; `draft` vs `applied` — API chỉ khi **Lọc** hoặc **Đặt lại**.

| # | Placeholder / label | Control | State key | Options |
|---|---------------------|---------|-----------|---------|
| 1 | Tìm theo Mã BG, Tên khách hàng... | input | `q` | Chuỗi tự do |
| 2 | Trạng thái quy trình | select | `workflowStatus` | Xem bảng nhãn bên dưới |
| 3 | Kết quả | select | `businessOutcome` | `not_updated`, `won`, `lost` |
| 4 | Loại vòng | select | `cycleType` | `new`, `re_submit` |

### Nhãn `workflowStatus`

| API | UI |
|-----|-----|
| `draft` | Bản nháp |
| `qa_rnd_review` | QA / R&D đánh giá |
| `executor_consolidation` | Tổng hợp báo giá |
| `approved` | Đã phê duyệt |
| `rejected` | Từ chối phê duyệt |
| `cancelled` | Đã hủy |

Badge tone: `WorkflowStatusBadge`.

### Nhãn `businessOutcome`

| API | UI |
|-----|-----|
| `not_updated` | Chưa có kết quả |
| `won` | Thành công (Won) |
| `lost` | Thất bại (Lost) |

## Bảng dữ liệu

`DataTable`, mỗi lần tải 50 dòng (`page`, `pageSize: 50`); cuộn tới đáy mới tải trang kế (`useInfinitePages` + `InfiniteListFooter`, như dashboard). Đổi bộ lọc hoặc xóa nháp thì tải lại từ trang 1. Empty hint: «Thử đổi bộ lọc hoặc đặt lại».

| Cột | Field | Component |
|-----|-------|-----------|
| Mã Báo giá | `code` | `QuotationCodeLink` |
| Khách hàng | `customerName` | `quotationDisplayCustomerName` |
| Trạng thái quy trình | `workflowStatus` | `WorkflowStatusBadge` |
| Kết quả | `businessOutcome` | `businessOutcomeListCell` |
| Sales phụ trách | `salesOwnerUsername` | text |
| Ngày tạo | `createdAt` | `formatDate` (vi-VN) |
| *(header rỗng, cột cuối)* | — | `QuotationCloneCell` rồi `QuotationDraftDeleteCell` |

## Trạng thái UI

| Trạng thái | Hành vi |
|------------|---------|
| Loading | Skeleton 6 hàng |
| Lỗi | `Notice` error (`quotationsErrorMessage`) |
| Empty | `TableEmptyRow` + `FILTER_EMPTY_HINT` |

## Phạm vi dữ liệu (list)

Route `/quotations` mở cho ADMIN, DIRECTOR, EXECUTOR, SALES, QA, R&D và ACCOUNTING. Group lạ không mở được.

ADMIN thấy mọi dòng API trả về, kể cả `draft`. Draft của role khác bị chặn ở shell chi tiết (`canViewQuotationDetail`), không phải ở list.

Delta: `spec-deltas/2026-11-16-quotation-access.md` §1. Đoạn delta về hàng list theo role sales/QA không còn khớp allow-list.

## API

- `GET /quotations` — `q`, `workflowStatus`, `businessOutcome`, `page`, `pageSize=50`
- `DELETE /quotations/{code}` — xóa nháp (chi tiết [validations.md](validations.md))

## Khác biệt spec ↔ code

| Chủ đề | Ghi chú |
|--------|---------|
| Lọc Loại vòng | UI gửi `cycleType`; API 400 |
| Phân trang | Cuộn vô hạn, không có nút chọn trang |