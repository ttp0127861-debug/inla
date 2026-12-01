# QUO-02 — Validations & rules

| Thuộc tính | Giá trị |
|------------|---------|
| Screen ID | QUO-02 |
| Route | `/quotations/new` |
| Code | `QuotePages.tsx` → `QuoteCreatePage`; form `frontend/src/pages/quotation/sales/SaleQuoteForm.tsx` |

Lớp route trước khi render: [access-and-routing.md](../_shared/access-and-routing.md).

Sửa nháp dùng cùng `SaleQuoteForm` (`mode="edit"`). Guard và luồng chỉ có lúc edit: [QUO-03](../03/validations.md).

Map payload / dirty: `sales/salesDraftFormModel.ts`. Hiện trạng dưới đây đọc từ `SaleQuoteForm.tsx` (create và edit dùng chung, trừ mục đánh dấu **chỉ create**).

## Guard trang (`QuoteCreatePage`)

Hard guard nằm ngoài form: `!canSalesEditDraft(user)` → `/shared/forbidden`.

`canSalesEditDraft` = `viewerIsSales`: user có nhóm **SALES** (kể cả khi đồng thời có **ADMIN**).

## Ai được sửa form

`canMutate` = `canSalesEditDraft(user)`.

Không đủ điều kiện: combobox khách hàng và editor dòng khóa; **Lưu nháp** và **Lưu & xử lý** không render. **Hủy** vẫn hiện. `saveDraft` kiểm tra lại và báo *"Chỉ nhân viên Sales được lưu nháp báo giá."* `sendSubmit` thoát im lặng.

## Create

- Tiêu đề **Tạo báo giá mới**. Form không hiện mã báo giá và không sinh mã. Mã do DB sinh, API trả trong `quotation.code` sau khi tạo.
- Baseline dirty được chốt một lần sau khi đã có username. Đổi `initialCustomerCode` thì xóa baseline để chốt lại.
- `?customer=` (prop `initialCustomerCode`): `getCustomer` rồi `listContacts`. Chỉ chọn sẵn khi khách `status === 1` và có liên hệ primary đang active (`isPrimary && status === 1`). Không đủ thì bỏ qua, không báo lỗi. Lỗi API thì hiện `customersErrorMessage`.
- Chưa có khách đã chọn: chỉ section khách hàng, dòng *"Chọn khách hàng để nhập yêu cầu báo giá."*, và nút **Hủy**. Không có BM02, không có lưu/gửi.

`showSalesSections` = mode edit, hoặc đã có `customerId` và `selectedCustomer`. Create chưa chọn khách thì ẩn phần yêu cầu báo giá.

## Khách hàng và liên hệ

Tìm khách debounce 300ms: `listCustomers({ q, status: 1, hasPrimaryContact: true, pageSize: 20 })`. Lỗi thì danh sách rỗng, không banner. Nhãn: `Tên (mã)` (`customerComboboxLabel`). Không cho gõ tự do.

Chọn khách: gán `customerId`, xóa `contactId`, mở section BM02. Sửa chữ tìm khác khách đang chọn thì xóa khách và liên hệ.

Liên hệ chỉ load khi đã có `customerId` và `selectedCustomer.code`. Chỉ giữ `status === 1`. Đúng một liên hệ active thì tự gán và hiện read-only. Nhiều hơn thì dropdown bắt buộc. Liên hệ cũ không còn trong danh sách thì xóa, trừ khi chỉ còn đúng một người. MST, SĐT, địa chỉ lấy từ khách, read-only.

Drawer **Tạo khách hàng mới** (khi được sửa): chỉ nhận khách có `primaryContactId`, rồi chọn khách đó và gán liên hệ primary. Drawer **Thêm người liên hệ**: reload liên hệ active và chọn người vừa tạo.

`contactRuleOk` = `contactId` trim khác rỗng.

## Dirty

`formDirty` khi baseline đã có và `salesFormCanonical(form)` khác baseline. Canonical trim customer, contact, dòng BM02 (`lineItemsToInput`), và năm field header: `printingDescription`, `deliveryLocation`, `desiredDeliveryTime`, `salesNote`, `additionalRequirements`. Form không render input cho năm field đó; chúng vẫn đi vào payload và vào so sánh dirty. Đổi form thì xóa banner *"Đã lưu nháp."*

