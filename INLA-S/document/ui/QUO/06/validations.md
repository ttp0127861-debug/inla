# QUO-06 — Validations & rules

| Thuộc tính | Giá trị |
|------------|---------|
| Screen ID | QUO-06 (QUO-07 R&D cùng tab) |
| Route | `/quotations/:code/qa` |
| Code | `QuotePages.tsx` (`QuoteQaPage` và subcomponent QA/R&D trong file) |

Lớp route trước khi render: [access-and-routing.md](../_shared/access-and-routing.md). Mọi người xem được báo giá đều mở được tab; chỉ QA và R&D sửa form của mình. Shell chặn `draft` trước khi form render.

Role sửa form: `canEditForm` (`routeAccess.ts`), gọi qua `quotationAccess.ts`.

## Sửa, lưu, hoàn thành

| Rule | Nguồn trong file / lib |
|------|-------------------------|
| Sửa QA/R&D form | `canEditQaRndForm`: đúng role và `workflowStatus === "qa_rnd_review"`; không xét task chung `qa_rnd_review` (`pending` / `in_progress` / `completed` đều sửa được); **ADMIN không edit** |
| Field enable | `qaLineFormEditable` / `rndLineFormEditable` (server hỗ trợ persist hoặc per-line GET) |
| Lưu QA | `canPersistQa`: role QA + có dòng **dirty** (form khác bản đã lưu, prefill cũng tính; sửa về giá trị cũ → hết dirty; Lưu xong → hết dirty). Nút Lưu luôn hiện với QA, bật khi có dòng dirty; kiểm hợp lệ chạy lúc bấm. Bấm Lưu: (1) dòng chưa mở được tự tải (GET Sales nếu cần, rồi GET QA từng dòng, 4 dòng một đợt); ô API trống được prefill như khi mở dòng; tải lỗi → báo «Không tải được dữ liệu QA dòng n: …», không lưu. (2) `validateQaLines` chạy trên **mọi dòng** (giá trị sau prefill là dữ liệu thật); có lỗi → hiện mọi lỗi trong Notice đỏ, không gọi PUT. (3) Hợp lệ → một lần `PUT /quotations/{code}/qa` gửi **mọi dòng**: dòng dirty `includesQaDetail: true` kèm đủ field, dòng khác `{ lineNumber, includesQaDetail: false }` (server giữ nguyên, không kiểm luật; backend chỉ kiểm dữ liệu frontend gửi). Atomic: một dòng sai → 400, không ghi dòng nào. Lưu xong cập nhật bản đã lưu từ response, không GET lại từng dòng, rồi **chuyển về menu công việc (`/tasks`)** (cả QA và R&D); lỗi kiểm tra / lỗi API → ở lại form |
| Lưu R&D | `canPersistRnd`: role R&D + có dòng **dirty** (như QA). Bấm Lưu: (1) dòng chưa mở được tự tải (`GET .../line-items/{n}/rnd`, 4 dòng một đợt); tải lỗi → «Không tải được dữ liệu R&D dòng n: …», không lưu. (2) `validateRndLines` chạy trên **mọi dòng**; có lỗi → Notice đỏ, không PUT. (3) Một lần `PUT /quotations/{code}/rnd` gửi **mọi dòng**: dòng dirty `includesRndDetail: true` kèm đủ field (gồm `printPlates` P1–P7), dòng khác `{ lineNumber, includesRndDetail: false }`. Atomic: một dòng sai → 400, không ghi dòng nào. Không còn route ghi theo dòng (`PUT .../line-items/{n}/rnd` đã bỏ) |
| Hoàn thành task | Chỉ R&D (`canCompleteRnd`): role R&D + `workflowStatus === "qa_rnd_review"`; không xét task. Bấm: tải + kiểm R&D mọi dòng như Lưu, lưu dòng dirty, rồi complete task chung `qa_rnd_review` → `executor_consolidation`. Thành công → chuyển về danh sách báo giá (`/quotations`); response chỉ gồm header báo giá + QA / R&D từng SKU. **Backend** kiểm lại (400 VALIDATION_ERROR, nhiều lỗi xuống dòng): QA hợp lệ mọi dòng (`qaLineRules.js`), R&D đủ luật mọi dòng (`rndLineRules.js`), mỗi SKU có ít nhất 1 tệp R&D đang sống («Dòng n — Cần ít nhất 1 tệp đính kèm R&D»; tệp của chu kỳ trước còn sống vẫn tính). Hoàn thành ghi phiên bản mới nhất của mọi tệp R&D đang sống vào `quotation_cycle_attachments` (snapshot theo chu kỳ, `053`). QA không có nút Hoàn thành |
| Thêm kết cấu giấy QA | Trong file: `canAdd` = QA, **không ADMIN**; đủ 5 kết cấu → nút tắt, tooltip «Tối đa 5 kết cấu giấy». Kết cấu cuối không có nút Xóa |
| File QA | QA không upload, không xem file. Tab Files bỏ phân vùng «QA», không liệt kê file section `qa` (kể cả file cũ). Backend: presign get section `qa` → 404; presign put/delete, confirm → 403 mọi role |
| Upload R&D (block QA tab) | `RndAttachmentBlock`: chỉ R&D (`canEditQaRndForm` R&D: không ADMIN, báo giá ở `qa_rnd_review`); tối đa **10 tệp mỗi SKU** (phân vùng khác 5). Tab Files: chỉ R&D thấy phân vùng «R&D». Backend: presign / confirm / xóa tệp `rnd` của role khác → **403**; ngoài `qa_rnd_review` → 409 |
| Tải dòng R&D | Như QA: mỗi dòng tải `GET .../line-items/{n}/rnd` một lần (mở dòng ở khối R&D, Lưu, Hoàn thành dùng chung). Đang tải: thân dòng `aria-busy`, từng field giữ nhãn + icon với shimmer thay ô nhập (pallet, Loại sóng với ⓘ chưa bấm được, bảng in P1–P7, khung tệp), mục con Sóng / In ấn / Thành phẩm vẫn mở được; không có ô nhập nên dữ liệu tải về không ghi đè chữ đang gõ. Tải lỗi → «Không tải được dữ liệu R&D dòng n: …» + nút «Thử lại» (`rnd-line-error-{n}`, `rnd-line-retry-{n}`). Đóng / mở lại dòng giữ chữ đang gõ, không GET lại |
| Danh sách tệp R&D | Như tệp Sales: `attachments` trong `GET .../line-items/{n}/rnd` (tệp `rnd` đang sống của dòng, mới nhất trước), không có API danh sách riêng. Mỗi tệp hiện bằng thẻ tệp chung với form Sales (`AttachmentItemCard`): biểu tượng tệp có nhãn đuôi, tên, dung lượng, nút icon Tải xuống và Xóa (Xóa chỉ khi được tải lên); người chỉ xem thấy thêm thời gian tải lên, không có Xóa. Đang tải: shimmer cùng khung thẻ. Tải lên / xóa xong đọc lại GET đó, chỉ thay danh sách tệp, không đụng dữ liệu form |
| Cache dòng | Đổi `code` quotation → clear sales/QA/RND cache; prune expand/dirty theo danh sách line |
| Bảng SKU chung | Tab Kỹ thuật chỉ có **một bảng SKU** (`TechLineItemsTable`, `tech-form-block`, hàng `qa-line-{n}`), nút in ở ô header đầu tiên. Mở / đóng dòng dùng một state `expanded`; mở dòng tải Sales + QA + R&D. Thân dòng gồm hai khối riêng: **Form QA** (`qa-form-block`, tiêu đề `qa-form-title`) rồi **Form R&D** (`rnd-form-block`, `rnd-form-title`). Role không bị ẩn khối nào (mọi người xem được tab thấy cả hai, ô nhập chỉ bật cho đúng role) |
| Nút in form | `PrintTechFormsMenu` (compact) trong ô header đầu bảng SKU (`print-form-menu`, `aria-haspopup="menu"`): bấm mở menu hai mục «Quy định tiêu chuẩn kỹ thuật» (`print-form-qa`) và «Quy định phương án sản xuất chuẩn» (`print-form-rnd`); đóng khi chọn, Escape hoặc bấm ra ngoài. Mục chỉ hiện khi `canPrintForm`: `workflowStatus` ∈ {`executor_consolidation`, `approved`, `rejected`, `closed`}; ẩn ở `draft`, `qa_rnd_review`, `cancelled` (không form nào được in thì không hiện nút). Chọn mục → `POST /quotations/{code}/print` `{ form: "qa" \| "rnd" }` → presigned URL → tải PDF (không đổi trang, không polling/retry); đang gọi thì khóa nút + spinner (không in hai lần); lỗi → toast. PDF: QA ngang (`FORM-QA`), R&D đứng (`BM03-QT02-LTM`). Chi tiết: [print-form.md](../_shared/print-form.md) |
| Cột bảng SKU | #, Tên SP, Loại thùng, Kiểu dáng thùng (mô tả sản phẩm của form Sales, landing `boxCategory` / `boxStyle`; trống → «—»), Sóng; cả hai khối cùng cột. Không còn cột «In» theo SKU và không còn cột Bục / Nén (vẫn nhập trong Phân tích QA). Không có FGCODE (bỏ khỏi sản phẩm, migration `062`) |
| Bảng SKU khi cuộn | Như bảng SKU tab Sales: header bảng dính dưới thanh tab; hàng tóm tắt SKU dính chồng dưới header khi cuộn qua (có bóng đổ khi đã dính); SKU đang mở có phần chi tiết ngay dưới chồng dính được tô nền `--color-sku-active` (`#d0e3ff`, chung với bảng Sales, `styles/tokens.css`; `data-active`). Bảng rộng hơn màn hình thì cuộn ngang trong khung. Code: `QaRndExpandableTableShell` (`stickySummary`), `useSkuStickyStack`, `lib/skuStickyStack.ts`. Bảng Tổng hợp (QUO-08) không bật |

