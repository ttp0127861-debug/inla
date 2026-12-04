# INLA-S SIT (Playwright)

Kiểm thử tích hợp hệ thống (SIT) cho tính năng **Lưu nháp**. Test chạy trên môi trường **dev đã deploy**: CloudFront, API Gateway, Cognito, Neon và S3 thật. Package này tách riêng, không thuộc test của `frontend/`, và chỉ chạy tay.

Test chỉ kiểm qua **UI và network** (request tới API Gateway và S3). Không truy vấn DB, không dùng credential AWS. Phần kiểm DB của T19 (mục D) thay bằng API đọc: `GET /quotations/{code}` (dòng, cột khách hàng) và `GET …/line-items/{n}/sales` (sales còn hay không, file chưa xóa mềm); trạng thái object S3 kiểm bằng presign get của app.

## Trước khi chạy

1. Dev đã deploy bản cần test: migrate, `backend/deploy-api.bat`, `frontend/deploy-frontend.bat`.
2. Có 3 tài khoản test, khai trong `env/dev/.accounts` (đã gitignore, **không commit**). Chép từ `env/.accounts.example`:
   - `sales`: chủ các nháp SIT tạo ra. Cần ít nhất một khách hàng đang hoạt động, có người liên hệ chính và quan hệ Sales với tài khoản này, **và** ít nhất một khách có từ 2 người liên hệ đang hoạt động (case A6 thiếu người liên hệ; thiếu thì A6 fail kèm thông báo).
   - `sales2`: Sales khác, dùng để kiểm không thấy nháp của người khác và không xóa được (404).
   - `admin`: kiểm ADMIN không xóa, không sửa được nháp (403 thật từ API).
3. **Quota:** mỗi nháp tốn một số NN trong giới hạn 99 mã/Sales/ngày. Xóa nháp không trả lại số. Một lần chạy đủ tạo khoảng 20 nháp. B9 và C3 tạo file 50 MB (B9 upload thật lên S3).

## Chạy trên máy

```bash
cd INLA-S/sit
npm ci
npx playwright install chromium
npx playwright test                 # tất cả
npx playwright test --grep "A2|F1"  # một số case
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

- Secret `SIT_ACCOUNTS`: dán **toàn bộ nội dung** file `env/dev/.accounts`.
- Input: `base_url`, `grep` (regex tên test), `customer_query`.
- Biến Actions dùng lại nếu có: `SIT_API_URL`, `QUOTATION_ATTACHMENTS_BUCKET`.
- Kết quả: artifact `sit-report` (báo cáo HTML, trace, video của test lỗi), giữ 7 ngày. Trace có header Authorization (access token sống khoảng 1 giờ).

## Danh sách case và đối chiếu T19 (#41)

Mỗi test tự xóa nháp nó tạo qua UI dashboard (nhóm F kiểm chính thao tác xóa); Lambda s3 dọn cả file của nháp.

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
| 15. Offline: toast «Thử lại», bật mạng thì lưu được | C5 (tạo), C9 (sửa, kèm «Mở nháp») |
| 16. 403 không sang `/shared/forbidden` | C6 (xử lý UI, 403 giả lập) + C6b (403/404 thật từ API) |
| D. Dữ liệu đã lưu | A2, B3, B4, B5, B6, B7, C7, C8 (qua API đọc) |
| 17. Regression BM02 3 màn | E1 tạo, E2 sửa, E3 xem (điều hướng), E4 header dính + cuộn ngang, E5 file: xem có giờ, sửa không |

Ngoài T19:

| Nhóm | Case |
|---|---|
| Lưu nháp | A4 không file: không presign · A10 bỏ file đã stage, Hủy không lưu · B2 chưa đổi: khóa Lưu nháp |
| File | C2 file thứ 6 bị chặn · C3 50 MB nhận, 50 MB + 1 byte chặn · C4 `.gif` bị chặn · C7 đủ 5 file, tên tiếng Việt được chuẩn hóa trong key · C8 upload lỗi một phần: toast, Thử lại chỉ upload file lỗi |
| Xóa nháp | F1 chủ xóa: 204, mất khỏi dashboard, file S3 được dọn · F2 Sales khác: không thấy, DELETE 404 · F3 ADMIN: DELETE 403 · F4 Hủy hộp xác nhận |
