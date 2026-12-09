# file-generator

Lambda Node >= 20 (CommonJS) sinh file dùng chung, lần đầu dùng để in form báo giá ra PDF. Không API Gateway, không DB.

Luồng: Lambda `quotation` presign một URL PUT trên S3, rồi invoke bất đồng bộ module này kèm `templateName` + `data`. Module đọc template JSON từ S3, đổ dữ liệu, render PDF (pdfmake, font Noto Sans), `PUT` file lên URL. Lỗi chỉ được log (không throw, không retry); bên gọi tự phát hiện việc thiếu file.

Entry: `src/index.js` (`index.handler`).

## Ngoại lệ về hợp đồng

Module **không có `openapi.yaml`** vì không có API Gateway. Hợp đồng duy nhất là JSON Schema [`payload.schema.json`](payload.schema.json) (user đã chấp nhận ngoại lệ này). Test `test/validate.test.js` kiểm schema khớp validator `src/validate.js`.

## Payload

Xem `payload.schema.json`. Tóm tắt:

```json
{
  "requestId": "id tương quan (ghi vào mọi log)",
  "templateName": "BM02-QT01-BH",
  "data": { "quotationCode": "...", "printedAt": "dd/MM/yyyy HH:mm", "lines": [{ "lineNumber": 1, "productName": "..." }] },
  "putUrl": "https://... (presigned PUT, chưa hết hạn)",
  "contentType": "application/pdf"
}
```

- `templateName`: chỉ `[A-Za-z0-9_-]`, 1..100 ký tự.
- `putUrl`: bắt buộc https; hết hạn được xác định từ `X-Amz-Date` + `X-Amz-Expires` (hết hạn hoặc thiếu hai tham số này thì không PUT).
- `contentType` phải đúng bằng Content-Type mà URL đã ký (hiện chỉ `application/pdf`).
- `data` tối đa 1 MiB khi serialize.

Mọi lỗi (payload sai, template thiếu/hỏng, render lỗi, PUT khác 2xx) được ghi bằng `console.error(JSON.stringify({ msg, requestId, templateName, reason }))`. Không log `data`, không log chữ ký của `putUrl`. Thành công: `{ msg: "file generated", requestId, templateName, bytes, ms }`.

## Biến môi trường

| Biến | Ý nghĩa |
|---|---|
| `TEMPLATES_BUCKET` | Bucket chứa template (bắt buộc) |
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

Role Lambda cần `s3:GetObject` trên `arn:aws:s3:::<TEMPLATES_BUCKET>/templates/*` (cùng log CloudWatch). Không cần quyền ghi S3 (file được PUT bằng presigned URL của bên gọi). Role Lambda `quotation` cần `lambda:InvokeFunction` trên Lambda này. (Terraform chưa được nối trong module này.)

## Cấu hình async khuyến nghị

- `MaximumRetryAttempts = 0` (không retry; presigned URL ngắn hạn).
- `MaximumEventAgeInSeconds` 60 đến 120.
- Reserved concurrency nhỏ (ví dụ 2 đến 5) để giới hạn chi phí và bộ nhớ.
- Memory 512 đến 1024 MB, timeout 30 đến 60 giây.

## Phát triển

```
npm install
npm test
deploy-file-generator.bat package   # tạo dist\file-generator.zip (src, node_modules production, fonts, package.json)
```

Test dùng S3 client và `fetch` giả (tiêm qua `createHandler`), render PDF thật với 3 template mẫu.
