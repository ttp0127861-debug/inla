# QUO — Nút in form (PDF)

Dùng chung cho form Sales ([QUO-05](../05/validations.md)), form QA và form R&D ([QUO-06/07](../06/validations.md)). Thay tính năng in cũ (cột «In» theo SKU, `window.print()`, CSS `@media print`), đã bỏ hoàn toàn. Không kết nối máy in: nút tải về một file PDF.

## Hành vi

- Nút icon máy in nằm **trong ô header đầu tiên của bảng SKU** (cột mở rộng, nút nhỏ), tiêu đề «Form Sales» chỉ còn cho trình đọc màn hình. Tab Sales: nút trực tiếp, `aria-label` / tooltip «In form Sales», `data-testid` `print-form-sales`. Tab Kỹ thuật (QA + R&D dùng **một bảng SKU chung**): một nút (`print-form-menu`) mở **menu hai mục**: «Quy định tiêu chuẩn kỹ thuật» (`print-form-qa`, in form QA) và «Quy định phương án sản xuất chuẩn» (`print-form-rnd`, in form R&D); mục chỉ hiện nếu `canPrintForm` cho phép form đó. Code: `PrintFormButton.tsx` (`PrintFormButton`, `PrintTechFormsMenu`), `canPrintForm.ts`, `lib/downloadUrl.ts`, `printQuotationForm` trong `api/quotations.ts`.
- Bấm → `POST /quotations/{code}/print` body `{ "form": "sales" | "qa" | "rnd" }` → `200 { url, fileName }`. `url` là presigned GET (S3, `Content-Disposition: attachment`). Frontend tạo `<a>` ẩn (`href=url`, `download=fileName`, `rel="noopener"`), click rồi gỡ; trình duyệt tự tải file, không đổi trang. Backend trả URL khi file đã có trên S3 (file-generator chạy đồng bộ), nên không polling, không retry; bấm lần đầu có thể mất 1–3 giây. Key file là hash của (template + nội dung template/logo + dữ liệu), bấm lại cùng nội dung dùng lại file cũ (giờ in là giờ của lần sinh đầu).
- Đang gọi API: nút khóa và hiện spinner thay icon (`aria-busy`), bấm đúp chỉ gọi một lần.
- Lỗi (403, 404, 409, 400, 500, mất mạng): toast lỗi, nội dung từ `quotationsErrorMessage` (403 «Bạn không có quyền thực hiện thao tác này.», 404 «Không tìm thấy báo giá.», 409 lấy `error.message` của backend, lỗi khác theo bảng chung). Không tải file; nút mở khóa để bấm lại.

## Điều kiện hiện nút (`canPrintForm(form, workflowStatus)`)

Nút **ẩn hẳn** khi không đủ điều kiện (không tắt mờ). Frontend không thêm luật theo role: quyền xem tab do route guard, quyền in do backend (403).

| Form | Hiện khi `workflowStatus` ∈ | Ẩn khi |
|------|-----------------------------|--------|
| Sales | `qa_rnd_review`, `executor_consolidation`, `approved`, `rejected`, `closed` | `draft`, `cancelled` |
| QA | `executor_consolidation`, `approved`, `rejected`, `closed` | `draft`, `qa_rnd_review`, `cancelled` |
| R&D | `executor_consolidation`, `approved`, `rejected`, `closed` | `draft`, `qa_rnd_review`, `cancelled` |

## PDF do backend sinh (template quyết định, frontend không can thiệp)

| Form | Template | Tiêu đề tài liệu | Hướng giấy |
|------|----------|------------------|------------|
| Sales | `BM02-QT01-BH` | YÊU CẦU BÁO GIÁ | ngang |
| QA | `FORM-QA` | QUY ĐỊNH TIÊU CHUẨN KỸ THUẬT | ngang |
| R&D | `BM03-QT02-LTM` | QUY ĐỊNH PHƯƠNG ÁN SẢN XUẤT CHUẨN | đứng |

Tên file lấy từ `fileName` backend trả về.

