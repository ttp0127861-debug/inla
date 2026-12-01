# QUO-03 — Validations & rules

| Thuộc tính | Giá trị |
|------------|---------|
| Screen ID | QUO-03 |
| Route | `/quotations/:code/edit` |
| Code | `QuotePages.tsx` → `QuoteEditPage`; form `frontend/src/pages/quotation/sales/SaleQuoteForm.tsx` (`mode="edit"`) |

Lớp route trước khi render: [access-and-routing.md](../_shared/access-and-routing.md).

Rule dùng chung với tạo mới (ai được sửa, khách/liên hệ, dirty, BM02, ba ngưỡng nút, lưu nháp, lưu & xử lý, upload, hủy, banner): [QUO-02](../02/validations.md).

Các mục dưới đây chỉ có trên edit.

## Guard trang (`QuoteEditPage`)

Hard guard nằm ngoài form: `!canSalesEditDraft(user)` → `/shared/forbidden`.

`canSalesEditDraft` = `viewerIsSales`: user có nhóm **SALES** (kể cả khi đồng thời có **ADMIN**).

## Mã trên URL

`useQuotationCode()` đọc `:code`. Hợp lệ khi là mã `QUO-YYMMDD-XXX-NN` (`XXX` 3 chữ số, `NN` từ 01 đến 99) hoặc mã cũ `BG-` cộng ít nhất 6 chữ số. Không có code, hoặc không khớp: form render `null`.

## Tải báo giá

Edit bắt đầu `loading`. Đang tải: `aria-busy` *"Đang tải báo giá"*, skeleton khách hàng và BM02. **Hủy** thành nút disabled, không phải link. **Lưu nháp** / **Lưu & xử lý** cũng khóa (`formHydrating`).

`getQuotation(editCode)`:

- `workflowStatus !== "draft"` → `replace` sang `/quotations/{code}` (màn xem).
- Chủ sở hữu không khớp `quotationOwnerMatches` (`salesOwnerUsername` so với email, hoặc username nếu username là email) → `/shared/forbidden`.
- 404 / 403 (`useQuotationApiNavigation`) → `/shared/not-found` hoặc `/shared/forbidden`.
- Lỗi khác → banner `quotationsErrorMessage`, tắt loading.

Hydrate sau khi qua hai check draft và owner:

- Form: `customerId`, `contactId`, dòng BM02 (`lineItemsFromDetail`), và header `printingDescription`, `deliveryLocation`, `desiredDeliveryTime`, `salesNote`, `additionalRequirements`.
- Baseline dirty = canonical của form vừa load. Đổi `editCode` thì xóa baseline trước khi load xong.
- Giữ `clonedFromSnapshotId` và `currentCycleId`.
- Có `customerCode` thì `getCustomer` để hiện MST / SĐT / địa chỉ và nhãn combobox. Lỗi thì *"Không tải được khách hàng."* (`customersErrorMessage`).

Effect load hủy khi unmount (`active = false`).

## Hiển thị riêng edit

- Tiêu đề trang để trống. Kicker: `{mã} · Bản nháp`. Không có ô **Mã báo giá** và không có ô **Mã số yêu cầu báo giá**.
- Có `clonedFromSnapshotId` thì hiện **Sao chép từ**.
- Section khách hàng và BM02 hiện ngay (`showSalesSections` vì mode edit), kể cả khi chưa hydrate xong (lúc đó là skeleton).

## Lưu nháp trên edit

Cùng các check với create ([QUO-02](../02/validations.md)), gồm catalog validation dòng BM02. Khác ở bước ghi:

- `updateQuotationDraft(editCode, body)`.
- Cập nhật `clonedFromSnapshotId` và `currentCycleId` từ response.
- Chốt baseline = canonical form hiện tại.
- Banner *"Đã lưu nháp."* Ở lại `/quotations/{code}/edit`. Không `navigate`.

`CONFLICT` xử lý giống create: banner lỗi API và banner phiên bản đã thay đổi. Không có nút tải lại.

## Lưu & xử lý trên edit

`updateQuotationDraft` rồi `submitQuotation(editCode)`. Xong thì sang `/quotations/{code}` (màn xem). Không tạo báo giá mới.

## Upload

`quotationCode` truyền vào `LineItemsEditor` là `editCode`. `ensureQuotationForUpload` trả mã đó, không gọi `createQuotation`.

## Test cover edit

`SaleQuoteForm.test.tsx`, case *"edit mode redirects to view when quotation is not draft"*:

- `getQuotation` trả `workflowStatus: "submitted"`.
- Route `/quotations/QUO-261201-963-01/edit`.
- Kỳ vọng `navigate("/quotations/QUO-261201-963-01", { replace: true })`.

Không có test cho: code URL không hợp lệ (render `null`), owner → forbidden, 404/403, hydrate, lưu nháp ở lại trang, hay submit từ edit. Hai case create và test model nằm ở [QUO-02](../02/validations.md).
