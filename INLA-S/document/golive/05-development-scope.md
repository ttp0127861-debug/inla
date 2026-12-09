# Phạm vi phát triển đã hoàn thành — INLA-S

- **Mục đích:** tổng hợp phần mềm đã làm, theo module, làm cơ sở báo giá phần development cho INLA.
- **Người đọc:** INLA (qua giám đốc phát triển).
- **Trạng thái:** nháp — công là ước lượng, đơn giá do giám đốc phát triển điền.
- **Cập nhật:** 09/12/2026
- **Người duyệt:** giám đốc phát triển (user)

Căn cứ: mã nguồn trên nhánh `main` ngày 09/12/2026 (số API là số đường dẫn trong `openapi.yaml`; màn hình trong `frontend/src/App.tsx`, API trong `backend/*/openapi.yaml`, migration trong `backend/db/migrations/`, test trong từng module). Bản đang chạy trên dev do giám đốc phát triển deploy; cần xác nhận dev đã ở bản mới nhất.

## Bảng theo module

| # | Module / thành phần | Đã làm | Khối lượng (đếm từ mã nguồn) | Công (ngày công) | Đơn giá | Thành tiền |
|---|---|---|---|---|---|---|
| 1 | Phân tích nghiệp vụ và đặc tả | Đặc tả MVP (yêu cầu, luật nghiệp vụ, quy trình trạng thái, ma trận quyền, trường dữ liệu, SLA, danh mục màn hình), đặc tả thay đổi, đặc tả từng màn | 12 tài liệu gốc, 15 đặc tả thay đổi, 17 đặc tả màn | 15–20 | | |
| 2 | Thiết kế giao diện | Hệ thống màu, chữ, component dùng chung; bố cục các màn; trạng thái tải / rỗng / lỗi | Dùng chung cho mọi màn | 8–10 | | |
| 3 | Nền ứng dụng web | Đăng nhập, quên / đặt lại mật khẩu, hết phiên, phân quyền 7 role (SALES, QA, R&D, EXECUTOR, ACCOUNTING, DIRECTOR, ADMIN), khung ứng dụng, thông báo | — | 8–10 | | |
| 4 | Trang chủ và hộp việc theo role | Trang chủ riêng cho Sales, QA, R&D, EXECUTOR, Director, Admin; hộp việc (task) theo role | 6 trang chủ, 1 hộp việc; 1 API | 6–8 | | |
| 5 | Quản lý khách hàng | Danh sách, tạo, sửa, khóa / mở khách hàng; người liên hệ; Sales phụ trách; lịch sử thay đổi | 11 API | 10–12 | | |
| 6 | Báo giá — lập và quản lý | Danh sách, tạo, sửa nháp nhiều dòng sản phẩm, nhân bản, hủy, gửi xử lý | 8 API | 15–18 | | |
| 7 | Báo giá — quy trình xử lý | QA, R&D đánh giá từng dòng; EXECUTOR tổng hợp, duyệt / từ chối; Sales chốt kết quả; gửi lại sau từ chối; bắt đầu / hoàn thành task | 11 API | 18–22 | | |
| 8 | Tệp đính kèm | Tải lên, tải về, xóa tệp theo báo giá, lưu trữ riêng tư | 4 API | 4–5 | | |
| 9 | Lịch sử, phiên bản, báo giá tương tự | Lịch sử thao tác, danh sách và chi tiết phiên bản, báo giá tương tự theo sản phẩm / khách hàng | 5 API | 5–6 | | |
| 10 | Báo cáo | Vận hành, kết quả kinh doanh, hiệu suất phòng ban, tỷ lệ gửi lại; lọc theo kỳ | 4 API, 4 màn | 8–10 | | |
| 11 | Quản trị | Quản lý tài khoản (tạo, sửa, khóa, đặt lại mật khẩu, role); cấu hình SLA và lịch sử cấu hình | 8 API | 5–6 | | |
| 12 | Cơ sở dữ liệu | Thiết kế dữ liệu, nhật ký kiểm toán (audit), dữ liệu mẫu cho dev | 61 migration | 8–10 | | |
| 13 | Hạ tầng đám mây (AWS) | Đăng nhập (Cognito), máy chủ API (Lambda, API Gateway), lưu trữ (S3), phân phối web (CloudFront), phân quyền hạ tầng; dựng bằng mã (terraform) | 3 nhóm hạ tầng | 5–6 | | |
| 14 | Kiểm thử tự động | Test đơn vị frontend và backend; kiểm thử giao diện đầu-cuối; kiểm thử API; chạy tự động trên GitHub | 68 file test frontend, 66 file test backend, 21 bộ kiểm thử giao diện, 22 bộ kiểm thử API | 12–15 | | |
| 15 | Quản lý dự án | Lập kế hoạch, điều phối, review, báo cáo | — | 8–10 | | |
| | **Tổng** | | | **135–168** | | |

## Ghi chú

- **Công** là ước lượng quy đổi theo khối lượng đã làm (số màn, API, migration, test) với một đội phát triển thông thường; không phải số giờ đã ghi nhận. Giám đốc phát triển điều chỉnh trước khi gửi.
- **Đơn giá, thành tiền:** giám đốc phát triển điền.
- Màn đặc tả «Kế toán» (QUO-09) và «Phê duyệt» (QUO-10) đã bỏ khỏi quy trình theo thay đổi đặc tả 08/12/2026; không tính.
- Chi phí hạ tầng và việc đưa lên production nằm ở `02-plan.md`, không nằm trong bảng này.
