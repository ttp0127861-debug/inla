# INLA-S SIT (Playwright)

Kiểm thử tích hợp hệ thống (SIT) cho tính năng **Lưu nháp**. Test chạy trên môi trường **dev đã deploy**: CloudFront, API Gateway, Cognito, Neon và S3 thật. Package này tách riêng, không thuộc test của `frontend/`, và chỉ chạy tay.

Test chỉ kiểm qua **UI và network** (request tới API Gateway và S3). Không truy vấn DB, không dùng credential AWS. Phần kiểm DB của T19 (mục D) thay bằng API đọc: `GET /quotations/{code}` (dòng, cột khách hàng) và `GET …/line-items/{n}/sales` (sales còn hay không, file chưa xóa mềm); trạng thái object S3 kiểm bằng presign get của app.

## Trước khi chạy

1. Dev đã deploy bản cần test: migrate, `backend/deploy-api.bat`, `frontend/deploy-frontend.bat`.
2. Tài khoản: `env/dev/.accounts` (đã commit) chỉ ghi `role=email`, mỗi nhóm Cognito một tài khoản `test.*@inla.vn`: `sales`, `admin`, `director`, `executor`, `qa`, `rnd`, `accounting`. **Mật khẩu dùng chung** lấy từ biến `SIT_USER_PWD`, không ghi vào file (file có mật khẩu bị từ chối).
   - `sales` (`test.sales@inla.vn`) là chủ các nháp SIT tạo ra. Cần ít nhất một khách hàng đang hoạt động, có người liên hệ chính và quan hệ Sales với tài khoản này, **và** ít nhất một khách có từ 2 người liên hệ đang hoạt động (A6). Trên dev hiện có 2 khách đạt điều kiện này.
   - Các role còn lại kiểm không tạo, sửa, xóa, xem được nháp (nhóm F, G).
   - Chưa có Sales thứ hai nên **chưa kiểm được «Sales khác không thấy nháp» (404 theo chủ sở hữu)**. Tạo thêm `test.sales2@inla.vn` (nhóm SALES) nếu cần phủ case này.
3. **Quota:** mỗi nháp tốn một số NN trong giới hạn 99 mã/Sales/ngày. Xóa nháp không trả lại số. Một lần chạy đủ tạo khoảng 30 nháp. B9 và C3 tạo file 50 MB (B9 upload thật lên S3).

## Chạy trên máy

```bash
cd INLA-S/sit
npm ci
npx playwright install chromium
export SIT_USER_PWD='<mật khẩu dùng chung>'   # PowerShell: $env:SIT_USER_PWD = '...'
npx playwright test                 # tất cả
npx playwright test --grep "A2|F1"  # một số case
npx playwright test --grep @role    # ma trận quyền theo role
npx playwright test --grep-invert @gap  # bỏ case đang chờ sửa lệch rule/đặc tả
npx playwright show-report          # xem báo cáo HTML
```

Biến môi trường (đều tùy chọn):

| Biến | Mặc định | Ý nghĩa |
|---|---|---|
| `SIT_BASE_URL` | `https://d2i3ye055vm13o.cloudfront.net` | URL frontend |
| `SIT_API_URL` | URL API Gateway dev (như `frontend/src/api/http.ts`) | Dùng cho các lệnh gọi API trực tiếp (kiểm 403/404, presign get) |
| `SIT_ATTACHMENTS_BUCKET` | `inla-s-dev-quotation-attachments` | Bucket đính kèm |
| `SIT_CUSTOMER_QUERY` | trống = khách đầu tiên | Từ khóa tìm khách hàng cho nháp test |
| `SIT_ACCOUNTS_FILE` | `env/dev/.accounts` | File tài khoản |

## Chạy trên GitHub Actions

Workflow **SIT Lưu nháp** (`.github/workflows/sit.yml`), chỉ chạy tay (Run workflow).

- Secret `SIT_USER_PWD`: mật khẩu dùng chung của các tài khoản `test.*`.
- Input: `base_url`, `grep` (regex tên test), `grep_invert` (vd. `@gap`), `customer_query`.
- Biến Actions dùng lại nếu có: `SIT_API_URL`, `QUOTATION_ATTACHMENTS_BUCKET`.
- Kết quả: artifact `sit-report` (báo cáo HTML, trace, video của test lỗi), giữ 7 ngày. Trace có header Authorization (access token sống khoảng 1 giờ).

