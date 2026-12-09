# file-generator

Lambda Node >= 20 (CommonJS) sinh file dùng chung, lần đầu dùng để in form báo giá ra PDF. Không API Gateway, không DB.

Luồng: Lambda `quotation` invoke **đồng bộ** module này kèm `templateName` + `quotationCode` + `data`. Module đọc template JSON (và logo) từ S3, tính hash, kiểm tra `quotations/{quotationCode}/print/{hash}.pdf`. Nếu key **đã có** thì ghi log "file already exists" và không làm gì; nếu **chưa có** thì đổ dữ liệu, render PDF (pdfmake, font Noto Sans) và `PutObject` lên đúng key đó. Kết quả trả về cho quotation, quotation mới xin URL tải về (qua Lambda s3), nên khi người dùng nhận URL thì file đã có trên S3.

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
  "data": { "quotationCode": "...", "printedAt": "dd/MM/yyyy HH:mm", "lines": [{ "lineNumber": 1, "productName": "..." }] }
}
```

- `templateName`: chỉ `[A-Za-z0-9_-]`, 1..100 ký tự.
- `quotationCode`: `QUO-YYMMDD-XXX-NN[N]`; quyết định thư mục `quotations/{quotationCode}/print/` (chặn ký tự đường dẫn).
- `data` tối đa 1 MiB khi serialize.

## Kết quả trả về

Không bao giờ ném lỗi. Trả `{ "ok": true, "objectKey": "quotations/{code}/print/{hash}.pdf", "existed": true|false }` hoặc `{ "ok": false, "error": "<mã>" }` với mã: `INVALID_PAYLOAD`, `TEMPLATE_NOT_FOUND` (template hoặc logo thiếu), `TEMPLATE_INVALID`, `RENDER_FAILED`, `STORAGE_FAILED` (kiểm tra tồn tại hoặc ghi S3 lỗi), `INTERNAL`.

## Key và hash

`<hash>` = SHA-256 (hex) của JSON chuẩn hóa (khóa sắp xếp) gồm: `templateName`, ETag của template, ETag của từng asset (logo), và `data` **bỏ `printedAt`**.

- Bấm in lại cùng nội dung → cùng key → file có sẵn, không sinh lại. Giờ in trong file là giờ của lần sinh đầu.
- Sửa dữ liệu (tên sản phẩm, thêm dòng SKU) hoặc upload lại template/logo (ETag đổi) → key mới → sinh file mới. File cũ vẫn nằm trong `print/` cho tới khi xóa nháp (cleanup của s3) hoặc có lifecycle S3.
- Hai yêu cầu cùng lúc khi file chưa có: cả hai cùng sinh cùng nội dung và ghi đè lẫn nhau, vô hại.

Mọi lỗi được ghi bằng `console.error(JSON.stringify({ msg, requestId, templateName, reason }))`; không log `data`. Thành công: `{ msg: "file generated", requestId, templateName, objectKey, bytes, ms }`; file có sẵn: `{ msg: "file already exists, not generated again", ..., objectKey, ms }`.

## Biến môi trường

| Biến | Ý nghĩa |
|---|---|
| `TEMPLATES_BUCKET` | Bucket chứa template và cũng là nơi ghi file in (bắt buộc; bucket attachments) |
| `TEMPLATES_PREFIX` | Prefix template, mặc định `templates/` |

Template đọc từ `${TEMPLATES_PREFIX}${templateName}.json`.

## Cú pháp template

Template là pdfmake JSON docDefinition (dữ liệu thuần, không eval).

- `{{duong.dan}}` trong mọi chuỗi: đường dẫn chấm vào `data`, hỗ trợ chỉ số mảng (`lines.0.productName`). Thiếu giá trị thì thành chuỗi rỗng. Chuỗi chỉ gồm đúng một placeholder thì giữ nguyên kiểu giá trị (số, object). Không truy cập được `__proto__`, `constructor`, `prototype`.
- `$each`: node `{ "$each": "lines", "as": "line", "template": <node> }` nằm **trong một mảng** sẽ được trải thành các phần tử; mỗi phần tử render `template` với `line` (tên đặt bằng `as`, mặc định `item`), `index` (từ 0), `number` (từ 1). Dùng được cho `content` và `body` của bảng (template là một mảng = một hàng). `$each` trỏ tới giá trị không phải mảng thì coi là rỗng.
- `$assets`: `"$assets": { "logo": "assets/logo-laprint.png" }` (đường dẫn tương đối dưới prefix, chỉ `[A-Za-z0-9_./-]`, cấm `..`, chỉ png/jpg). Engine tải từ S3, đưa vào `images` của docDefinition; dùng `{ "image": "logo", "width": 110 }`. Khóa `$assets` bị bỏ trước khi render.
- Số trang: trong `header`/`footer` dùng `{{page}}` và `{{pages}}` (ví dụ `"Trang {{page}} / {{pages}}"`).
- Font: `defaultStyle.font` mặc định `NotoSans` (Regular, Bold, Italic, BoldItalic, trong `fonts/`).
- Giới hạn: tối đa 20000 node sau khi trải, độ sâu 50.

Template mẫu: `templates/BM02-QT01-BH.json` (Sales, A4 ngang), `templates/FORM-QA.json` (A4 ngang), `templates/BM03-QT02-LTM.json` (A4 đứng), logo `templates/assets/logo-laprint.png`. Mỗi file độc lập. Thư mục `templates/` **không** vào zip Lambda: user tự upload lên `s3://<TEMPLATES_BUCKET>/templates/` (kèm `templates/assets/`).

## Font

Noto Sans (SIL OFL), bản TTF hinted tĩnh tải từ `github.com/notofonts/notofonts.github.io` (`fonts/NotoSans/hinted/ttf/`), đặt trong `fonts/`.

## IAM

Role Lambda cần: `s3:GetObject` trên `<bucket>/templates/*`; `s3:GetObject` (cho HeadObject) và `s3:PutObject` và `s3:PutObjectTagging` trên `<bucket>/quotations/*/print/*` (file ghi kèm tag `kind=print`, luật lifecycle của bucket xóa file có tag này sau 7 ngày); `s3:ListBucket` trên bucket (không có thì key không tồn tại trả 403 thay vì 404); cùng log CloudWatch. Role Lambda `quotation` cần `lambda:InvokeFunction` trên Lambda này (xem `terraform/api/file_generator.tf`).

## Cấu hình

- Gọi đồng bộ: timeout của Lambda này (20 giây) phải ngắn hơn timeout của Lambda `quotation` (30 giây). Không cấu hình retry.
- Memory 512 MB.

## Phát triển

```
npm install
npm test
deploy-file-generator.bat package   # tạo dist\file-generator.zip (src, node_modules production, fonts, package.json)
```

Test dùng S3 client giả (GetObject có ETag, HeadObject, PutObject; tiêm qua `createHandler`), render PDF thật với 3 template mẫu.
