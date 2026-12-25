# QUO-03 — Validations & rules

| Thuộc tính | Giá trị |
|------------|---------|
| Screen ID | QUO-03 |
| Route | `/quotations/:code/edit` |
| Code | `QuotePages.tsx` → `QuoteEditPage`; form `frontend/src/pages/quotation/sales/SaleQuoteForm.tsx` (`mode="edit"`) |

Lớp route trước khi render: [access-and-routing.md](../_shared/access-and-routing.md).

Rule dùng chung với tạo mới (ai được sửa, khách/liên hệ, dirty, BM02, ba ngưỡng nút, lưu nháp, lưu & xử lý, đính kèm file, hủy, banner/toast): [QUO-02](../02/validations.md).

Các mục dưới đây chỉ có trên edit.

## Guard trang (`QuoteEditPage`)

Hard guard nằm ngoài form: `!canSalesEditDraft(user)` → `/shared/forbidden`.

`canSalesEditDraft` = `viewerIsSales`: user có nhóm **SALES** (kể cả khi đồng thời có **ADMIN**).

## Mã trên URL

`useQuotationCode()` đọc `:code`. Hợp lệ khi là mã `QUO-YYMMDD-XXX-NNN` (`XXX` 3 chữ số, `NN` từ 01 đến 99 với mã cũ, `NNN` từ 001 đến 999 với mã mới). Không có code, hoặc không khớp: form render `null`.

## Tải báo giá

Nếu hàng đợi lưu nền đang lưu mã này: hiện *"Đang lưu bản nháp…"* (skeleton) và chỉ gọi `getQuotation` khi job xong.

Edit bắt đầu `loading`. Đang tải: `aria-busy` *"Đang tải báo giá"*, skeleton khách hàng và BM02. **Hủy** thành nút disabled, không phải link. **Lưu nháp** / **Lưu & xử lý** cũng khóa (`formHydrating`).

`getQuotation(editCode)`:

- `workflowStatus !== "draft"` → `replace` sang `/quotations/{code}` (màn xem).
- Chủ sở hữu không khớp `quotationOwnerMatches` (`salesOwnerUsername` so với email, hoặc username nếu username là email) → `/shared/forbidden`.
- 404 / 403 (`useQuotationApiNavigation`) → `/shared/not-found` hoặc `/shared/forbidden`.
- Lỗi khác → banner `quotationsErrorMessage`, tắt loading.

Hydrate sau khi qua hai check draft và owner:

- Form: `customerId`, `contactId`, dòng BM02 (`lineItemsFromDetail`). Không có field header chu kỳ (khách hàng đã bỏ header của template BM02).
- Baseline dirty = canonical của form vừa load. Đổi `editCode` thì xóa baseline trước khi load xong.
- Giữ `clonedFromSnapshotId` và `currentCycleId`.
- Có `customerCode` thì `getCustomer` để hiện MST / SĐT / địa chỉ và nhãn combobox. Lỗi thì *"Không tải được khách hàng."* (`customersErrorMessage`).

Effect load hủy khi unmount (`active = false`).

## Hiển thị riêng edit

- Tiêu đề trang để trống. Kicker: `{mã} · Bản nháp`. Không có ô **Mã báo giá** và không có ô **Mã số yêu cầu báo giá**.
- Có `clonedFromCode` (bản sao từ clone) thì hiện **Sao chép từ** kèm **mã báo giá nguồn**, không hiện UUID.
- Section khách hàng và BM02 hiện ngay (`showSalesSections` vì mode edit), kể cả khi chưa hydrate xong (lúc đó là skeleton).

## Lý do gửi lại (nháp gửi lại)

- Ô **Lý do gửi lại** (nhiều dòng) đứng đầu form, chỉ hiện khi `currentCycleType = re_submit`; điền sẵn `resubmitReason` từ `GET /quotations/{code}`. Nháp thường không hiện và `PUT` không gửi field.
- **Lưu nháp**: được để trống (server lưu NULL); quá 2000 ký tự (đã bỏ khoảng trắng hai đầu) thì banner lỗi, không lưu.
- **Lưu & xử lý**: khóa khi lý do trống hoặc quá 2000 ký tự; lỗi hiện dưới ô.
- Sửa lý do làm form tính là đã sửa (dirty).

## Lưu nháp trên edit

Cùng các check và hàng đợi với create ([QUO-02](../02/validations.md), mục «Lưu nháp»): không kiểm giá trị nào (chỉ khách + liên hệ), không dùng catalog submit. Khác ở bước ghi:

- `PUT /quotations/{code}` gửi mọi SKU.
- Dòng chưa mở (chưa tải sales) gửi `includesSalesDetail: false` để giữ nguyên dữ liệu sales đã lưu.
- Chuyển về dashboard (`homeFor(groups)`) ngay, không chờ API. Không còn baseline hay banner tại chỗ; kết quả báo bằng toast.

## Lưu & xử lý trên edit

`updateQuotationDraft` rồi `submitQuotation(editCode)`. Xong thì sang `/quotations/{code}` (màn xem). Không tạo báo giá mới.

Sales **không cần mở từng dòng** mới gửi được. Dòng chưa mở chỉ có phần tóm tắt trên form, nên nút «Lưu & xử lý» chỉ kiểm phần tóm tắt của dòng đó. Khi bấm, frontend tự tìm các dòng chưa tải chi tiết, gọi `GET /quotations/{code}/line-items/{n}/sales` cho từng dòng, ghép vào form, rồi kiểm đủ catalog submit:
- Còn thiếu → banner *"SKU dòng N: chưa đủ thông tin để gửi (…)."*, không PUT, không submit.
- Tải chi tiết lỗi → banner lỗi API, không PUT, không submit.
- Đủ → `PUT` (mọi dòng `includesSalesDetail: true`) rồi `submitQuotation`.
- `PUT` hoặc submit trả 400 `CUSTOMER_NOT_ASSIGNED` (ADMIN đã gỡ quan hệ Sales–khách khi form đang mở) → toast lỗi *"Khách hàng {tên khách} đã không gán cho bạn. Liên hệ admin để biết chi tiết."*, không banner, ở lại `/edit`, nháp giữ nguyên ([QUO-02](../02/validations.md), «Lưu & xử lý» bước 7).

## Upload

Theo mục «Đính kèm file trên form nháp» của [QUO-02](../02/validations.md): chọn file chỉ vào danh sách chờ; upload chạy trong hàng đợi, **sau khi** `PUT /quotations/{code}` thành công (tuần tự; PUT lỗi thì không upload, không xóa object S3).

## Test cover edit

`SaleQuoteForm.test.tsx`, case *"edit mode redirects to view when quotation is not draft"*:

- `getQuotation` trả `workflowStatus: "submitted"`.
- Route `/quotations/QUO-261201-963-01/edit`.
- Kỳ vọng `navigate("/quotations/QUO-261201-963-01", { replace: true })`.

Case mới (thêm ở T11–T18):

- Dòng chưa mở không ghi đè sales (`includesSalesDetail: false`).
- Màn sửa chờ job đang lưu mã đó rồi mới gọi `getQuotation`.

Không có test cho: code URL không hợp lệ (render `null`), owner → forbidden, 404/403, hydrate, hay submit từ edit. Hai case create và test model nằm ở [QUO-02](../02/validations.md).
