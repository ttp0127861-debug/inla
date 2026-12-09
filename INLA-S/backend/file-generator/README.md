# file-generator

Lambda Node >= 20 (CommonJS) sinh file dùng chung, lần đầu dùng để in form báo giá ra PDF. Không API Gateway, không DB.

Luồng: Lambda `quotation` invoke **đồng bộ** module này kèm `templateName` + `quotationCode` + `data`. Module **không chạm S3**: mọi thao tác S3 (kiểm tra file, ghi file) đi qua Lambda `s3` (Lambda Invoke đồng bộ, xem mục "Lưu trữ"). Template JSON và logo là **asset đóng gói trong zip** (`src/print-templates/`), không đọc từ S3. Module đọc template, tính hash, kiểm tra `quotations/{quotationCode}/print/{hash}.pdf`. Nếu key **đã có** thì ghi log "file already exists" và không làm gì; nếu **chưa có** thì đổ dữ liệu, render PDF (pdfmake, font Noto Sans) và nhờ Lambda `s3` ghi lên đúng key đó. Kết quả trả về cho quotation, quotation mới xin URL tải về (qua Lambda s3), nên khi người dùng nhận URL thì file đã có trên S3.

Entry: `src/index.js` (`index.handler`).

## Ngoại lệ về hợp đồng

Module **không có `openapi.yaml`** vì không có API Gateway. Hợp đồng duy nhất là JSON Schema [`payload.schema.json`](payload.schema.json) (user đã chấp nhận ngoại lệ này). Test `test/validate.test.js` kiểm schema khớp validator `src/validate.js`.

## Payload

Xem `payload.schema.json`. Tóm tắt:

```json
{
  "requestId": "id tương quan (ghi vào mọi log)",
  "templateName": "BM02-QT01-BH",
  "quotationCode": "QUO-261209-247-032",
  "data": { "quotationCode": "...", "customerName": "...", "printedAt": "dd/MM/yyyy HH:mm", "lines": [{ "lineNumber": 1, "productName": "..." }] } (form R&D: mỗi dòng còn có các chuỗi đã ghép sẵn, xem document/ui/QUO/_shared/print-form.md)
}
```

- `templateName`: chỉ `[A-Za-z0-9_-]`, 1..100 ký tự.
- `quotationCode`: `QUO-YYMMDD-XXX-NN[N]`; quyết định thư mục `quotations/{quotationCode}/print/` (chặn ký tự đường dẫn).
- `data` tối đa 1 MiB khi serialize.

## Kết quả trả về

Không bao giờ ném lỗi. Trả `{ "ok": true, "objectKey": "quotations/{code}/print/{hash}.pdf", "existed": true|false }` hoặc `{ "ok": false, "error": "<mã>" }` với mã: `INVALID_PAYLOAD`, `TEMPLATE_NOT_FOUND` (template hoặc logo thiếu trong zip), `TEMPLATE_INVALID`, `RENDER_FAILED`, `STORAGE_FAILED` (đọc template, kiểm tra tồn tại hoặc ghi file qua Lambda `s3` lỗi), `INTERNAL`.

## Key và hash

`<hash>` = SHA-256 (hex) của JSON chuẩn hóa (khóa sắp xếp) gồm: `templateName`, SHA-256 của file template, SHA-256 của từng asset (logo), và `data` **bỏ `printedAt`**.

- Bấm in lại cùng nội dung → cùng key → file có sẵn, không sinh lại. Giờ in trong file là giờ của lần sinh đầu.
- Sửa dữ liệu (tên sản phẩm, thêm dòng SKU) hoặc deploy bản mới có template/logo khác (SHA-256 đổi) → key mới → sinh file mới. File cũ vẫn nằm trong `print/` cho tới khi hết 7 ngày (lifecycle S3 xóa file có tag `kind=app-generated`, do Lambda `s3` gắn khi ghi) hoặc xóa nháp (cleanup của s3).
- Hai yêu cầu cùng lúc khi file chưa có: cả hai cùng sinh cùng nội dung và ghi đè lẫn nhau, vô hại.

Mọi lỗi được ghi bằng `console.error(JSON.stringify({ msg, requestId, templateName, reason }))`; không log `data`. Thành công: `{ msg: "file generated", requestId, templateName, objectKey, bytes, ms }`; file có sẵn: `{ msg: "file already exists, not generated again", ..., objectKey, ms }`.

## Biến môi trường

| Biến | Ý nghĩa |
|---|---|
| `S3_LAMBDA_NAME` | Tên Lambda `s3` nhận các event lưu trữ (bắt buộc; terraform đặt `${name_prefix}-s3`) |

Template đọc từ `src/print-templates/${templateName}.json` trong zip. Bucket do Lambda `s3` cấu hình, module này không biết tên bucket.

## Lưu trữ (qua Lambda s3)

