# QUO-02 — Validations & rules

| Thuộc tính | Giá trị |
|------------|---------|
| Screen ID | QUO-02 |
| Route | `/quotations/new` |
| Code | `QuotePages.tsx` → `QuoteCreatePage`; form `frontend/src/pages/quotation/sales/SaleQuoteForm.tsx` |

Lớp route trước khi render: [access-and-routing.md](../_shared/access-and-routing.md).

Sửa nháp dùng cùng `SaleQuoteForm` (`mode="edit"`). Guard và luồng chỉ có lúc edit: [QUO-03](../03/validations.md).

Form nháp (create và edit) không có nút in: chỉ form Sales ở [QUO-05](../05/validations.md) (báo giá đã gửi) mới có, xem [print-form.md](../_shared/print-form.md).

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

`formDirty` khi baseline đã có và `salesFormCanonical(form)` khác baseline. Canonical trim customer, contact và dòng BM02 (`lineItemsToInput`). Form không có field header chu kỳ (ghi chú, mô tả in, nơi/thời gian giao, yêu cầu bổ sung): không follow header của template BM02 vì khách hàng đã quyết định bỏ; payload Lưu nháp chỉ có `customerId`, `contactId`, `lineItems`. Dirty tính cả file chờ upload và file chờ xóa.

State create bắt đầu từ `emptySalesForm`: một dòng BM02 trống.

## BM02 — rule form dùng để chặn submit

`lineErrors` = `validateLineItemDrafts` (`validateBm02LineItemDrafts` trong `bm02LineItems.ts`). Mỗi dòng thiếu/sai thì `{ lineNumber, fields }`. Form không tự kiểm field; nó chỉ đọc mảng lỗi.

“Có ít nhất một dòng” gần như luôn đúng vì state bắt đầu với một dòng trống. Chặn thực tế là dòng đó phải qua catalog dưới đây. Catalog này là điều kiện **Lưu & xử lý** (submit), **không** chặn Lưu nháp; Lưu nháp theo mục «Rule Lưu nháp» bên dưới. Catalog mô tả **hiện trạng code**, kể cả chỗ danh sách lỗi, field đầu tiên, nhãn banner và payload lệch nhau.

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
| `outerDimensions` + `outerLengthMm` + `outerWidthMm` + `outerHeightMm` | ít hơn 2 trong 3 ô phủ bì có trim khác rỗng. Không đòi số. `aa` và `bb` và ô trống vẫn qua. Cả bốn tên được đẩy mỗi khi cụm lỗi, không chỉ ô đang trống | Phủ bì (≥2 chiều, D > R), Phủ bì D, Phủ bì R, Phủ bì C |
| `outerDimensions` + `outerLengthMm` + `outerWidthMm` (ràng buộc D > R) | **Chiều dài phủ bì phải lớn hơn chiều rộng phủ bì** (nghiêm ngặt: D = R sai). Chỉ xét khi cả D và R đều là số > 0; thiếu một trong hai hoặc không phải số thì không xét. Tô đỏ ô D và R. BE kiểm cùng rule ở submit (`VALIDATION_ERROR`, «Outer length must be greater than outer width») | Phủ bì (≥2 chiều, D > R), Phủ bì D, Phủ bì R |
| `innerDimensions` + `innerLengthMm` + `innerWidthMm` (ràng buộc D > R) | Như trên cho **lọt lòng**: lọt lòng vẫn không bắt buộc, nhưng nhập cả D và R (số > 0) thì D phải lớn hơn R. Tô đỏ ô D và R lọt lòng. BE kiểm ở submit («Inner length must be greater than inner width») | Lọt lòng (D > R), Lọt lòng D, Lọt lòng R |
| `innerDimensions` + ô lọt lòng sai (định dạng) | ô lọt lòng khác trống phải là số không dấu, tối đa một dấu thập phân (`300`, `300,5`, `300.5`). `300mm`, `~300`, `300±2` sai. Dạng chấm ngăn nghìn (`1.200`) cũng sai, không đổi ngầm thành 1,2. Tô đỏ đúng ô sai; chặn cả **Lưu nháp** | Lọt lòng (chỉ nhập số, D > R), Lọt lòng D/R/C |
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
| `outerCoating` | **Không bắt buộc** (bỏ ngày 2026-12-11): để trống vẫn hợp lệ, cột tiêu đề không còn dấu `*`. Có chữ thì phải có TC (dòng dưới) | — |
| `outerCoatingTc` | lớp phủ ngoài **sau trim** khác rỗng và TC trim rỗng. Phủ trống hoặc chỉ khoảng trắng thì không thêm TC | TC lớp phủ ngoài |
| `unitsPerBundle` | không `intPositive` | giữ nguyên key `unitsPerBundle` (chưa có nhãn) |
| `bundlesPerPallet` | `palletStackStrapped` và số bó không `intPositive`. Không buộc pallet thì ô trống vẫn qua | giữ nguyên key `bundlesPerPallet` |
| `deliveryLocation` | trim rỗng. Địa điểm giao chỉ có trên **dòng** | Địa điểm giao |

