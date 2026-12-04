# INLA-S SIT (Playwright)

Kiểm thử tích hợp hệ thống (SIT) cho tính năng **Lưu nháp**. Test chạy trên môi trường **dev đã deploy**: CloudFront, API Gateway, Cognito, Neon và S3 thật. Package này tách riêng, không thuộc test của `frontend/`, và chỉ chạy tay.

Test chỉ kiểm qua **UI và network** (request tới API Gateway và S3). Không truy vấn DB, không dùng credential AWS.

## Trước khi chạy

1. Dev đã deploy bản cần test: migrate, `backend/deploy-api.bat`, `frontend/deploy-frontend.bat`.
2. Có 3 tài khoản test, khai trong `env/.accounts` (đã gitignore, **không commit**). Chép từ `env/.accounts.example`:
   - `sales`: chủ các nháp SIT tạo ra. Cần ít nhất một khách hàng đang hoạt động, có người liên hệ chính và quan hệ Sales với tài khoản này.
   - `sales2`: Sales khác, dùng để kiểm không thấy nháp của người khác và không xóa được (404).
   - `admin`: kiểm ADMIN không xóa được nháp (403).
3. **Quota:** mỗi nháp tốn một số NN trong giới hạn 99 mã/Sales/ngày. Xóa nháp không trả lại số. Một lần chạy đủ tạo khoảng 15 nháp.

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
| `SIT_ACCOUNTS_FILE` | `env/.accounts` | File tài khoản |

## Chạy trên GitHub Actions

Workflow **SIT Lưu nháp** (`.github/workflows/sit.yml`), chỉ chạy tay (Run workflow).

- Secret `SIT_ACCOUNTS`: dán **toàn bộ nội dung** file `env/.accounts`.
- Input: `base_url`, `grep` (regex tên test), `customer_query`.
- Biến Actions dùng lại nếu có: `SIT_API_URL`, `QUOTATION_ATTACHMENTS_BUCKET`.
- Kết quả: artifact `sit-report` (báo cáo HTML, trace, video của test lỗi), giữ 7 ngày. Trace có header Authorization (access token sống khoảng 1 giờ).

## Danh sách case

Dựa trên checklist T19 (issue #41). Mỗi test tự xóa nháp nó tạo qua UI dashboard (nhóm F kiểm chính thao tác xóa).

| Nhóm | Case |
|---|---|
| A. Tạo nháp | A1 chọn file không gửi request · A2 2 dòng 2 file: 1 POST, presign/S3 PUT sau POST, về dashboard ngay, toast, có mã · A3 không file: không presign · A4 bấm 2 lần chỉ 1 POST · A5 chưa chọn khách: không có nút lưu · A6 Số lượng chỉ nhận số · A7 có file chờ: khóa «Lưu & xử lý» + tooltip |
| B. Sửa nháp (nối tiếp, 1 nháp) | B1 0 GET attachments, mỗi dòng mở 1 GET sales · B2 chưa đổi: khóa Lưu nháp · B3 dòng không mở gửi `includesSalesDetail:false`, sales còn · B4 thay ảnh: upload song song với PUT, S3 DELETE sau PUT 200 · B5 cùng tên: ghi đè, không DELETE · B6 xóa dòng đã mở + thêm dòng: lineNumber 4, xóa file S3 · B7 xóa dòng chưa mở: không DELETE (GAP) · B8 mở lại khi đang lưu: «Đang lưu bản nháp…» · B9 đóng tab khi upload: hỏi rời trang · B10 bỏ file chờ thì hết tooltip đòi Lưu nháp |
| C. File và lỗi | C1 tải file ở màn sửa và màn xem · C2 file thứ 6 bị chặn · C3 50 MB nhận, 50 MB + 1 byte chặn · C4 `.gif` bị chặn · C5 mất mạng: toast «Thử lại», bật mạng thì lưu được · C6 403 (giả lập bằng route): toast, không sang `/shared/forbidden` |
| E. Regression BM02 | E1 màn tạo · E2 màn sửa · E3 màn xem: mở/thu độc lập, không GET lại, thêm/xóa dòng không reset, điều hướng không treo |
| F. Xóa nháp | F1 chủ xóa: 204, mất khỏi dashboard, file S3 được dọn (Lambda s3, bất đồng bộ) · F2 Sales khác: không thấy, DELETE → 404 · F3 ADMIN: DELETE → 403 · F4 Hủy hộp xác nhận: không DELETE |

Không kiểm: nhóm D của T19 (truy vấn DB), vì SIT chỉ kiểm qua UI và network. Header sticky và layout cuộn vẫn kiểm tay.