`src/storage.js` gửi event `{ "source": "inla.file-generator", "action": ... }` (Lambda Invoke `RequestResponse`) tới Lambda `s3`; mọi lỗi (`FunctionError`, `ok:false`, payload hỏng) thành `STORAGE_FAILED`, không bao giờ bị coi là "chưa có file":

| Action | Việc |
|---|---|
| `generatedObjectExists` | File in `quotations/{code}/print/{hash}.pdf` đã có chưa |
| `putGeneratedObject` | Ghi PDF (base64, tối đa 4 MB, phải bắt đầu `%PDF-`) kèm tag `kind=app-generated` |

Chi tiết và giới hạn: `backend/s3/README.md`. Payload Lambda Invoke tối đa 6 MB, nên PDF vượt khoảng 4 MB sẽ bị Lambda `s3` từ chối.

## Cú pháp template

Template là pdfmake JSON docDefinition (dữ liệu thuần, không eval).

- `{{duong.dan}}` trong mọi chuỗi: đường dẫn chấm vào `data`, hỗ trợ chỉ số mảng (`lines.0.productName`). Thiếu giá trị thì thành chuỗi rỗng. Chuỗi chỉ gồm đúng một placeholder thì giữ nguyên kiểu giá trị (số, object). Không truy cập được `__proto__`, `constructor`, `prototype`.
- `$each`: node `{ "$each": "lines", "as": "line", "template": <node> }` nằm **trong một mảng** sẽ được trải thành các phần tử; mỗi phần tử render `template` với `line` (tên đặt bằng `as`, mặc định `item`), `index` (từ 0), `number` (từ 1). Dùng được cho `content` và `body` của bảng (template là một mảng = một hàng). `$each` trỏ tới giá trị không phải mảng thì coi là rỗng.
- `$assets`: `"$assets": { "logo": "assets/logo-laprint.png" }` (đường dẫn tương đối dưới prefix, chỉ `[A-Za-z0-9_./-]`, cấm `..`, chỉ png/jpg). Engine tải từ S3, đưa vào `images` của docDefinition; dùng `{ "image": "logo", "width": 110 }`. Khóa `$assets` bị bỏ trước khi render.
- Số trang: trong `header`/`footer` dùng `{{page}}` và `{{pages}}` (ví dụ `"Trang {{page}} / {{pages}}"`).
- Font: `defaultStyle.font` mặc định `NotoSans` (Regular, Bold, Italic, BoldItalic, trong `fonts/`).
- Giới hạn: tối đa 20000 node sau khi trải, độ sâu 50.

Template mẫu trong `src/print-templates/`: `BM02-QT01-BH.json` (Sales, A4 ngang), `FORM-QA.json` (A4 ngang), `BM03-QT02-LTM.json` (A4 đứng), logo `assets/logo-laprint.png`. Mỗi file độc lập. Cả thư mục `src/print-templates/` (kèm `assets/`) nằm trong `src/` nên vào zip Lambda; sửa template hay logo = commit rồi deploy lại Lambda này, không còn upload lên S3.

## Font

Noto Sans (SIL OFL), bản TTF hinted tĩnh tải từ `github.com/notofonts/notofonts.github.io` (`fonts/NotoSans/hinted/ttf/`), đặt trong `fonts/`.

Noto Sans Math (SIL OFL, `fonts/NotoSansMath/hinted/ttf/NotoSansMath-Regular.ttf` cùng nguồn): Noto Sans không có ký hiệu toán (≥ ≤ ≈ ≠ và mũi tên), nên `render.js` tách các ký tự U+2190–U+22FF trong mọi `text` thành đoạn dùng font `NotoSansMath` (chỉ có kiểu Regular, dùng chung cho đậm/nghiêng).

## IAM

Role Lambda **không có quyền S3** (quy tắc: chỉ Lambda `s3` được chạm S3). Role chỉ có: log CloudWatch và `lambda:InvokeFunction` trên Lambda `s3`. Role Lambda `quotation` cần `lambda:InvokeFunction` trên Lambda này. Quyền S3 (ghi và gắn tag `quotations/*`, `ListBucket`) nằm ở role của Lambda `s3` (xem `terraform/api/file_generator.tf`, `terraform/api/s3.tf`).

## Cấu hình

- Gọi đồng bộ: timeout của Lambda này (20 giây) phải ngắn hơn timeout của Lambda `quotation` (30 giây). Không cấu hình retry.
- Memory 512 MB.

## Phát triển

```
npm install
npm test
deploy-file-generator.bat package   # tạo dist\file-generator.zip (src, node_modules production, fonts, package.json)
```

Test dùng storage giả (`exists`, `putPdf`) và nguồn template giả (tiêm qua `createHandler({ getStorage, templateSource })`) và `LambdaClient` giả cho `src/storage.js`, render PDF thật với 3 template mẫu.