Header chung của cả 3 form (BM02, QA, R&D): logo bên trái, «CÔNG TY TNHH IN L.A» cạnh logo, «Mã tài liệu: <mã>» in nghiêng canh phải (BM02-QT01-BH, FORM-QA, BM03-QT02-LTM), rồi đường kẻ nâu. Địa chỉ, MST, website không còn in ở header. «FORM-QA» là tên template, chưa phải mã tài liệu chính thức.

Form Sales (BM02) dưới tiêu đề: «Số: <mã báo giá>, khách hàng: <tên khách hàng>» canh giữa trên **một dòng** (tên khách hàng lấy từ `customerName`, in đậm); «Gửi: **Phòng Kế hoạch**»; «Đề nghị phòng Kế hoạch làm báo giá cho mặt hàng sau:»; rồi **một bảng SKU 17 cột** (1 hàng / SKU, một hàng header lặp lại ở mỗi trang; dữ liệu **hoàn toàn từ form Sales**, `printForm.js` `buildSalesLine`), tương ứng bảng Excel của user. Thứ tự cột và cách xuống dòng ở header, canh **giữa** cả ngang lẫn dọc ở mọi ô: STT (= số SKU); TÊN SẢN PHẨM; QUY CÁCH / LỌT LÒNG; QUY CÁCH PHỦ BÌ DÀI / ×RỘNG×CAO; LỚP; SÓNG; ĐỘ / BỤC (`burst_with_driver_note`); ĐỘ / NÉN; TRỌNG / LƯỢNG; SỐ / MÀU / MỰC; KẾT CẤU GIẤY (`paper_structure_1..N` nối «-», N = số lớp; **mỗi dòng tối đa 3 lớp**, dòng chưa hết kết cấu kết thúc bằng «-» rồi xuống dòng: 5 lớp = 3+2, 7 lớp = 3+3+1; `paperStructureLines`); SỐ LƯỢNG / (dự kiến); ĐỊA ĐIỂM GIAO HÀNG; QUY CÁCH / BAO GÓI; QUY CÁCH / VẬN CHUYỂN; CUỐN / MÀNG / CO; DIỆN TÍCH / PHỦ MỰC / IN/THÙNG. **Đơn vị nằm trong ô, không ghi trên header**: giá trị một dòng, đơn vị dòng dưới trong ngoặc: «(mm)» (lọt lòng, phủ bì), «(kgf/cm²)» (độ bục, độ nén), «(gam)» (trọng lượng), «(/đơn hàng)» (số lượng), «(thùng/bó)» (bao gói); giá trị trống thì ô trống (ghép ở `printForm.js` `withUnit`). Quy cách vận chuyển: dòng trên «<số> (bó/pallet)» (chỉ khi chọn Chất pallet và có số), dòng dưới «Chất pallet, có cột đai» / «Chất pallet, không cột đai» (`pallet_stack_strapped` = true theo `pallet_column_strap`) hoặc «Chất xá» (false); chưa có bản ghi Sales → trống (`transportText`). Cuốn màng co: cuốn → «**Có**» đậm, không cuốn → «Không» thường, chưa có bản ghi Sales → trống (`shrink` là rich text `[{text, bold}]`). Diện tích phủ mực: «≤30%» / «≤50%» / «≤70%» / «≤100%» theo `ink_coverage_band`, trống nếu chưa chọn. Không còn dấu «X» và dòng «*Điền hoặc đánh dấu X…». Cột của mẫu giấy **không có trong form Sales nên bỏ**: FGCODE, SAPCODE, Độ bục/nén «KO DRIVER», Ghi chú (ghi chú gom ở cuối form). **Bố cục** (`render.js` + `tableFit.js`, bảng `autoFit`, layout `zebraGrid`): chữ thân 6pt, header 5,75pt (màu nền header giữ #f3e6dc), lề trang trái/phải 14pt; hàng dữ liệu chẵn tô nền nhạt; bề rộng cột tính theo nội dung như Excel autofit rồi căng đủ vùng in (không bao giờ tràn, chữ không bị cắt giữa từ); ô canh giữa dọc theo hàng. Dòng «Mã báo giá / Ngày in» cũ đã bỏ khỏi form này. Cuối form: «*Ghi chú:» in nghiêng đậm, bên dưới mỗi SKU có ghi chú một dòng «- SKU #<số>: <ghi chú>» (ghi chú dòng `sales_line_note`, đã trim; SKU trống hoặc chỉ khoảng trắng thì không in; không SKU nào có ghi chú thì chỉ còn tiêu đề). Rồi 3 cột ký: PHÒNG KẾ HOẠCH, PHỤ TRÁCH BỘ PHẬN, PHÒNG KINH DOANH (cột cuối có «Tây Ninh, ngày ……tháng…..năm……» ở trên). Khối «NGƯỜI BÀN GIAO / NGƯỜI TIẾP NHẬN» cũ đã bỏ. Dữ liệu `notes: [{sku, text}]` ghép ở `printForm.js` (`buildNotes`), nên phải deploy cả quotation và file-generator.

Form R&D (PASX): **mỗi SKU một trang** (SKU thứ hai trở đi bắt đầu trang mới). Mỗi trang có header (logo, tên công ty, «Mã tài liệu: BM03-QT02-LTM»; **đường phân cách dưới header là dãy 40 dấu `*` (canh giữa, màu nâu) thay cho đường kẻ**), tiêu đề, dòng «Tây Ninh, ngày dd tháng MM năm yyyy» (in nghiêng, canh phải, ngay dưới tiêu đề; ngày = **ngày R&D bấm hoàn thành** task chung qa_rnd_review, lần hoàn thành mới nhất, giờ Việt Nam, `quotation_tasks.completed_at`; R&D chưa hoàn thành thì để trống «ngày ……tháng…..năm……»; `placeDate` ghép ở `printForm.js` `placeDateText`), một dòng «Mã báo giá» (trái, đậm) và «Khách hàng: <tên>» (canh phải; không in «Ngày in»), rồi khối thông tin kỹ thuật của SKU theo mẫu BM03; bảng STT / Số SKU / Tên sản phẩm cũ đã bỏ. 4 cột chữ ký (SẢN XUẤT, PHÒNG R&D, PHÒNG QA, BGĐ; mỗi cột: tên, «(Ký, ghi rõ họ tên)», khoảng trống ký, đường kẻ, «Họ tên: …») in **ở cuối mỗi trang SKU**. Cỡ chữ: khối thông tin kỹ thuật và bảng in ấn **8pt**; tiêu đề 15, tên công ty 11, «Mã tài liệu» 10, «Tây Ninh, ngày…» và «Mã báo giá/Khách hàng» 9, khối ký 9 (nhãn «(Ký, ghi rõ họ tên)» 8). Dữ liệu ghép ở `printForm.js` (`buildRndLine`):

| Mục trên form | Nguồn |
|---|---|
| Sản phẩm | Tên SKU + (D×R×C phủ bì) + (sản lượng đơn hàng N thùng) |
| Quy cách (mm) | «D×R×C (phủ bì)» của Sales, không có thì «D×R×C (lọt lòng)»; không in «mm» ở giá trị |
| Số lớp/sóng | Theo dòng hàng của SKU: «<số lớp> lớp — sóng <sóng> — <cán lằn> — Tấm: <kích thước tấm>» (vd. «3 lớp — sóng A — Cán lằn 1 — Tấm: 800x600»; lớp/sóng từ SKU, cán lằn `creasing` và tấm `sheet_size` từ R&D); thiếu vế nào bỏ vế đó (`layerFluteText`) |
| Thiết kế | «<loại thùng> — <kiểu dáng thùng>» của Sales (`box_category`, `box_style`), thiếu vế nào bỏ vế đó |
| Tiêu chuẩn kĩ thuật | Bục, Nén, TL = Trọng lượng (QA); KCG = kết cấu giấy Sales nối bằng «-» |
| KCG QA+SX ĐỀ XUẤT | Mọi kết cấu giấy QA đề xuất (1–5): mỗi kết cấu một dòng «n/ …», đánh số lại từ 1, bỏ kết cấu rỗng, không giới hạn số dòng; loại giấy + định lượng mỗi lớp nối «-» |
| In ấn P1–P7 | Bảng đủ như form R&D, 6 cột: nhãn «Pn:», Mã mực, Thành phần công thức, Định mức (text như đã nhập), Trame, Anilox (R&D, 7 hàng P1–P7). **Nếu Sales «Số màu in» (`print_color_count`) = 0 thì không in bảng, thay bằng chữ «Không in»** (`noPrint` / `printTables` ở `buildRndLine`; chưa nhập số màu thì vẫn in bảng) |
| Gia công (trước là «Loại thùng») | Bế, Dán, Ghim, Tạo bóng (UV) cùng một dòng (R&D), chỉ in giá trị, không in nhãn «Bế:»/«Dán:»/«Ghim:» |
| Tạo bóng (UV) | Cán màng (R&D), chỉ in giá trị (không in nhãn) ở cuối dòng «Loại thùng» |
| Đóng gói/bảo quản | Cách bó cột (R&D); dòng pallet không còn nhãn «Đóng pallet (nếu có)», in «<Chất pallet, có cột đai | Chất pallet, không cột đai | Chất xá>, Số thùng/lớp (thùng/lớp), Số lớp (lớp), Số vòng màng phim (vòng màng phim)»: loại chất theo dữ liệu Sales của SKU (`pallet_stack_strapped`, `pallet_column_strap`, cùng luật form Sales), phần xếp pallet từ R&D (mục chưa nhập bỏ qua, 0 vẫn in; chưa có bản ghi Sales thì chỉ in phần xếp pallet; `palletText`) |
| Ảnh xếp pallet | Ba dòng «Gia công», «Đóng gói/ bảo quản», «Khác» là một bảng 3 cột (nhãn, chữ, ảnh): **cột phải** là ảnh xếp pallet, **bắt đầu từ dòng «Đóng gói/ bảo quản» và gộp ô qua 2 dòng (đến hết «Khác»)** (rowSpan 2; dòng «Gia công» gộp ngang qua cột ảnh (colSpan 2) để đủ chỗ in một dòng), ảnh canh giữa trong cột, chữ ở cột giữa (cột ảnh rộng ~20% bề rộng form, ảnh cao 48pt ≈ 5 dòng chữ (co theo tỉ lệ trong khung 105×48pt) không viền, **chỉ hình khối pallet, không có dòng chữ «12 thùng x 5 lớp = 60 thùng»**: ảnh trong file-generator là bản đã cắt bỏ chữ, khác bản gốc ở frontend) . Ảnh = `pallet_<thùng/lớp>_thung_<lớp>_lop.png` (28 ảnh, bản sao của `frontend/public/assets/pallet/`, nằm trong zip `file-generator/src/print-templates/assets/pallet/`); chỉ có ảnh khi thùng/lớp 10–16 và số lớp 4–7, ngược lại để trống (`palletImages`). Đổi/thêm ảnh ở frontend thì phải chép sang file-generator và deploy lại |
| Vận chuyển/giao hàng | Ghi chú pallet R&D (`pallet_notes`, `palletNotes`), in nguyên văn |
| Khác | Khác (In ấn), Sóng khác (R&D); **không** in Ghi chú kỹ thuật (`rnd_note`, đã chuyển sang dòng Khuôn bế) |
| Thùng mẫu | Chưa có field → để trống (bàn lại sau) |
| Bảng in | 3 dòng: «<mã bảng in>» / «Mã báo giá bảng in: <mã báo giá bảng in>» / «Phương án sản xuất: <phương án>» (R&D `layout_code`, `layout_quote_code`, `production_plan`; dòng thiếu thì bỏ), ngay dưới «Thùng mẫu» (`codeWithQuote`) |
| Khuôn bế | 3 dòng: «<mã khuôn bế>» / «Mã báo giá khuôn bế: <mã báo giá khuôn bế>» / «Ghi chú kỹ thuật: <ghi chú>» (R&D `die_code`, `die_quote_code`, `rnd_note`; dòng thiếu thì bỏ), ngay dưới «Bảng in» |
