---
name: inla-security-review
description: Review bảo mật một thay đổi code của INLA-S, gồm phân quyền theo role, phạm vi dữ liệu, SQL, presign S3, Cognito, secret và input không tin cậy. Dùng khi review PR hoặc khi thay đổi chạm API, quyền hoặc dữ liệu.
allowed-tools: Read Grep Glob
---

# Review bảo mật INLA-S

Chỉ báo lỗ hổng khai thác được, có kịch bản cụ thể: ai (role nào, đã đăng nhập hay chưa) làm gì, gửi gì, và lấy được hay phá được gì.

## Quy ước bảo mật của INLA (từ `AGENTS.md`)

- Quyền theo role chỉ khai báo ở `INLA-S/frontend/src/auth/routeAccess.ts`; điều kiện bản ghi ở lib nghiệp vụ; **backend tự kiểm tra mọi API**, không tin frontend.
- Báo giá ngoài phạm vi của user trả **404**, không phải 403.
- Nháp chỉ SALES tạo ra được xem; ADMIN không xem và không hủy được nháp. ACCOUNTING chỉ đọc.
- Ai mở được báo giá thì xem được mọi tab; chỉ quyền **sửa form** theo role.
- Kiểm tra quyền khi presign ở `s3` đang được xử lý riêng: không báo.
- File trùng tên cùng dòng và section thì ghi đè là cố ý.

## Kiểm tra

Với mỗi handler, route hoặc truy vấn bị đổi, đọc cả code xác thực và lib quyền mà nó gọi.

1. **Xác thực:** endpoint mới hoặc đổi có lấy user từ token Cognito và từ chối khi thiếu không.
2. **Phân quyền:** role được phép đúng như rule của module; điều kiện bản ghi (người tạo, trạng thái, task đang xử lý) kiểm ở backend; không có đường đi tắt qua tham số (`id`, `quotationCode`, `status`) để đọc hoặc sửa bản ghi của người khác (IDOR).
3. **Phạm vi dữ liệu:** list và search lọc theo phạm vi của user ngay trong SQL, không lọc sau ở frontend; ngoài phạm vi trả 404.
4. **SQL:** mọi giá trị từ request đi qua tham số `$1…`, không nối chuỗi; tên cột hoặc sắp xếp động phải lấy từ danh sách cho phép.
5. **Input:** validate kiểu, độ dài, enum theo `openapi.yaml`; không tin `Content-Type`, tên file, đường dẫn; `storageKey` không chứa `..` hoặc tiền tố của module khác.
6. **Frontend:** không render HTML từ dữ liệu (`dangerouslySetInnerHTML`), không lưu token ở chỗ lộ, không ẩn nút thay cho kiểm tra quyền ở backend.
7. **Secret và log:** không có key, token, mật khẩu trong code hoặc test; log không in token hay dữ liệu cá nhân thừa.
8. **Hạ tầng:** thay đổi terraform không mở quyền IAM rộng (`*`), không public bucket, không bỏ mã hóa.

Mỗi lỗ hổng: `đường/dẫn:dòng`, kịch bản khai thác, hậu quả, cách sửa. Lỗ hổng khai thác được là **phải sửa** (fail).