Sóng theo số lớp, chỉ mã: lớp `2` và `3` là `T E B C A`; lớp `5` là `BT BE BC AB`; lớp `7` là `CTE CBE ATE ABE`. So khớp không phân hoa thường. Đổi số lớp trên UI (`fluteAfterLayerChange`): mã còn trong list mới thì giữ, không còn thì gán option đầu (`5` → `BT`, `7` → `CTE`, về `2`/`3` → `T`). Lớp không hợp lệ thì hàm trả `""`.

Thứ tự tên trong mảng lỗi là thứ tự `if` trong `invalidFieldsForBm02Row` (sóng và lớp trước số lượng). Banner nối đúng thứ tự đó.

Dòng mới trống lỗi đúng các field: `itemName`, `quantity`, `productionVolume`, bốn tên phủ bì, `boxStyle`, `paperStructureNote`, `productWeightG`, `burstWithDriverNote`, `compressionStrengthNote`, `unitsPerBundle`, `deliveryLocation`. Sóng `T`, lớp `3`, màu `0`, loại thùng, chống thấm và cán màng mặc định không nằm trong danh sách.

### Field có trên dòng nhưng không vào danh sách lỗi

`sapCode`, `itemCode`, `quantityUnit`, lọt lòng (`innerLengthMm` / `innerWidthMm` / `innerHeightMm`), `burstWithoutDriverNote`, `salesLineNote`, `lineSalesNote`, `palletColumnStrap`, `palletStackUnstrapped`, `shrinkWrap`, `noShrinkWrap`. Lọt lòng trống không lỗi; chỉ lỗi khi ô có nhập sai định dạng hoặc D ≤ R (hai dòng `innerDimensions` ở bảng trên).

### Hai lối đọc lỗi

`invalidFieldsForBm02Row` liệt kê mọi field cùng lúc. Form nháp tô viền đỏ và nền hồng cho đúng tập đó.

`firstInvalidBm02SummaryStep` chỉ trả bước summary đầu tiên, trái sang phải: tên SP, SL, sản lượng, đơn vị sản lượng, lọt lòng (ô sai định dạng, hoặc nhập cả D và R mà D ≤ R), phủ bì (thiếu chiều hoặc D ≤ R), lớp, sóng. `firstInvalidBm02DetailField` trả `null` khi summary còn lỗi; summary sạch thì trả một field detail đầu tiên theo thứ tự bảng trên, từ loại thùng đến địa điểm giao. Chevron đỏ khi dòng thu gọn dùng `bm02HasDetailOnlyErrors`: summary sạch và còn lỗi detail. Panel đang mở tô theo danh sách đầy đủ, không theo field đầu tiên.

`pruneBm02LineValidation` chỉ giữ field đã lưu mà hiện vẫn lỗi. Không thêm field mới. Mọi field đã lưu đều hết lỗi thì bỏ cả dòng, kể cả khi dòng đang lỗi field khác. Mọi field đã lưu vẫn còn lỗi thì trả đúng mảng cũ.

### Banner khi submit bị chặn

`bm02DraftSaveBlockedMessage` chỉ đọc **dòng lỗi đầu** trong mảng `validateBm02LineItemDrafts` (thứ tự mảng form, không sort). Có nhãn thì `SKU dòng {n}: thiếu/sai {nhãn}.`. Không có field hoặc mảng rỗng thì `Sửa lỗi BM02 trước khi lưu nháp.` Field không có trong map nhãn hiện đúng key. Banner này thuộc catalog submit; Lưu nháp chỉ có banner cho lọt lòng sai định dạng.

