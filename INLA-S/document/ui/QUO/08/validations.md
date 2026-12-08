# QUO-08 — Validations & rules

| Thuộc tính | Giá trị |
|------------|---------|
| Screen ID | QUO-08 |
| Route | `/quotations/:code/consolidation` |
| Code | `QuotePages.tsx` (`QuoteConsolidationPage`), logic `lib/executorLineData.ts` |
| Cập nhật | 2026-12-08 — [spec-delta](../../../spec-deltas/2026-12-08-executor-consolidation.md) |

Lớp route trước khi render: [access-and-routing.md](../_shared/access-and-routing.md). Shell chặn `draft` trước khi form render.

## Guard

- `canEditConsolidationForm`: EXECUTOR, `executor_consolidation` (nhãn «Tổng hợp báo giá»), task mở.
- Task `executor_consolidation` được tạo `in_progress` khi R&D hoàn thành task chung (SLA 2 giờ chạy từ lúc đó).
- Người khác xem được tab ở dạng chỉ đọc (không có nút Lưu, Hoàn thành, Từ chối).

## Bảng SKU

- Đang tải: tiêu đề tab, header các cột bảng SKU và nhãn các field hiện ngay; chỉ phần dữ liệu lấy từ API (ô trong hàng SKU, giá trị field) hiện shimmer. Không dùng một khối shimmer phủ cả bảng.
- Mỗi SKU một dòng (khung bảng như tab QA / R&D). Hàng tóm tắt: Tên SP, Khách hàng, Sóng, D×R×C phủ bì (mm) (chỉ phủ bì, không hiện lọt lòng; chưa nhập → «—»), Qty, Chi phí bản in (VNĐ), Chi phí khuôn bế (VNĐ), Price (VNĐ) — EXECUTOR nhập đơn giá ngay trên hàng SKU, không cần mở dòng; role khác thấy số (chỉ đọc). SKU bị từ chối: với EXECUTOR, ô Price biến mất và ô «Lý do từ chối» (một dòng) hiện đúng chỗ đó trên hàng SKU; role khác thấy «Đã từ chối» kèm lý do dạng chữ. Hai cột chi phí lấy từ `GET /quotations/{code}` (`lineItems[].printingPlateCost`, `dieCost`), hiện ngay khi mở tab, không cần mở dòng; R&D chưa nhập → «—». Giá, từ chối, lý do và Remark đã lưu cũng lấy từ landing (`lineItems[].closingData`), nên sửa giá trên hàng chưa mở rồi Lưu không ghi đè Remark. Form không còn ô nhập Remark; Remark đã lưu được giữ nguyên khi Lưu.
- Mở dòng không đọc lại dữ liệu dòng (mọi thứ hiển thị đã có trong landing `GET /quotations/{code}`); chỉ cần tệp EXECUTOR: lần mở dòng đầu tiên gọi `GET /quotations/{code}/attachments` **một lần cho cả tab**, lọc section `executor_consolidation` theo SKU; mở dòng khác hoặc mở lại không gọi nữa. Lỗi tải tệp → báo lỗi trong dòng, có «Thử lại». Dòng mở chỉ còn tệp đính kèm EXECUTOR (không còn ô Price, Remark, Lý do từ chối và nút Từ chối). Trong lúc tải tệp: shimmer đúng kích thước khung upload (chỉ khi được tải lên) và một hàng tệp, dữ liệu về thì thay bằng khung thật, không giật.
- Nhập đơn giá là duyệt SKU. Tiêu đề cột Price đổi theo SKU đang từ chối: không SKU nào → «Price (VNĐ) *»; mọi SKU → «Lý do từ chối *»; một phần → «Price (VNĐ) / Lý do từ chối *». Cột cuối hàng SKU (không hiện tiêu đề, chỉ có nhãn «Từ chối» cho trình đọc màn hình; rộng vừa một icon; chỉ EXECUTOR được sửa): icon «−» Từ chối bỏ đơn giá của SKU, thay ô Price bằng ô «Lý do từ chối» và đưa con trỏ vào ô đó (không mở dòng); ô lý do còn trống tô kiểu lỗi như ô Price; SKU đã từ chối có icon «+» Bỏ từ chối, xóa lý do. Bấm «−» / «+» không mở hay thu gọn phần mở rộng của dòng. Ô Price của SKU chưa từ chối mà thiếu giá hoặc giá ≤ 0 tô kiểu lỗi (viền và nền đỏ, `aria-invalid`, tooltip lý do); chỉ là gợi ý, form dirty vẫn Lưu được, Hoàn thành vẫn tắt.

