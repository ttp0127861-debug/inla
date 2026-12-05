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

Drawer **Tạo khách hàng mới** luôn chọn khách vừa tạo; có `primaryContactId` (form tra `listContacts` sau khi tạo, lỗi thì bỏ qua) thì gán thêm liên hệ primary. Drawer **Thêm người liên hệ**: reload liên hệ active và chọn người vừa tạo.

`contactRuleOk` = `contactId` trim khác rỗng.

## Dirty

`formDirty` khi baseline đã có và `salesFormCanonical(form)` khác baseline. Canonical trim customer, contact, dòng BM02 (`lineItemsToInput`), và năm field header: `printingDescription`, `deliveryLocation`, `desiredDeliveryTime`, `salesNote`, `additionalRequirements`. Form không render input cho năm field đó; chúng vẫn đi vào payload và vào so sánh dirty. Dirty tính cả file chờ upload và file chờ xóa.

State create bắt đầu từ `emptySalesForm`: một dòng BM02 trống.

## BM02 — rule form dùng để chặn submit

`lineErrors` = `validateLineItemDrafts` (`validateBm02LineItemDrafts` trong `bm02LineItems.ts`). Mỗi dòng thiếu/sai thì `{ lineNumber, fields }`. Form không tự kiểm field; nó chỉ đọc mảng lỗi.

“Có ít nhất một dòng” gần như luôn đúng vì state bắt đầu với một dòng trống. Chặn thực tế là dòng đó phải qua catalog dưới đây. Catalog này là điều kiện **Lưu & xử lý** (submit), **không** chặn Lưu nháp; Lưu nháp dùng mục «Validation nháp (định dạng)» bên dưới. Catalog mô tả **hiện trạng code**, kể cả chỗ danh sách lỗi, field đầu tiên, nhãn banner và payload lệch nhau.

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

### Banner khi submit bị chặn

`bm02DraftSaveBlockedMessage` chỉ đọc **dòng lỗi đầu** trong mảng `validateBm02LineItemDrafts` (thứ tự mảng form, không sort). Có nhãn thì `SKU dòng {n}: thiếu/sai {nhãn}.`. Không có field hoặc mảng rỗng thì `Sửa lỗi BM02 trước khi lưu nháp.` Field không có trong map nhãn hiện đúng key. Banner này thuộc catalog submit; Lưu nháp dùng banner định dạng ở mục dưới.

## Validation nháp (định dạng)

Áp dụng cho **Lưu nháp**. Field trống luôn qua. Field đã nhập phải đúng định dạng. Không dùng catalog «thiếu field» ở trên.

| Field | Quy tắc khi đã nhập |
|-------|---------------------|
| SL, Sản lượng, Số bó/kiện, Số kiện/pallet, Trọng lượng | số nguyên ≥ 1 |
| Lớp | số nguyên ≥ 1 |
| 6 ô kích thước (phủ bì D/R/C, lọt lòng D/R/C) | số > 0; nhập ô nào cũng được, không đòi đủ cụm |
| Số màu | số nguyên 0–7 |
| TC chống thấm | số > 0 |
| Tên SP | tối đa 500 ký tự |
| Mã FG | tối đa 100 ký tự |
| Loại thùng, Kiểu thùng | tối đa 200 ký tự mỗi field |
| Kết cấu từng lớp, TC cán màng, Lớp phủ ngoài, TC lớp phủ ngoài, Địa điểm giao | tối đa 500 ký tự mỗi field |
| Bục, Nén | tối đa 2000 ký tự mỗi field |
| Ghi chú dòng | tối đa 4000 ký tự |

Lỗi: tô viền đỏ và nền hồng đúng field sai (không chỉ field đầu). Banner: `SKU dòng {n}: sai định dạng {nhãn}.` (dòng lỗi đầu, nhãn field đầu). Ở lại form, không đưa vào hàng đợi.

## Ba ngưỡng nút

| Việc | Điều kiện trên form |
|------|---------------------|
| **Lưu nháp** bật | được sửa, có khách, có liên hệ, ≥ 1 dòng, form dirty. Dirty tính cả file chờ upload và file chờ xóa |
| **Lưu & xử lý** bật | được sửa, có khách, có liên hệ, ≥ 1 dòng, `lineErrors` rỗng **và** không có file chờ upload/xóa |

**Lưu nháp** không nhìn `lineErrors` (catalog submit); chỉ lỗi định dạng chặn khi bấm.

**Lưu & xử lý** khi chưa đủ thì disabled. Tooltip *"Bạn không thể submit báo giá khi chưa đủ thông tin!"*; nếu lý do là còn file chờ thì tooltip *"Lưu nháp trước khi gửi xử lý."* Submit không đòi form dirty: bản chưa sửa vẫn gửi được nếu dữ liệu đã đủ.

Không còn ngưỡng «Upload ảnh»: chọn file chỉ thêm vào danh sách chờ, không phụ thuộc `lineErrors`.

Trong lúc đang hydrate: cả hai nút và **Hủy** khóa. Hydrate chỉ xảy ra ở edit ([QUO-03](../03/validations.md)).

## Lưu nháp