State create bắt đầu từ `emptySalesForm`: một dòng BM02 trống.

## BM02 — rule form dùng để chặn

`lineErrors` = `validateLineItemDrafts` (`validateBm02LineItemDrafts` trong `bm02LineItems.ts`). Mỗi dòng thiếu/sai thì `{ lineNumber, fields }`. Form không tự kiểm field; nó chỉ đọc mảng lỗi.

“Có ít nhất một dòng” gần như luôn đúng vì state bắt đầu với một dòng trống. Chặn thực tế là dòng đó phải qua catalog dưới đây. Catalog mô tả **hiện trạng code**, kể cả chỗ danh sách lỗi, field đầu tiên, nhãn banner và payload lệch nhau.

## Catalog validation dòng BM02 (hiện trạng code)

Nguồn: `invalidFieldsForBm02Row`, `firstInvalidBm02SummaryStep`, `firstInvalidBm02DetailField` trong `src/lib/bm02LineItems.ts`. Dòng mới (`emptyBm02LineItemDraft`): số lớp `3`, sóng `T`, số màu `0`, loại thùng `Khác`, chống thấm `Không chống thấm`, cán màng `Không cán màng`, đơn vị SL `/đơn hàng`, đơn vị sản lượng `/tháng`. Các ô còn lại trống, pallet không buộc.

`intPositive` dùng `parseInt` sau trim: rỗng, khoảng trắng, `0`, số âm, chữ không có chữ số đầu → lỗi. `1.9` và `12abc` và `1e2` đều thành số nguyên phần đầu (`1`, `12`, `1`) nên **qua**. `isRequiredText` chỉ cần trim còn ký tự: `0` và `abc` qua, khoảng trắng không.

| Field | Khi nào vào `invalidFieldsForBm02Row` | Nhãn banner |
|-------|----------------------------------------|-------------|
| `itemName` | trim rỗng | Tên SP |
| `fluteType` | trim + hoa không nằm trong danh sách của số lớp. Lớp không hợp lệ thì danh sách rỗng, sóng luôn lỗi | Sóng |
| `layerCount` | khác `2`, `3`, `5`, `7` sau trim. ` 3 ` hợp lệ. `1`, `4`, `6`, `8`, `3.0`, `03` không | Lớp |
| `quantity` | không `intPositive` | SL |
| `productionVolume` | không `intPositive` | Sản lượng |
| `productionVolumeUnit` | trim rỗng | Đơn vị sản lượng |
| `outerDimensions` + `outerLengthMm` + `outerWidthMm` + `outerHeightMm` | ít hơn 2 trong 3 ô phủ bì có trim khác rỗng. Không đòi số. `aa` và `bb` và ô trống vẫn qua. Cả bốn tên được đẩy mỗi khi cụm lỗi, không chỉ ô đang trống | Phủ bì (≥2 chiều), Phủ bì D, Phủ bì R, Phủ bì C |
| `boxCategory` | trim rỗng. Mặc định `Khác` nên dòng mới không lỗi field này | Loại thùng |
| `boxStyle` | trim rỗng | Kiểu dáng thùng |
| `paperStructureNote` | `paperStructureLayersComplete` sai: số lớp không hợp lệ, hoặc một trong N dòng (tách bằng `\n`, thiếu thì thành ô trống) trim rỗng. Dòng thừa sau N bị bỏ. Khoảng trắng trong ô là lỗi | Kết cấu giấy |
| `productWeightG` | trim rỗng. Không ép số | Trọng lượng |
| `burstWithDriverNote` | trim rỗng. `burstWithoutDriverNote` không kiểm | Bục |
| `compressionStrengthNote` | trim rỗng | Nén |
| `printColorCount` | sau trim không khớp `^[0-7]$`. ` 3 ` qua. `8`, `07`, `1.0`, rỗng không | Số màu mực |
| `inkCoverageBand` | `parseInt` của chuỗi màu `> 0` và band rỗng. Màu `0` và chuỗi rỗng không đòi band. `8` và `07` vẫn thêm band vì `parseInt` ra `8` và `7`, đồng thời màu không khớp `^[0-7]$` nên có cả `printColorCount` | Diện tích phủ mực |
| `moistureResistance` | trim rỗng | Chống thấm |
| `moistureResistanceTc` | chuỗi chống thấm **khác hẳn** `Không chống thấm` (không trim trước khi so) và TC trim rỗng. Khoảng trắng ở chống thấm vừa lỗi field chính vừa lỗi TC. Đúng “không” thì TC trống vẫn qua | TC chống thấm |
| `lamination` | trim rỗng | Cán màng |
| `laminationTc` | chuỗi cán màng **khác hẳn** `Không cán màng` (không trim trước khi so) và TC trim rỗng. Khoảng trắng ở cán màng vừa lỗi field chính vừa lỗi TC | TC cán màng |
| `outerCoating` | trim rỗng. Không có giá trị “không phủ” đặc biệt: chữ `Không phủ` vẫn là có giá trị | Lớp phủ ngoài |
| `outerCoatingTc` | lớp phủ ngoài **sau trim** khác rỗng và TC trim rỗng. Phủ trống hoặc chỉ khoảng trắng thì không thêm TC | TC lớp phủ ngoài |
| `unitsPerBundle` | không `intPositive` | giữ nguyên key `unitsPerBundle` (chưa có nhãn) |
| `bundlesPerPallet` | `palletStackStrapped` và số bó không `intPositive`. Không buộc pallet thì ô trống vẫn qua | giữ nguyên key `bundlesPerPallet` |
| `deliveryLocation` | trim rỗng. Đây là địa điểm trên **dòng**, không phải header | Địa điểm giao |