## Form QA theo dòng (`QaLineFieldsBody`)

Luật giống backend (`backend/quotation/src/services/qaLineRules.js`), frontend `qaLineError` / `validateQaLines` (`lib/qaRndLineData.ts`). Chạy ở **mọi lần Lưu** trên mọi dòng (frontend chặn trước, backend trả 400 VALIDATION_ERROR, không ghi) và khi R&D Complete task chung. N = `layerCount` của dòng Sales (2, 3, 5, 7).

| Field | API | Bắt buộc khi Lưu | Prefill / ⓘ |
|-------|-----|------------------|-------------|
| Bục | `runBurstStandard` | ★ | prefill + ⓘ |
| Nén | `runCompressionStandard` | ★ | prefill + ⓘ |
| Trọng lượng | `runWeightLimitStandard` | | prefill + ⓘ |
| Nén cạnh | `runEdgeCrushStandard` | | ⓘ như cũ |
| Góc trượt (độ) | `runSlipAngleStandard` | | không prefill, không ⓘ |
| Chống thấm | `runMoistureResistance` (control Sales `Bm02SubSelect`, 4 giá trị, không có lựa chọn trống) | ★ | prefill từ `moistureResistance`; ⓘ |
| TC chống thấm | `runMoistureResistanceTc` (số; khi sửa: control Sales `InputWithInlineSuffix` đơn vị «s»; chỉ xem: như các field QA khác (`QaMetricSalesField`), giá trị rồi đơn vị «(s)» liền kề; đọc số như Sales: `isRequiredText` + `strictDecimal`, chỉ chữ số, dấu phẩy/chấm thập phân) | ★ > 0 khi khác «Không chống thấm»; null khi «Không chống thấm» (ô chỉ xem «—») | dùng chung ⓘ với Chống thấm: «Chống thấm 2 mặt — 140» |
| Ghi chú | `runQaNote` (textarea) | | **không prefill, luôn để trống** (đổi 2026-12-11; trước đây prefill từ `paperStructureNote`); ⓘ |
| Kết cấu giấy 1..5 | `runPaperStructures` | ★ 1–5 kết cấu; lớp 1..N có loại giấy + định lượng; N+1..7 trống | ⓘ cạnh mỗi nhãn, cùng nội dung: `paperStructure1..N` kèm «Lớp n» |

