# QUO-11 — Validations & rules

| Thuộc tính | Giá trị |
|------------|---------|
| Screen ID | QUO-11 |
| Route | `/quotations/:code/files` |
| Tab | «File đính kèm», nằm ngay sau tab «Tổng hợp» |
| Code | `QuotePages.tsx` (`QuoteFilesPage`) |
| API | `GET /quotations/{code}/attachments` (backend quotation), tải xuống: presign `get` (backend s3) |

Lớp route trước khi render: [access-and-routing.md](../_shared/access-and-routing.md). Shell `canViewQuotationDetail` chặn draft và báo giá của sales khác trước khi tab render.

## Quyền

- Ai mở được báo giá thì mở được tab, thấy toàn bộ tệp của **riêng báo giá đó** và tải xuống được (mọi role, kể cả ADMIN). Backend: `GET …/attachments` kiểm quyền đọc báo giá như các tab khác (SALES chỉ báo giá của mình; role khác không thấy nháp; sai → 404).
- Tab **chỉ xem**: không tải lên, không xóa. Tải lên / xóa làm trong form của từng phân vùng: Sales (form Yêu cầu Sales, khi nháp), R&D (tab Kỹ thuật, khi `qa_rnd_review`), EXECUTOR (tab Tổng hợp, khi `executor_consolidation`).

## Danh sách

- Mọi tệp đang sống (`deleted_at` NULL) của các phân vùng có tệp: Sales (`sales`), R&D (`rnd`), EXECUTOR (`executor_consolidation`). Tệp `qa` cũ không hiện.
- Nhóm theo SKU: tiêu đề «Dòng n — Tên SP»; trong mỗi SKU theo thứ tự Sales → R&D → EXECUTOR, mới nhất trước.
- Mỗi tệp là một thẻ tệp như ở các form (`AttachmentItemCard`): ô icon tệp kèm nhãn đuôi (PDF…), tên, dòng phụ «phân vùng · người tải», dung lượng (B / KB / MB) và thời gian tải (cột phải; khung hẹp thì xuống dưới tên), nút icon tải xuống (tên truy cập «Tải xuống»).
- Góc phải tiêu đề: tổng số tệp («n tệp»). Báo giá chưa có tệp → «Báo giá chưa có tệp đính kèm».
- Không phân trang (tối đa 5 + 10 + 3 = 18 tệp mỗi SKU).

## Tải xuống

- Bấm «Tải xuống» → presign GET theo `storageKey` của tệp → tải về máy với đúng tên tệp (không điều hướng trang). Trong lúc tải, nút bị khóa và hiện spinner thay icon.
- Lỗi (tệp chưa lên S3, hết quyền) → thông báo lỗi trên tab, danh sách giữ nguyên.