## Rule Lưu nháp

Không rule nào chặn Lưu nháp: không độ đầy đủ, không rule nghiệp vụ, không khoảng giá trị, không độ dài, không cặp cờ, không bắt có dòng. **Ngoại lệ:** khách + liên hệ (danh tính của nháp), và ô lọt lòng sai định dạng (body sẽ mất hoặc đổi giá trị). Giá trị ngoài khoảng vẫn lưu. Ô số trên UI chỉ nhận ký tự hợp lệ; body sai kiểu JSON bị backend trả 400.

Giữ lại vì là giới hạn bảo mật/hợp đồng, không phải rule dữ liệu: quyền Sales và quan hệ Sales–khách, hình dạng body, id UUID, `lineNumber` duy nhất, file đính kèm (đuôi/MIME/dung lượng/số file/tên), tối đa 200 dòng, nút **Lưu nháp** khóa khi form chưa đổi.

Validation đầy đủ (catalog ở trên và trigger DB) chỉ áp khi submit và mọi bước sau.

## Ba ngưỡng nút

| Việc | Điều kiện trên form |
|------|---------------------|
| **Lưu nháp** bật | được sửa, có khách, có liên hệ, form dirty. Dirty tính cả file chờ upload và file chờ xóa |
| **Lưu & xử lý** bật | được sửa, có khách, có liên hệ, ≥ 1 dòng, `lineErrors` rỗng. File chờ upload/xóa **không còn khóa** nút (đổi 2026-12-11): bấm thì lưu DB, rồi tải file lên S3 / xóa file đã bỏ, rồi mới submit; tải lỗi → báo tên tệp, không submit, bấm lại tải lại |

**Lưu nháp** không nhìn `lineErrors` (catalog submit); khi bấm chỉ kiểm định dạng lọt lòng.

**Lưu & xử lý** khi chưa đủ thì disabled. Tooltip *"Bạn không thể submit báo giá khi chưa đủ thông tin!"*; (tooltip *"Lưu nháp trước khi gửi xử lý."* khi còn file chờ đã bỏ). Submit không đòi form dirty: bản chưa sửa vẫn gửi được nếu dữ liệu đã đủ.

Không còn ngưỡng «Upload ảnh»: chọn file chỉ thêm vào danh sách chờ, không phụ thuộc `lineErrors`.

Trong lúc đang hydrate: cả hai nút và **Hủy** khóa. Hydrate chỉ xảy ra ở edit ([QUO-03](../03/validations.md)).

## Lưu nháp