## Field

| Field | Quy tắc |
|-------|---------|
| Price (VNĐ) theo SKU | Ô chỉ nhận chữ số 0–9 (tối đa 15): gõ hoặc dán chữ, «e», dấu chấm/phẩy, khoảng trắng đều bị bỏ (dán «1.500.000 VNĐ» → «1500000»). Khi Hoàn thành: bắt buộc và > 0 với SKU không bị từ chối; SKU bị từ chối không có đơn giá. Không tính từ đơn giá × số lượng. |
| Remark theo SKU | Không còn ô nhập trên form; giá trị đã lưu giữ nguyên khi Lưu. API vẫn nhận tối đa 4000 ký tự. |
| Lý do từ chối theo SKU | Bắt buộc khi Hoàn thành nếu SKU bị từ chối; một dòng, nằm ở cột Price trên hàng SKU; tối đa 4000 ký tự. |
| Chi phí bản in / khuôn bế | Chỉ đọc, lấy từ R&D; hiện trên hàng SKU. |
| Thuế VAT (%) | Mặc định `"10"`. Khi Hoàn thành: 0–100. |
| Điều khoản thanh toán | Tùy chọn, tối đa 500 ký tự. |
| Điều kiện giao hàng (EXC-05) | Tùy chọn, tối đa 500 ký tự. |
| Ghi chú tổng hợp (EXC-06) | Tùy chọn, tối đa 4000 ký tự. |

Không còn «Giá trị báo giá cuối»: báo giá chỉ có đơn giá theo từng SKU.

## Lưu

- Nút Lưu luôn hiện với EXECUTOR được sửa, chỉ bật khi form khác bản đã lưu.
- Không kiểm luật nghiệp vụ (đơn giá 0, từ chối chưa có lý do… vẫn lưu được). Chỉ chặn chữ trong ô số.
- Một lần `PUT /quotations/{code}/executor/consolidation`: phần chung + mọi SKU; SKU đã sửa gửi `includesExecutorDetail: true`, SKU khác `false`.

## Tệp đính kèm EXECUTOR

- Mỗi dòng SKU mở có khung tệp EXECUTOR (tối đa 3 tệp, không có dòng tiêu đề «Tệp đính kèm EXECUTOR (n/3)»). Mỗi tệp hiện bằng thẻ tệp chung với form Sales (`AttachmentItemCard`): biểu tượng tệp có nhãn đuôi, tên, dung lượng, nút icon Tải xuống và Xóa (Xóa chỉ khi được tải lên); người chỉ xem thấy thêm thời gian tải lên, không có Xóa. Đang tải: shimmer cùng khung thẻ. Danh sách lấy từ `GET /quotations/{code}/attachments` (lọc `section = executor_consolidation` và `lineNumber`); tải lên / xóa xong thì đọc lại danh sách này. API `GET …/line-items/{n}/executor` vẫn giữ nhưng màn hình không gọi.
- Tối đa 3 tệp mỗi SKU (section `executor_consolidation`). Chỉ EXECUTOR, khi báo giá ở `executor_consolidation` và task mở, được tải lên / xóa tệp của mình; role khác chỉ xem và tải xuống. Người chỉ xem mà SKU chưa có tệp thấy câu «Chưa có tệp đính kèm.» (không để khung trống).
- Tải lên / xóa ghi ngay (không chờ Lưu), xong thì đọc lại danh sách của SKU. Backend: quá 3 → 409; role khác → 403; ngoài `executor_consolidation` → 409.
- Xem [spec-delta tệp đính kèm](../../../spec-deltas/2026-12-08-attachment-sections.md).

## Hoàn thành

- Nút Hoàn thành hiện khi task `in_progress`, chỉ bật khi form hợp lệ; không liệt kê lỗi dưới form (bỏ «Chưa hoàn thành được…»).
- Bấm: lưu thay đổi (nếu có), rồi `POST …/tasks/executor_consolidation/complete`. Backend kiểm lại cùng luật (400, nhiều lỗi xuống dòng). Thành công → chuyển về danh sách báo giá (`/quotations`); lỗi → ở lại trang, hiện lỗi.
- Không yêu cầu tệp đính kèm (tệp EXECUTOR là tùy chọn).
- Kết quả: ≥ 1 SKU có đơn giá → `approved`; mọi SKU bị từ chối → `rejected`. Không qua bước Giám đốc. Cùng lúc tạo task `sales_closing` `in_progress` cho Sales chủ (24 giờ / 2 giờ), xem [QUO-13](../13/README.md).
