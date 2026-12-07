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
| Lưu QA | `canPersistQa`: role QA + có dòng **dirty** (form khác bản đã lưu, prefill cũng tính; sửa về giá trị cũ → hết dirty; Lưu xong → hết dirty). Nút Lưu luôn hiện với QA, bật khi có dòng dirty; kiểm hợp lệ chạy lúc bấm. Bấm Lưu: (1) dòng chưa mở được tự tải (GET Sales nếu cần, rồi GET QA từng dòng, 4 dòng một đợt); ô API trống được prefill như khi mở dòng; tải lỗi → báo «Không tải được dữ liệu QA dòng n: …», không lưu. (2) `validateQaLines` chạy trên **mọi dòng** (giá trị sau prefill là dữ liệu thật); có lỗi → hiện mọi lỗi trong Notice đỏ, không gọi PUT. (3) Hợp lệ → một lần `PUT /quotations/{code}/qa` gửi **mọi dòng**: dòng dirty `includesQaDetail: true` kèm đủ field, dòng khác `{ lineNumber, includesQaDetail: false }` (server giữ nguyên, không kiểm luật; backend chỉ kiểm dữ liệu frontend gửi). Atomic: một dòng sai → 400, không ghi dòng nào. Lưu xong cập nhật bản đã lưu từ response, không GET lại từng dòng |
| Lưu R&D | `canPersistRnd`: role + API support + `validateRndLines` (pallet, phương án SX, …) |
| Hoàn thành task | Chỉ R&D (`canCompleteRnd`): `canPersistRnd` (gồm `workflowStatus === "qa_rnd_review"`) **và** form QA hợp lệ (`validateQaLines`), kể cả khi form QA đang khóa với R&D; không xét task. Gọi complete task chung `qa_rnd_review` → `executor_consolidation`; có thể kèm development minutes. QA không có nút Hoàn thành |
| Thêm kết cấu giấy QA | Trong file: `canAdd` = QA, **không ADMIN**; đủ 5 kết cấu → nút tắt, tooltip «Tối đa 5 kết cấu giấy». Kết cấu cuối không có nút Xóa |
| File QA | QA không upload, không xem file. Tab Files bỏ phân vùng «QA», không liệt kê file section `qa` (kể cả file cũ). Backend: presign / confirm section `qa` → 403 mọi role |
| Upload R&D (block QA tab) | `RndAttachmentBlock`: R&D, **không ADMIN** |
| Cache dòng | Đổi `code` quotation → clear sales/QA/RND cache; prune expand/dirty theo danh sách line |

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
| TC chống thấm | `runMoistureResistanceTc` (số; control Sales `InputWithInlineSuffix` đơn vị «s»; đọc số như Sales: `isRequiredText` + `strictDecimal`, chỉ chữ số, dấu phẩy/chấm thập phân) | ★ > 0 khi khác «Không chống thấm»; null khi «Không chống thấm» (ô chỉ xem «—») | dùng chung ⓘ với Chống thấm: «Chống thấm 2 mặt — 140» |
| Ghi chú | `runQaNote` (textarea) | | prefill từ `paperStructureNote`; ⓘ |
| Kết cấu giấy 1..5 | `runPaperStructures` | ★ 1–5 kết cấu; lớp 1..N có loại giấy + định lượng; N+1..7 trống | ⓘ cạnh mỗi nhãn, cùng nội dung: `paperStructure1..N` kèm «Lớp n» |

- Mọi ⓘ hiện cả chế độ sửa và xem.
- Prefill chỉ áp vào ô trống khi dòng chưa có dữ liệu QA nào trên server; giá trị prefill là dữ liệu thật (được lưu, tính dirty).
- Mỗi kết cấu hiện N cột; payload chỉ gửi lớp 1..N.
- Message lỗi: «Dòng n — Nhập Bục», «Dòng n — Chọn Chống thấm», «Dòng n — Nhập TC chống thấm (lớn hơn 0)», «Dòng n — Kết cấu giấy s, lớp l: nhập loại giấy / nhập định lượng / phải để trống (dòng có N lớp)», «Dòng n — Tối đa 5 kết cấu giấy».
- Đã bỏ khỏi form (`052`): nút Hoàn thành của QA, upload và danh sách file QA, Kết quả đánh giá chất lượng, Yêu cầu chất lượng, KCG.