Sóng theo số lớp, chỉ mã: lớp `2` và `3` là `T E B C A`; lớp `5` là `BT BE BC AB`; lớp `7` là `CTE CBE ATE ABE`. So khớp không phân hoa thường. Đổi số lớp trên UI (`fluteAfterLayerChange`): mã còn trong list mới thì giữ, không còn thì gán option đầu (`5` → `BT`, `7` → `CTE`, về `2`/`3` → `T`). Lớp không hợp lệ thì hàm trả `""`.

Thứ tự tên trong mảng lỗi là thứ tự `if` trong `invalidFieldsForBm02Row` (sóng và lớp trước số lượng). Banner nối đúng thứ tự đó.

Dòng mới trống lỗi đúng các field: `itemName`, `quantity`, `productionVolume`, bốn tên phủ bì, `boxStyle`, `paperStructureNote`, `productWeightG`, `burstWithDriverNote`, `compressionStrengthNote`, `outerCoating`, `unitsPerBundle`, `deliveryLocation`. Sóng `T`, lớp `3`, màu `0`, loại thùng, chống thấm và cán màng mặc định không nằm trong danh sách.

### Field có trên dòng nhưng không vào danh sách lỗi

`fgCode`, `sapCode`, `itemCode`, `quantityUnit`, lọt lòng (`innerLengthMm` / `innerWidthMm` / `innerHeightMm`), `burstWithoutDriverNote`, `salesLineNote`, `lineSalesNote`, `palletColumnStrap`, `palletStackUnstrapped`, `shrinkWrap`, `noShrinkWrap`. `firstInvalidBm02SummaryStep` có bước `innerDimensions` nhưng hàm kiểm luôn trả false, nên lọt lòng không bao giờ là bước lỗi.

Năm field header trên `SalesFormState` (`printingDescription`, `deliveryLocation`, `desiredDeliveryTime`, `salesNote`, `additionalRequirements`) không có input và không bị `lineErrors` chặn. `deliveryLocation` của header khác `deliveryLocation` của dòng.

### Hai lối đọc lỗi

`invalidFieldsForBm02Row` liệt kê mọi field cùng lúc. Form nháp tô viền đỏ và nền hồng cho đúng tập đó.