1. Không phải Sales → banner lỗi, dừng.
2. Không dirty → dừng im lặng.
3. Thiếu khách hoặc liên hệ → *"Chọn khách hàng và người liên hệ."*
4. Không có dòng → *"Thêm ít nhất một dòng sản phẩm BM02."*
5. Lỗi định dạng (mục «Validation nháp») → banner + tô đỏ, ở lại form.
6. Đưa job vào hàng đợi lưu nền: body **mọi SKU** (`salesBodyFromForm`, chuỗi blank thành `null`) + file chờ upload + file chờ xóa.
7. **Chuyển ngay** tới `homeFor(groups)` (Sales → `/dashboard`), không chờ API.
8. Hàng đợi: tạo → `POST /quotations` rồi upload file (presign PUT cho từng file chờ, dùng mã vừa có); sửa → `PUT /quotations/{code}` song song upload file. Xóa object S3 chỉ sau khi DB thành công.
9. Xong → toast *"Đã lưu nháp {mã}."* Lỗi → toast lỗi kèm nút **Thử lại** và **Mở nháp** (nút sau chỉ có khi đã có mã).
10. Đóng hoặc tải lại tab khi còn job → trình duyệt hỏi xác nhận.

## Lưu & xử lý

1. Không được sửa → dừng im lặng.
2. Không có dòng, hoặc chưa có liên hệ → banner tương ứng.
3. Còn lỗi dòng (catalog submit) hoặc còn file chờ → dừng im lặng (nút đã disabled).
4. **Chỉ create:** `createQuotation` rồi `submitQuotation`. Edit: `updateQuotationDraft` rồi `submitQuotation`.
   - Create: POST gửi `clientRequestId` (UUID sinh một lần, giữ đến khi POST thành công) nên mất phản hồi rồi bấm lại không tạo nháp trùng. POST xong thì giữ mã; submit lỗi rồi bấm lại thì `updateQuotationDraft(mã đó)` rồi `submitQuotation`, không POST lại (SS-H1).
5. Xong thì sang `/quotations/{code}` (màn xem, không còn `/edit`).
6. Lỗi API chỉ hiện banner.

## Đính kèm file trên form nháp

Chọn file chỉ **thêm vào danh sách chờ** (hiện tên, dung lượng, ảnh xem trước). Không gọi API lúc chọn; không cần mã báo giá.

| Loại | Định dạng | Tối đa |
|------|-----------|--------|
| Ảnh | jpg, jpeg, png, webp | 50 MB |
| Video | mp4, mov, webm | 50 MB |
| Tài liệu | pdf, doc, docx, xls, xlsx | 50 MB |

- Kiểm loại và dung lượng ngay khi chọn; sai thì báo lỗi, không thêm.
- Tối đa 5 file mỗi dòng.
- Tên file chuẩn hóa theo luật storage key: NFC, khoảng trắng → `-`, bỏ `/ \ ? # % * : | " < >`, tối đa 120 ký tự, không bắt đầu bằng `.`.
- Trùng tên trong dòng → file sau thay file trước.
- Xóa file đã lưu → chỉ đánh dấu chờ xóa (xóa thật khi Lưu nháp thành công).
- Tải xuống file đã lưu → presign GET rồi mở URL.
- Danh sách file đã lưu của dòng đến từ `GET /quotations/{code}/line-items/{n}/sales` của dòng đó; không có API list attachments riêng.

`canUploadImages` = `canMutate`.

## Số dòng

Xóa dòng không đánh lại số SKU. Dòng mới lấy số lớn nhất hiện có + 1.

## Hủy

Có nhóm **SALES** (`viewerIsSales`) → `homeFor(groups)`. Còn lại → `/quotations`.

## Banner và toast

- Lỗi: nền đỏ (`SalesFormNotice` tone `error`).
- Kết quả lưu nháp báo bằng toast (mục «Lưu nháp»), không có banner trên form.

## Test

`frontend/src/pages/quotation/sales/SaleQuoteForm.test.tsx` — user mock Sales `sales.user`. Năm case hiện có:

1. Create có heading **Tạo báo giá mới**.
2. Create chưa chọn khách: không có nút **Lưu & xử lý**, có câu *"Chọn khách hàng để nhập yêu cầu báo giá."*
3. Create không hiện **Mã báo giá** và **Mã số yêu cầu báo giá**.
4. Edit đang hydrate không hiện hai ô đó; kicker vẫn `{mã} · Bản nháp`.
5. Edit, báo giá không còn draft: redirect sang màn xem — ghi ở [QUO-03](../03/validations.md).

Case mới (thêm ở T11–T18):

- Lưu nháp với dòng thiếu field (catalog submit) vẫn được lưu.
- Lỗi định dạng chặn Lưu nháp, tô đỏ field sai.
- Chuyển trang trước khi API trả.
- Một request chứa mọi SKU.
- Presign PUT cho mỗi file chờ.
- Tạo mới: upload sau khi có mã.
- Xóa S3 sau khi DB thành công.
- Toast lỗi (Thử lại / Mở nháp).
- Không gọi API list attachments.

Mock cắt `listCustomers`, `getQuotation`, `LineItemsEditor`.

`salesDraftFormModel.test.ts` không render form. Khóa phần form đang gọi: `nullIfBlank`, canonical ổn định / đổi khi field trim khác nhau, body map chuỗi trống thành `null`, và ném lỗi khi thiếu khách hoặc liên hệ.

`src/lib/bm02SalesFormValidation.test.ts` khóa catalog dòng BM02 ở trên (điều kiện submit): dòng hợp lệ, từng field, số `parseInt`, phủ bì không ép số, sóng theo lớp, kết cấu giấy, màu và band, chống thấm, cán màng, lớp phủ ngoài, pallet, dòng mới, field đầu tiên so với danh sách đầy đủ, prune, banner một dòng, và body bỏ `outerCoatingTc`.