- Mọi ⓘ hiện cả chế độ sửa và xem.
- Prefill (Bục, Nén, Trọng lượng, Chống thấm + TC; **không gồm Ghi chú**) chỉ áp vào ô trống khi dòng chưa có dữ liệu QA nào trên server; giá trị prefill là dữ liệu thật (được lưu, tính dirty). **Form sửa QA:** dòng đã có dữ liệu QA trên server → hiện đúng dữ liệu QA, không prefill bất kỳ ô nào; chưa tải xong dữ liệu server của dòng → ô để trống (không tạm hiện Sales); chỉ khi server xác nhận dòng chưa có dữ liệu QA mới prefill. **Màn xem** (user không sửa được QA): hiện trung thực dữ liệu QA đã lưu, không prefill từ Sales; ô QA chưa nhập hiện «—» (ⓘ Sales vẫn xem được).
- Mỗi kết cấu hiện N cột; payload chỉ gửi lớp 1..N.
- Message lỗi: «Dòng n — Nhập Bục», «Dòng n — Chọn Chống thấm», «Dòng n — Nhập TC chống thấm (lớn hơn 0)», «Dòng n — Kết cấu giấy s, lớp l: nhập loại giấy / nhập định lượng / phải để trống (dòng có N lớp)», «Dòng n — Tối đa 5 kết cấu giấy».
- Đã bỏ khỏi form (`052`): nút Hoàn thành của QA, upload và danh sách file QA, Kết quả đánh giá chất lượng, Yêu cầu chất lượng, KCG.

