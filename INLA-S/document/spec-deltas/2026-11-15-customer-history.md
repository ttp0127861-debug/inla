# Spec delta — Khách hàng và lịch sử đủ dữ liệu

| | |
|--|--|
| **Ngày** | 2026-11-15 |
| **Phạm vi** | `customers`, `customers_snapshot`, bản sao người liên hệ theo từng version khách |
| **Không thuộc phạm vi** | Thiết kế lại bảng `quotations`. Lịch sử không lưu trong bảng quotation. |

Người liên hệ sống và `customer_contacts_snapshot` giữ quy tắc ở [2026-11-15-customer-contact-history.md](2026-11-15-customer-contact-history.md). Bản trong lịch sử khách là bản sao riêng, không đọc lại bảng contact để dựng version cũ.

## 1. Cột `customers`

| Cột | Quy tắc |
|---|---|
| `id` | UUID. Database tự sinh. Lệnh tạo có đưa `id` thì lỗi. Không đổi sau khi tạo. |
| `code` | Bắt buộc, duy nhất, dạng `KH-000001`. Database tự sinh. Lệnh tạo có đưa `code` thì lỗi. |
| `customer_type` | Bắt buộc. `business` hoặc `individual`. |
| `name` | Bắt buộc, tối đa 256 ký tự. |
| `short_name` | Được trống, tối đa 256. Trống lưu `NULL`. Chuỗi chỉ khoảng trắng vẫn là giá trị. |
| `tax_id` | Bắt buộc, duy nhất, 10 hoặc 13 chữ số. |
| `phone` | Được trống. 1 đến 16 chữ số `0–9`, giữ số `0` đầu. Trống lưu `NULL`. Không dùng `+84`. |
| `email` | Được trống, tối đa 256. Không kiểm tra định dạng. Trống lưu `NULL`. |
| `address_line` | Được trống, tối đa 4000. Không kiểm tra định dạng. Trống lưu `NULL`. |
| `province` | Bắt buộc, tối đa 256. Database không kiểm tra danh sách tỉnh và không kiểm tra định dạng. |
| `website` | Được trống, tối đa 256. Không kiểm tra URL. Trống lưu `NULL`. |
| `notes` | Được trống, tối đa 4000. Trống lưu `NULL`. |
| `status` | Bắt buộc, `smallint`. `0` ngừng hoạt động, `1` hoạt động. Mặc định lúc tạo: `1`. API dùng `0`/`1`. Màn hình khách: «Ngừng hoạt động» và «Hoạt động». |
| `created_at` | Database ghi một lần lúc tạo. Không có trong API ghi. Có trong API đọc. Không đổi. |
| `created_by` | Được trống, tối đa 256. Ứng dụng ghi username lúc tạo. Không đổi. Không nhận từ body. |
| `updated_at`, `updated_by` | Bỏ. |

## 2. Một version khách tự đủ dữ liệu

Mỗi version gồm hai phần, ghi trong cùng transaction, sau khi dữ liệu sống của lần đó đã ghi xong:

1. `customers_snapshot`: các cột khách ở mục 1, cộng `snapshot_at`, `snapshot_by`, `version`.
2. Một dòng bản sao cho từng người liên hệ đang thuộc khách. Bản sao chứa các cột nghiệp vụ của contact tại thời điểm đó, cộng `customer_id`, `customer_version`, `contact_id`.

Khóa version khách là `(customer_id, version)`. `version` là `numeric(16,0)`, tăng trong từng khách. Khóa mỗi bản sao contact là `(customer_id, customer_version, contact_id)`.

`snapshot_at` do database ghi `now()`. `snapshot_by` là username trong transaction, trống thì `NULL`. `created_by` trên snapshot khách được chép từ dòng khách.

Bản sao contact không có khóa ngoại về `customer_contacts`. Xóa người liên hệ sau này không xóa lịch sử khách. Xóa khách chưa dùng thì version khách và các bản sao đi theo.

Bộ so của phần khách: `code`, `customer_type`, `name`, `short_name`, `tax_id`, `phone`, `email`, `address_line`, `province`, `website`, `notes`, `status`. `NULL` bằng `NULL`. Không so `created_at`, `created_by`, `snapshot_at`, `snapshot_by`.

Giống hệt version mới nhất, cả phần khách và từng bản sao contact, thì không ghi version mới.

## 3. Mốc tạo version khách

Ảnh là trạng thái sau khi lưu.

| Mốc | Kết quả |
|---|---|
| Tạo khách | Một version. Nếu lần tạo có kèm người liên hệ, version đó chứa những người đã ghi trong cùng transaction. |
| Sửa cột khách | Version mới nếu ảnh sau khi sửa khác version mới nhất. |
| Thêm người liên hệ | Version mới của khách đó, danh sách gồm người vừa thêm. |
| Gỡ người liên hệ | Version mới, danh sách không còn người đã gỡ. |
| Chuyển người liên hệ sang khách khác | Version mới cho khách cũ và khách mới. |
| Gửi xử lý | Chụp khách đang được chọn trên màn hình, kèm mọi người liên hệ đang thuộc khách. Không sửa hồ sơ khách. Giống version mới nhất thì không ghi thêm. |

Sửa nội dung một người liên hệ không tạo version khách. Lịch sử contact ghi việc đó. Bản sao trong version khách đã tạo giữ nguyên giá trị lúc chụp.

Mở version 1 thì đọc dòng snapshot version 1 và các bản sao contact của đúng version đó. Một người ở version 1 vẫn là một người khi hồ sơ sống đã có hai người.