`firstInvalidBm02SummaryStep` chỉ trả bước summary đầu tiên, trái sang phải: tên SP, SL, sản lượng, đơn vị sản lượng, lọt lòng (không bao giờ), phủ bì, lớp, sóng. `firstInvalidBm02DetailField` trả `null` khi summary còn lỗi; summary sạch thì trả một field detail đầu tiên theo thứ tự bảng trên, từ loại thùng đến địa điểm giao. Chevron đỏ khi dòng thu gọn dùng `bm02HasDetailOnlyErrors`: summary sạch và còn lỗi detail. Panel đang mở tô theo danh sách đầy đủ, không theo field đầu tiên.

`pruneBm02LineValidation` chỉ giữ field đã lưu mà hiện vẫn lỗi. Không thêm field mới. Mọi field đã lưu đều hết lỗi thì bỏ cả dòng, kể cả khi dòng đang lỗi field khác. Mọi field đã lưu vẫn còn lỗi thì trả đúng mảng cũ.

### Banner lưu nháp

`bm02DraftSaveBlockedMessage` chỉ đọc **dòng lỗi đầu** trong mảng `validateBm02LineItemDrafts` (thứ tự mảng form, không sort). Có nhãn thì `SKU dòng {n}: thiếu/sai {nhãn}.`. Không có field hoặc mảng rỗng thì `Sửa lỗi BM02 trước khi lưu nháp.` Field không có trong map nhãn hiện đúng key.

### Payload sau khi qua validation

`lineItemsToInput` vẫn gửi một `paperStructureNote`, trim, mỗi lớp một dòng. `outerCoatingTc` được kiểm trên form nhưng **không** có trong body (`LineItemSalesInput` không có field này). `palletColumnStrap` cũng không gửi. `palletStackStrapped`, `shrinkWrap`, `noShrinkWrap` chỉ gửi khi `true`. TC chống thấm gửi số qua `parseOptionalMetricNumber` khi khác “không”; chữ không có chữ số thì bỏ field. Cả ba chiều lọt lòng hoặc phủ bì phải là số dương (`Number`, không phải `parseInt`) thì cụm đó mới vào body; validation phủ bì chỉ đòi hai ô không rỗng. `lineNumber` trong body là index + 1, không giữ số dòng cũ nếu mảng bị lọc.

## Ba ngưỡng nút / upload

| Việc | Điều kiện trên form |
|------|---------------------|
| **Lưu nháp** bật | được sửa, có khách, có liên hệ, ≥ 1 dòng, form dirty |
| **Lưu & xử lý** bật | được sửa, có khách, có liên hệ, ≥ 1 dòng, `lineErrors` rỗng |
| Upload ảnh (`formValidForUpload`) | ≥ 1 dòng và `lineErrors` rỗng |

**Lưu nháp** không nhìn `lineErrors` để bật nút. Bấm vào vẫn bị `saveDraft` chặn nếu dòng lỗi: *"SKU dòng {n}: thiếu/sai {nhãn field}."* (`bm02DraftSaveBlockedMessage`) hoặc *"Sửa lỗi BM02 trước khi lưu nháp."* Form nháp tô viền đỏ và nền hồng cho mọi field trong danh sách đó, không chỉ field lỗi đầu tiên. Số lượng và Sản lượng nhận style trên khung ngoài của cụm ô.

**Lưu & xử lý** khi chưa đủ thì disabled, bọc tooltip *"Bạn không thể submit báo giá khi chưa đủ thông tin!"* Submit không đòi form dirty: bản chưa sửa vẫn gửi được nếu dữ liệu đã đủ.

Trong lúc `pending` hoặc đang hydrate: cả hai nút và **Hủy** đều khóa. Hydrate chỉ xảy ra ở edit ([QUO-03](../03/validations.md)).

## Lưu nháp

