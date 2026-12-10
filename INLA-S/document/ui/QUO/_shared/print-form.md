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

Form Sales (BM02) dưới tiêu đề: «Số: <mã báo giá>, khách hàng: <tên khách hàng>» canh giữa trên **một dòng** (tên khách hàng lấy từ `customerName`, in đậm); «Gửi: **Phòng Kế hoạch**»; «Đề nghị phòng Kế hoạch làm báo giá cho mặt hàng sau:»; rồi **hai bảng SKU** theo mẫu form giấy BM02 (cùng một dữ liệu, tách đôi vì 24 cột không đủ bề rộng một bảng; ngăn cách bởi dòng «*Điền hoặc đánh dấu X vào ô bên dưới các thông tin của sản phẩm dưới đây:»; bảng 1 từ STT đến Địa điểm giao hàng, bảng 2 lặp STT + Tên sản phẩm rồi Quy cách bao gói / Quy cách vận chuyển / Diện tích phủ mực) (1 hàng / SKU, dữ liệu **hoàn toàn từ form Sales**, `printForm.js` `buildSalesLine`): STT (= số SKU), Tên sản phẩm, Quy cách lọt lòng, Quy cách phủ bì (DÀI×RỘNG×CAO), Lớp, Sóng, Độ bục (`burst_with_driver_note`), Độ nén, Trọng lượng, Số màu mực, Kết cấu giấy (`paper_structure_1..N` nối «-», N = số lớp), Số lượng (dự kiến, kèm đơn vị), Địa điểm giao hàng; Quy cách bao gói (header một ô, không sub-header; ô in số rồi xuống dòng «(Số lượng / thùng/bó)» 2 dòng trong ngoặc, trống nếu chưa nhập); Quy cách vận chuyển (**một cột 2 dòng**, không sub-header: dòng trên «<số> (bó/pallet)» chỉ khi chọn Chất pallet và có số; dòng dưới «Chất pallet, có cột đai» / «Chất pallet, không cột đai» khi `pallet_stack_strapped` = true theo `pallet_column_strap`, hoặc «Chất xá» khi false; chưa có bản ghi Sales → trống; `transportText` ở `printForm.js`); Cuốn màng co (cột riêng); Diện tích phủ mực in/thùng (**một cột**, header rớt dòng từng chữ; ô in chữ mức đã chọn «≤30%» / «≤50%» / «≤70%» / «≤100%» theo `ink_coverage_band`, trống nếu chưa chọn). Bảng 2 có 6 cột (STT, Tên sản phẩm, Quy cách bao gói, Quy cách vận chuyển, Cuốn màng co, Diện tích phủ mực) và **một hàng header** (không còn sub-header, không còn dấu «X»). **Cuốn màng co**: cuốn → «**Có**» in đậm, không cuốn → «Không» chữ thường, SKU chưa có bản ghi Sales → trống (`shrink` trong `buildSalesLine` là mảng rich text `[{text, bold}]`). Cột của mẫu giấy **không có trong form Sales nên bỏ**: FGCODE, SAPCODE, Độ bục/nén «KO DRIVER», Ghi chú (ghi chú gom ở cuối form). «Chất xá» thêm vào vì Sales có chọn Chất xá / Chất pallet. Số bó/pallet chỉ in khi chọn Chất pallet; bảng dùng layout `compactGrid` (render.js). **Đơn vị nằm trong ô, không ghi trên header**: ô có giá trị thì in giá trị rồi xuống dòng «(mm)» (lọt lòng, phủ bì), «(kgf/cm²)» (độ bục, độ nén), «(gam)» (trọng lượng); giá trị trống thì ô trống (ghép ở `printForm.js` `withUnit`). Header Độ bục, Độ nén, Trọng lượng, Số màu mực rớt dòng từng chữ, canh giữa; chữ header 6,5pt; lề trang trái/phải 24pt; `render.js` tự co đều cột bảng `compactGrid` nếu tổng bề rộng (cộng lề ô và nét kẻ) vượt vùng in. Dòng «Mã báo giá / Ngày in» cũ đã bỏ khỏi form này. Cuối form: «*Ghi chú:» in nghiêng đậm, bên dưới mỗi SKU có ghi chú một dòng «- SKU #<số>: <ghi chú>» (ghi chú dòng `sales_line_note`, đã trim; SKU trống hoặc chỉ khoảng trắng thì không in; không SKU nào có ghi chú thì chỉ còn tiêu đề). Rồi 3 cột ký: PHÒNG KẾ HOẠCH, PHỤ TRÁCH BỘ PHẬN, PHÒNG KINH DOANH (cột cuối có «Tây Ninh, ngày ……tháng…..năm……» ở trên). Khối «NGƯỜI BÀN GIAO / NGƯỜI TIẾP NHẬN» cũ đã bỏ. Dữ liệu `notes: [{sku, text}]` ghép ở `printForm.js` (`buildNotes`), nên phải deploy cả quotation và file-generator.

Form R&D (PASX): **mỗi SKU một trang** (SKU thứ hai trở đi bắt đầu trang mới). Mỗi trang có header (logo, tên công ty, «Mã tài liệu: BM03-QT02-LTM»), tiêu đề, «Mã báo giá», «Khách hàng», rồi khối thông tin kỹ thuật của SKU theo mẫu BM03; bảng STT / Số SKU / Tên sản phẩm cũ đã bỏ. 4 cột chữ ký (SẢN XUẤT, PHÒNG R&D, PHÒNG QA, BGĐ; mỗi cột: tên, «(Ký, ghi rõ họ tên)», khoảng trống ký, đường kẻ, «Họ tên: …») in **ở cuối mỗi trang SKU**. Dữ liệu ghép ở `printForm.js` (`buildRndLine`):

| Mục trên form | Nguồn |
|---|---|
| Sản phẩm | Tên SKU + (D×R×C phủ bì) + (sản lượng đơn hàng N thùng) |
| Quy cách (mm) | D×R×C phủ bì Sales (không có thì bên trong) |
| Số lớp/sóng | Loại sóng R&D, không có thì sóng Sales |
| Thiết kế | Loại thùng Sales (`boxCategory`) |
| Tiêu chuẩn kĩ thuật | Bục, Nén, TL = Trọng lượng (QA); KCG = kết cấu giấy Sales nối bằng «-» |
| KCG QA+SX ĐỀ XUẤT | Mọi kết cấu giấy QA đề xuất (1–5): mỗi kết cấu một dòng «n/ …», đánh số lại từ 1, bỏ kết cấu rỗng, không giới hạn số dòng; loại giấy + định lượng mỗi lớp nối «-» |
| In ấn P1–P7 | Hệ màu = Mã mực, Trame, Anilox (R&D) |
| Loại thùng | Bế, Dán, Ghim (R&D) |
| Tạo bóng (UV) | Cán màng (R&D) |
| Đóng gói/bảo quản | Cách bó cột, Đóng pallet (R&D) |
| Khác | Khác (In ấn), Sóng khác, Ghi chú kỹ thuật (R&D) |
| Thùng mẫu, Vận chuyển/giao hàng | Chưa có field → để trống (bàn lại sau) |
