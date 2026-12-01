# Spec delta — Người liên hệ và lịch sử

| | |
|--|--|
| **Ngày** | 2026-11-15 |
| **Phạm vi** | `customer_contacts` và bảng lịch sử `customer_contacts_snapshot` |
| **Không thuộc phạm vi** | Thiết kế lại bảng `quotations`. Delta này không dùng bảng quotation làm nơi lưu lịch sử người liên hệ. |

Cột khách hàng và lịch sử khách nằm ở [2026-11-15-customer-history.md](2026-11-15-customer-history.md). File này chỉ mô tả người liên hệ.

## 1. Cột `customer_contacts`

| Cột | Quy tắc |
|---|---|
| `id` | UUID. Database tự sinh khi tạo. Lệnh tạo có đưa `id` thì lỗi. Không đổi sau khi tạo. |
| `customer_id` | Bắt buộc, khóa ngoại tới `customers`. Sau khi tạo được chuyển sang khách khác. |
| `full_name` | Bắt buộc, tối đa 256 ký tự. |
| `job_title` | Được trống, tối đa 256 ký tự. Trống lưu `NULL`. Chuỗi chỉ gồm khoảng trắng vẫn là giá trị. |
| `department` | Được trống, tối đa 256 ký tự. Cùng quy tắc `NULL` như `job_title`. |
| `email` | Được trống, lưu `NULL` khi trống. Không kiểm tra định dạng. |
| `phone` | Bắt buộc. Chuỗi 1 đến 16 chữ số `0–9`, giữ số `0` ở đầu. Kiểu chuỗi, không phải kiểu số. |
| `notes` | Được trống, lưu `NULL` khi trống. Không giới hạn 256. |
| `is_primary` | `boolean`. Mỗi khách tối đa một contact có `is_primary = true`. |
| `status` | Bắt buộc, `smallint`: `0` ngưng dùng, `1` đang dùng. API dùng `0`/`1`. Màn hình hiện «ngưng dùng» và «đang dùng». |
| `created_at` | `timestamptz`, database ghi một lần lúc tạo. Không có trong API ghi. Có trong API đọc. Không bao giờ đổi. |
| `created_by` | Được trống, tối đa 256. Ứng dụng ghi username lúc tạo. Không đổi. Không nhận từ body. Snapshot contact chép cột này từ dòng sống. |
| `updated_at` | Bỏ. |

`is_primary = true` chỉ hợp lệ khi `status = 1`. Một lệnh ghi `status = 0` đồng thời đặt `is_primary = false`. Khách được phép không còn người chính. Hệ thống không tự chọn người khác. Ghi `is_primary = true` lên contact đang `0` thì lỗi, không tự đổi status thành `1`.

Chuyển `customer_id` sang khách đã có người chính, trong khi contact này vẫn `is_primary = true`, thì lỗi. Muốn chuyển thì cùng lệnh bỏ dấu người chính, hoặc bỏ dấu ở contact kia trước.

## 2. `customer_contacts_snapshot`

Một dòng là một phiên bản của một người liên hệ. Cột nghiệp vụ giống `customer_contacts`, cộng thêm:

| Cột | Quy tắc |
|---|---|
| `snapshot_at` | Bắt buộc. Database ghi `now()` khi tạo dòng. |
| `snapshot_by` | Username trong transaction. Trống thì `NULL`. Không đưa vào bộ so. |
| `version` | `numeric(16,0)`, bắt buộc. Tăng trong từng contact: max hiện có của contact đó cộng 1. |
| `created_by` | Chép từ dòng contact. Không đưa vào bộ so. |
| Khóa chính | `(id của contact, version)` |

Bộ cột dùng để so «giống hệt» là: `customer_id`, `full_name`, `job_title`, `department`, `email`, `phone`, `notes`, `is_primary`, `status`. `NULL` bằng `NULL`. Không trim lúc so.

Khi người dùng sửa một contact đang có, database làm đúng thứ tự sau trong cùng transaction:

1. Chưa có snapshot, hoặc bản `version` lớn nhất khác dòng hiện tại: ghi một dòng snapshot bằng đúng dòng hiện tại, rồi mới ghi thay đổi lên `customer_contacts`.
2. Bản mới nhất giống mọi cột đem so: không ghi snapshot, rồi ghi thay đổi.

Tạo mới: database gán `id` và `created_at`, rồi ghi `version = 1` bằng đúng dòng vừa tạo. Dòng sống và version 1 trùng nhau.

Xóa contact không thêm cột thao tác vào snapshot. Ảnh cuối chỉ xuất hiện nếu lần sửa hoặc lần gửi xử lý trước đó đã ghi.

## 3. Gửi xử lý báo giá

Khi sale gửi xử lý (hành động đưa báo giá sang trạng thái nghiệp vụ tiếp nhận), database chạy riêng bước so và chụp cho **đúng người liên hệ sale đang chọn trên màn hình**. Không ghi thay đổi lên `customer_contacts`. Không có người được chọn thì không chụp.

Bước này là một hàm database nhận `contact_id`. Hàm không đọc bảng quotation.