## Form R&D theo dòng (`RndLineFieldsBody`, QUO-07)

Dữ liệu R&D lưu **theo SKU** ở `quotation_line_items_rnd` và `quotation_line_items_rnd_print_plates` (P1–P7). Không có biên bản phát triển trong phần mềm (bảng `quotation_development_minutes` và API `development-minutes` đã bỏ ở `053`); biểu mẫu BM03 chỉ là tài liệu tham khảo của khách.

Luật giống backend (`backend/quotation/src/services/rndLineRules.js`), frontend `rndLineError` / `validateRndLines` (`lib/qaRndLineData.ts`). Chạy ở mọi lần Lưu trên mọi dòng và khi R&D Hoàn thành.

| Nhóm | Field | API | Luật |
|------|-------|-----|------|
| Phân tích R&D | Bảng in, Khuôn bế, Mã báo giá bảng in / khuôn bế | `layoutCode`, `dieCode`, `layoutQuoteCode`, `dieQuoteCode` | |
| | Chi phí bản in ★ | `printingPlateCost` | số ≥ 0 (0 hợp lệ; dấu phẩy thập phân ok) |
| | Chi phí khuôn bế ★ | `dieCost` | số ≥ 0 |
| | Phương án sản xuất ★ | `productionPlan` | không rỗng |
| | Ghi chú kỹ thuật | `rndNote` | |
| Xếp pallet | Số thùng/lớp ★, Số lớp ★, Số vòng màng phim ★ | `palletCartonsPerLayer`, `palletLayers`, `palletWrapRounds` | 10–16; 4–7; 0–10 |
| Sóng | Loại sóng (ⓘ Sales), Cán lằn, Kích thước tấm, Khác | `fluteKind`, `creasing`, `sheetSize`, `fluteOther` | |
| In ấn (P1–Pn) | Mã mực, Thành phần công thức, Định mức, Trame, Anilox | `printPlates[]` (`plateNo` 1..7, `colorSystem`, `formulaComposition`, `quota`, `trame`, `anilox`) | Anilox: chỉ chữ số, tối đa 4 ký tự; Trame: trống hoặc 50, 55, …, 100. **Số bảng hiện thừa hưởng «Số màu mực» của Sales** (2 màu → P1, P2; 3 màu → P1, P2, P3; 0 màu → không bảng); không bao giờ giấu bảng đã có dữ liệu (số hiện = lớn hơn giữa số màu Sales và P có dữ liệu cao nhất). R&D (đang sửa) có nút **+** thêm P kế tiếp (tối đa P7) và **−** bớt P cuối (tối thiểu 0); bớt thì **xóa trắng dữ liệu** bảng bị bớt. Số bảng đang hiện là trạng thái giao diện, không lưu DB (API vẫn gửi đủ 7 bảng, bảng không dùng rỗng); mở lại thì tính lại từ Sales và dữ liệu. QA / chỉ xem không có +/− |
| | Khác | `printOtherNotes` | |
| Thành phẩm | Dán, Ghim, Bế, Cán màng, Cách bó cột, Đóng pallet | `finishGlue`, `finishStaple`, `finishDieCut`, `filmLamination`, `bundlingMethod`, `palletNotes` | |
| Tệp | Tệp đính kèm R&D (0/10) | `section = rnd`, theo dòng | Hoàn thành cần ≥ 1 tệp mỗi SKU |

- Message lỗi: «Dòng n — Nhập Chi phí bản in (số ≥ 0)», «Dòng n — Nhập Chi phí khuôn bế (số ≥ 0)», «Dòng n — Nhập Phương án sản xuất», «Dòng n — Chọn số thùng/lớp pallet (10–16)», «Dòng n — Chọn số lớp pallet (4–7)», «Dòng n — Số vòng màng phim không hợp lệ (0–10)», «Dòng n — Bảng in Pk: Anilox chỉ gồm chữ số, tối đa 4 ký tự», «Dòng n — Bảng in Pk: Trame phải là 50, 55, …, 100».
- `data-testid` (SIT): `rnd-line-body-{n}`, `rnd-analysis-toggle-{n}`, `rnd-field-{apiKey}-{n}` (gồm chi phí, pallet, Sóng, Khác in ấn, Thành phẩm), `rnd-flute-toggle-{n}`, `rnd-plates-toggle-{n}`, `rnd-finish-toggle-{n}`, `rnd-plate-{n}-{k}` và `rnd-plate-{n}-{k}-{field}`, `rnd-attachments-{n}`, `rnd-line-error-{n}`, `rnd-line-retry-{n}`, `rnd-field-fluteKind-{n}-info`, `rnd-save`, `rnd-complete`, `rnd-error-banner`.