## Danh sách case và đối chiếu T19 (#41)

Mỗi test tự xóa nháp nó tạo bằng `DELETE /quotations/{code}` (nhóm F kiểm thao tác xóa trên UI); Lambda s3 dọn cả file của nháp. Mỗi case tối đa 1 phút, kể cả bước dọn.

| T19 | Case |
|---|---|
| 1. Chọn file không gửi request | A1 |
| 2. Lưu nháp: 1 POST 2 dòng, presign + S3 PUT sau POST, về dashboard ngay, toast, mã mới không cần F5 | A2 |
| 3. Không trùng | A2, A3 (bấm 2 lần: 1 POST, 1 dòng trên dashboard) |
| 4. Thiếu khách / liên hệ, sai định dạng | A5, A6, A7 (ô SL chỉ nhận số), A8 (banner, ô tô đỏ, không chuyển trang) |
| 5. Mở dòng: 1 GET sales, 0 GET attachments | B1 |
| 6. Dòng không mở: `includesSalesDetail:false`, sales còn | B3 |
| 7. Thay ảnh: song song, DELETE sau PUT 200, ảnh cũ xóa mềm | B4 |
| 8. Xóa rồi chọn lại cùng tên: không DELETE | B5, B5b |
| 9. Xóa dòng đã mở + thêm dòng: lineNumber 4, line/attachment/object dòng 2 không còn | B6 |
| 10. Xóa dòng chưa mở: line/attachment không còn, object còn (GAP) | B7 |
| 11. «Đang lưu bản nháp…», sau đó form có dữ liệu mới | B8 |
| 12. Đóng tab khi upload video 50 MB: hỏi rời trang | B9 (+ B9b: không job thì không hỏi) |
| 13. Có file chờ: khóa «Lưu & xử lý» + tooltip | A9, B10 |
| 14. Tải file ở màn xem và màn sửa | C1 |
| 15. Offline: toast «Thử lại», bật mạng thì lưu được | C5 (tạo), C9 (sửa, Thử lại), C9b (sửa, «Mở nháp») |
| 16. 403 không sang `/shared/forbidden` | C6 (xử lý UI, 403 giả lập) + C6b (403/404 thật từ API) |
| D. Dữ liệu đã lưu | A2, B3, B4, B5, B6, B7, C7, C8 (qua API đọc) |
| 17. Regression BM02 3 màn | E1 tạo, E2 sửa, E3 xem (điều hướng), E4 header dính + cuộn ngang, E5 file: xem có giờ, sửa không |

Ngoài T19:

| Nhóm | Case |
|---|---|
| Lưu nháp | A4 không file: không presign · A10 bỏ file đã stage, Hủy không lưu · B2 chưa đổi: khóa Lưu nháp |
| File | C2 file thứ 6 bị chặn · C3 50 MB nhận, 50 MB + 1 byte chặn · C4 `.gif` bị chặn · C7 đủ 5 file, tên tiếng Việt được chuẩn hóa trong key · C8 upload lỗi một phần: toast, Thử lại chỉ upload file lỗi |
| Xóa nháp | F1 chủ xóa: 204, mất khỏi dashboard, file S3 được dọn · F2 DIRECTOR/EXECUTOR/QA/R&D/ACCOUNTING: không thấy, DELETE 403 · F3 ADMIN: DELETE 403 · F4 Hủy hộp xác nhận |

## Case bất thường

### G. Quyền theo role (`@role`), trên một nháp của Sales