1. Không phải Sales → banner lỗi, dừng.
2. Không dirty → dừng im lặng.
3. Thiếu khách hoặc liên hệ → *"Chọn khách hàng và người liên hệ."*
4. Ô lọt lòng sai định dạng → banner *"SKU dòng {n}: Lọt lòng D «…» không hợp lệ. Chỉ nhập số, không dùng dấu chấm ngăn nghìn (vd. 1200 hoặc 300,5)."*, dừng.
5. Đưa job vào hàng đợi lưu nền (không kiểm giá trị khác, không đòi có dòng): body **mọi SKU** (`salesBodyFromForm`, chuỗi blank thành `null`) + file chờ upload + file chờ xóa.
6. **Chuyển ngay** tới `homeFor(groups)` (Sales → `/dashboard`), không chờ API.
7. Hàng đợi: tạo → `POST /quotations` rồi upload file (presign PUT cho từng file chờ, dùng mã vừa có); sửa → `PUT /quotations/{code}` trước, **chỉ khi PUT thành công** mới upload file và xóa object S3 (tuần tự, không song song: PUT lỗi thì không để lại object mồ côi trên S3; issue #127). PUT lỗi → không presign, không upload, không xóa; **Thử lại** chạy lại từ PUT. Upload lỗi → **Thử lại** chỉ upload lại file lỗi, không PUT lại.
8. Xong → toast *"Đã lưu nháp {mã}."* Lỗi → toast lỗi kèm nút **Thử lại** và **Mở nháp** (nút sau chỉ có khi đã có mã).
9. Đóng hoặc tải lại tab khi còn job → trình duyệt hỏi xác nhận.

## Lưu & xử lý

1. Không được sửa → dừng im lặng.
2. Không có dòng, hoặc chưa có liên hệ → banner tương ứng.
3. Còn lỗi dòng (catalog submit) → dừng im lặng (nút đã disabled). File chờ không chặn: sau khi lưu DB (POST/PUT) tải file chờ lên S3 và xóa file đã bỏ (best-effort), rồi mới gọi submit.
4. **Chỉ create:** `createQuotation` rồi `submitQuotation`. Edit: `updateQuotationDraft` rồi `submitQuotation`.
   - Create: POST gửi `clientRequestId` (UUID sinh một lần, giữ đến khi POST thành công) nên mất phản hồi rồi bấm lại không tạo nháp trùng. POST xong thì giữ mã; submit lỗi rồi bấm lại thì `updateQuotationDraft(mã đó)` rồi `submitQuotation`, không POST lại (SS-H1).
5. Xong thì sang `/quotations/{code}` (màn xem, không còn `/edit`).
6. Lỗi API hiện banner, trừ trường hợp ở bước 7.
7. Khách không còn gán cho Sales (ADMIN đã gỡ quan hệ Sales–khách sau khi Sales chọn khách hoặc lưu nháp): POST/PUT nháp hoặc submit trả 400 `CUSTOMER_NOT_ASSIGNED`. Form hiện **toast lỗi** *"Khách hàng {tên khách} đã không gán cho bạn. Liên hệ admin để biết chi tiết."* (tên lấy từ khách đang chọn trên form; không có tên thì bỏ tên). Không hiện banner, ở lại form, không chuyển trang. Backend không ghi gì, nháp giữ nguyên.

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
- «Lưu & xử lý» bị chặn vì khách không còn gán cho Sales (`CUSTOMER_NOT_ASSIGNED`) báo bằng toast lỗi, không banner (mục «Lưu & xử lý», bước 7).

## Test

`frontend/src/pages/quotation/sales/SaleQuoteForm.test.tsx` — user mock Sales `sales.user`. Năm case hiện có:

1. Create có heading **Tạo báo giá mới**.
2. Create chưa chọn khách: không có nút **Lưu & xử lý**, có câu *"Chọn khách hàng để nhập yêu cầu báo giá."*
3. Create không hiện **Mã báo giá** và **Mã số yêu cầu báo giá**.
4. Edit đang hydrate không hiện hai ô đó; kicker vẫn `{mã} · Bản nháp`.
5. Edit, báo giá không còn draft: redirect sang màn xem — ghi ở [QUO-03](../03/validations.md).

Case mới (thêm ở T11–T18):

- Lưu nháp với dòng thiếu field (catalog submit) vẫn được lưu.
- Lưu nháp với giá trị sai khoảng/độ dài vẫn được lưu; chỉ thiếu khách/liên hệ mới chặn.
- Chuyển trang trước khi API trả.
- Một request chứa mọi SKU.
- Presign PUT cho mỗi file chờ.
- Tạo mới: upload sau khi có mã.
- Xóa S3 sau khi DB thành công.
- Toast lỗi (Thử lại / Mở nháp).
- Không gọi API list attachments.
- «Lưu & xử lý» nhận `CUSTOMER_NOT_ASSIGNED` → toast có tên khách, không banner, không chuyển trang (SS-F5).

Mock cắt `listCustomers`, `getQuotation`, `LineItemsEditor`.

`salesDraftFormModel.test.ts` không render form. Khóa phần form đang gọi: `nullIfBlank`, canonical ổn định / đổi khi field trim khác nhau, body map chuỗi trống thành `null`, và ném lỗi khi thiếu khách hoặc liên hệ.

`src/lib/bm02SalesFormValidation.test.ts` khóa catalog dòng BM02 ở trên (điều kiện submit): dòng hợp lệ, từng field, số `parseInt`, phủ bì không ép số, sóng theo lớp, kết cấu giấy, màu và band, chống thấm, cán màng, lớp phủ ngoài (không bắt buộc), ràng buộc D > R của phủ bì và lọt lòng, pallet, dòng mới, field đầu tiên so với danh sách đầy đủ, prune, banner một dòng, và body bỏ `outerCoatingTc`.