1. Không phải Sales-only → banner lỗi, dừng.
2. Không dirty → dừng im lặng.
3. Thiếu khách hoặc liên hệ → *"Chọn khách hàng và người liên hệ."*
4. Không có dòng → *"Thêm ít nhất một dòng sản phẩm BM02."*
5. Còn lỗi dòng → banner như trên.
6. Body = `salesBodyFromForm`: chuỗi blank thành `null`; thiếu khách/liên hệ thì hàm ném lỗi (form đã chặn trước).
7. **Chỉ create:** `createQuotation`, giữ `quotation.code` vào `createDraftCode`, rồi `navigate` sang `/quotations/{code}/edit`.
8. Edit: `updateQuotationDraft`, ở lại trang — chi tiết [QUO-03](../03/validations.md).
9. `QuotationsApiError` code `CONFLICT`: banner lỗi API cộng banner *"Phiên bản đã thay đổi. Nhấn tải lại hoặc lưu lại sau khi làm mới trang."* Form không có nút tải lại.

## Lưu & xử lý

1. Không được sửa → dừng im lặng.
2. Không có dòng, hoặc chưa có liên hệ → banner tương ứng.
3. Còn lỗi dòng → dừng im lặng (nút đã disabled).
4. **Chỉ create:** `createQuotation` rồi `submitQuotation`. Edit: `updateQuotationDraft` rồi `submitQuotation`.
5. Xong thì sang `/quotations/{code}` (màn xem, không còn `/edit`).
6. Lỗi API chỉ hiện banner. Submit không set cờ conflict.

## Upload ảnh khi chưa có mã (**chỉ create** khi chưa lưu)

`LineItemsEditor` nhận `quotationCode` = mã edit, hoặc `createDraftCode` sau lần tạo đầu. `ensureQuotationForUpload`: edit thì trả mã sẵn có; đã tạo nháp trong phiên thì trả mã đó; nếu không thì tạo nháp khi được sửa, đã có khách, đã có liên hệ, và không còn lỗi dòng. Không đòi dirty, không chuyển trang. Thiếu điều kiện hoặc API lỗi → `null` (lỗi thì có banner). Tạo xong thì giữ `quotation.code`, cycle và snapshot để lần upload sau không tạo thêm báo giá.

`canUploadImages` = `canMutate`.

## Hủy

Có nhóm **SALES** (`viewerIsSales`) → `homeFor(groups)`. Còn lại → `/quotations`.

## Banner

- Lỗi: nền đỏ (`SalesFormNotice` tone `error`).
- *"Đã lưu nháp."*: nền xanh (tone `ok`). Xóa khi form dirty.
- Conflict: tone `info`, câu phiên bản đã thay đổi.

## Test

`frontend/src/pages/quotation/sales/SaleQuoteForm.test.tsx` — user mock Sales `sales.user`. Năm case:

1. Create có heading **Tạo báo giá mới**.
2. Create chưa chọn khách: không có nút **Lưu & xử lý**, có câu *"Chọn khách hàng để nhập yêu cầu báo giá."*
3. Create không hiện **Mã báo giá** và **Mã số yêu cầu báo giá**.
4. Edit đang hydrate không hiện hai ô đó; kicker vẫn `{mã} · Bản nháp`.
5. Edit, báo giá không còn draft: redirect sang màn xem — ghi ở [QUO-03](../03/validations.md).

Mock cắt `listCustomers`, `getQuotation`, `LineItemsEditor`. Create và edit đang hydrate không hiện **Mã báo giá** hay **Mã số yêu cầu báo giá**. Kicker edit vẫn là `{mã} · Bản nháp`. Không assert lưu, submit, dirty, conflict, chủ sở hữu, upload, hay liên hệ.

`salesDraftFormModel.test.ts` không render form. Khóa phần form đang gọi: `nullIfBlank`, canonical ổn định / đổi khi field trim khác nhau, body map chuỗi trống thành `null`, và ném lỗi khi thiếu khách hoặc liên hệ.

`src/lib/bm02SalesFormValidation.test.ts` khóa catalog dòng BM02 ở trên: dòng hợp lệ, từng field, số `parseInt`, phủ bì không ép số, sóng theo lớp, kết cấu giấy, màu và band, chống thấm, cán màng, lớp phủ ngoài, pallet, dòng mới, field đầu tiên so với danh sách đầy đủ, prune, banner một dòng, và body bỏ `outerCoatingTc`.