| Case | Role | Kỳ vọng |
|---|---|---|
| G-{role} UI | admin, director, executor, qa, rnd, accounting | `/quotations/new` và `/quotations/{code}/edit` → `/shared/forbidden`; danh sách không có nháp, không có nút Xóa nháp; màn xem báo không tìm thấy, không lộ tên SP/file |
| G-{role} API | như trên | POST tạo, PUT, DELETE, submit, clone, resubmit/prepare → 403; GET nháp, GET sales dòng → 404; cancel: ADMIN 404, role khác 403; attachments confirm/delete: ADMIN 403, role khác 404 |
| G-own | qa, rnd, director, executor | API nghiệp vụ của chính role (QA/R&D line, payload, task start, quyết định GĐ, tổng hợp của EXECUTOR) trên nháp → 4xx, không 5xx |
| G-s3 `@gap` | cả 6 | presign get/put/delete file của nháp → 404 theo `backend/s3/.cursor/rules/s3.mdc` (parent scope check). Code s3 hiện chỉ cần đăng nhập nên case này **đang fail**. Test chỉ xin URL, không gọi URL |
| G-intact | sales | Sau tất cả, nháp không đổi: tên SP, file, object S3 |

### H. API bất thường (Sales gọi thẳng API, bỏ qua UI)

| Case | Nội dung |
|---|---|
| H1 | Không token: tạo, sửa, xóa, đọc, presign → 401 |
| H2 | Token giả → 401 |
| H3 | 34 body sai → 400, không tạo nháp: body không phải object; thiếu/sai uuid `customerId`, `contactId`; `lineItems` thiếu, không phải mảng, quá 200 dòng; `lineNumber` 0, âm, chữ, trùng; `includesSalesDetail` sai kiểu; text quá dài; file: quá 5, trùng tên, size 0/thập phân/quá 50 MB, `.gif`, `.exe`, mime lệch đuôi, thiếu mime, tên có `/`, `..`, rỗng, dấu cách, `--`, bắt đầu `.`, quá 120 ký tự |
| H4 | Khách không tồn tại, liên hệ không tồn tại, liên hệ của khách khác, khách không thuộc Sales → 400, không tạo nháp |
| H5 | Mã sai định dạng → 400; mã không tồn tại → 404 (GET, PUT, DELETE, GET sales) |
| H6 | PUT body sai trên nháp thật → 400, nháp không đổi; xóa rồi xóa lại / sửa / đọc → 404 |
| H7 | Báo giá đã gửi: PUT, DELETE → 409. Sales test chưa có báo giá đã gửi thì `nonDraftOf` tạo một báo giá qua API rồi gửi; báo giá này giữ lại cho các lần chạy sau |
| H8 | Presign sai (action, bucket, key ngoài prefix, traversal, `/` đầu, `\`, thiếu/0/âm contentLength, thiếu contentType) → 400 |
| H9 | S3 từ chối upload khác dung lượng đã ký và URL dùng cho key khác |

### I. UI bất thường (Sales)

| Case | Nội dung |
|---|---|
| I1 | Chưa đăng nhập: màn tạo/sửa/dashboard → trang đăng nhập, không gọi API |
| I2 | API 401 khi lưu → app đăng xuất về trang đăng nhập, không tạo nháp (dùng phiên đăng nhập riêng vì `signOut()` có thể thu hồi token) |
| I3 | Server 500 khi tạo: toast «Thử lại», không «Mở nháp», không tạo nháp; Thử lại tạo đúng 1 nháp |
| I4 | Presign 500 và S3 PUT 403 (URL hết hạn): nháp vẫn lưu, toast «2 tệp chưa tải lên», Thử lại upload đủ, không POST lại |
| I5 | Thay ảnh mà xóa object cũ lỗi: vẫn báo thành công, ảnh cũ bị xóa mềm |
| I6 | Sửa nháp đã bị xóa ở nơi khác: PUT 404, toast lỗi; Thử lại vẫn 404, không tạo nháp thay thế |
| I7 | Màn sửa với mã không tồn tại → không tìm thấy |
| I8 | Màn sửa của báo giá đã gửi → không Lưu nháp được (báo giá lấy như H7) |
| I9 | Bấm đúp Lưu nháp ở màn sửa → 1 PUT |
| I10 | POST đã lưu ở server nhưng mất phản hồi, bấm Thử lại → chỉ 1 nháp (T19 3). Thử lại gửi lại cùng `clientRequestId`, backend trả nháp đã tạo; test vẫn dọn mọi bản nếu sinh trùng |

`@gap`: case kỳ vọng theo rule/đặc tả nhưng code hiện chưa đáp ứng. Chạy `--grep-invert @gap` để xem phần còn lại.
