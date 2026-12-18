# Spec delta — Dòng sống báo giá và lịch sử header

| | |
|--|--|
| **Ngày** | 2026-11-16 |
| **Phạm vi** | `quotations`, `quotations_snapshot`, snapshot khách, snapshot contact, snapshot nguồn khi clone |
| **Không thuộc phạm vi** | Cột dòng hàng, payload phòng ban, task, SLA, attachment |

Dòng sống là hiện tại. Lịch sử header là `quotations_snapshot`. Không có `version`, `updated_at`, `updated_by` trên `quotations`. Hai lần lưu cùng một nháp ghi đè theo lệnh tới sau. Lệnh vẫn kiểm tra `workflow_status` trước khi đổi trạng thái.

Ô trống và chuỗi chỉ có khoảng trắng trên các cột được trống lưu `NULL`.

## 1. Cột `quotations`

| Cột | Quy tắc |
|---|---|
| `id` | UUID, khóa chính, mặc định `gen_random_uuid()`. |
| `code` | Bắt buộc, duy nhất. Ứng dụng gọi `next_quotation_code(sales_username, user_id)` lúc tạo. Dạng `QUO-YYMMDD-XXX-NNN`. `YYMMDD` là ngày theo giờ Việt Nam. `XXX` là 3 chữ số cuối của user id Sales, `000` nếu id không có chữ số. `NNN` từ `001` đến `999` cho mỗi Sales trong ngày đó (mã cấp trước migration 048 có 2 chữ số `01` đến `99`, vẫn hợp lệ). Báo giá thứ 1000 của cùng Sales trong ngày thì lệnh tạo lỗi. Hai lệnh tạo cùng lúc không lấy cùng một số. Không còn mã `BG-…`. API ghi không nhận `code`. |
| `sales_owner_username` | Bắt buộc, `varchar(256)`, viết thường. Trống hoặc chỉ khoảng trắng thì lỗi. Không có bảng users. Username lấy từ Cognito. |
| `customer_id` | UUID, được `NULL`. Khóa ngoại tới `customers(id)`, `ON DELETE RESTRICT`. |
| `contact_id` | UUID, được `NULL`. Khóa ngoại tới `customer_contacts(id)`, `ON DELETE RESTRICT`. |
| `customer_snapshot_id` | UUID, được `NULL`. Khóa ngoại tới `quotation_customer_snapshot(id)`, `ON DELETE RESTRICT`. |
| `contact_snapshot_id` | UUID, được `NULL`. Khóa ngoại tới `quotation_contact_snapshot(id)`, `ON DELETE RESTRICT`. |
| `cloned_from_snapshot_id` | UUID, được `NULL`. Khóa ngoại tới `quotation_source_snapshot(id)`, `ON DELETE RESTRICT`. |
| `workflow_status` | Bắt buộc. Mặc định `draft`. Giá trị: `draft`, `cancelled`, `qa_rnd_review`, `executor_consolidation`, `accounting_review`, `director_review`, `approved`, `rejected`. Không có `executor_intake`. |
| `business_outcome` | Bắt buộc. Mặc định `not_updated`. Giá trị: `not_updated`, `sent_to_customer`, `won`, `lost`. |
| `current_cycle_id` | UUID, được `NULL`. Khóa ngoại tới `workflow_cycles(id)`, `ON DELETE RESTRICT`. |
| `created_at` | `timestamptz`. Database ghi `now()` lúc tạo. Không nhận từ request. Không đổi. |
| `created_by` | `varchar(256)`, được `NULL`. Ứng dụng ghi username lúc tạo. Không nhận từ request. Không đổi. |
| `cancelled_at` | `timestamptz`, được `NULL`. Ứng dụng ghi lúc hủy. |
| `cancelled_by` | `varchar(256)`, được `NULL`. Ứng dụng ghi username lúc hủy. |

`version`, `updated_at`, `updated_by` bỏ. Danh sách báo giá sắp `created_at DESC`. Chỉ mục `(sales_owner_username, updated_at DESC)` đổi thành `(sales_owner_username, created_at DESC)`. Trigger `quotations_touch_updated_at` trên bảng này bỏ. Hàm `touch_updated_at()` còn dùng cho bảng khác thì giữ.

### 1.1 Đúng một cặp khách và contact

Nháp (`workflow_status = draft`): `customer_id` và `contact_id` có giá trị, `customer_snapshot_id` và `contact_snapshot_id` là `NULL`. Xóa khách hoặc contact đang được một nháp trỏ tới thì database từ chối.

Mọi trạng thái khác: `customer_snapshot_id` và `contact_snapshot_id` có giá trị, `customer_id` và `contact_id` là `NULL`. Báo giá đã gửi không chặn xóa khách hay contact.

Một báo giá luôn có đúng một cặp. Không có trạng thái nào để cả bốn cột trống, và không có trạng thái nào để cả hai cặp cùng có giá trị.

`workflow_status = cancelled` thì `cancelled_at` và `cancelled_by` đều có giá trị. Trạng thái khác thì cả hai là `NULL`. Hủy là trạng thái cuối, không mở lại.

### 1.2 Lúc gửi xử lý và lúc re-submit

Gửi xử lý, trong cùng transaction, trước khi đổi trạng thái:

1. Chụp một dòng `quotation_customer_snapshot` từ khách đang chọn và một dòng `quotation_contact_snapshot` từ contact đang chọn.
2. Ghi hai id snapshot vào báo giá, rồi đặt `customer_id` và `contact_id` thành `NULL`.
3. Đưa `workflow_status` sang `qa_rnd_review` và tạo một task chung QA + R&D `qa_rnd_review` (`in_progress`).

Nếu không xóa hai id sống, nháp cũ vẫn chặn xóa khách sau khi đã gửi.

Re-submit đưa báo giá về `draft`. Đọc `source_customer_id` và `source_contact_id` trên hai snapshot hiện tại. Cả hai dòng sống còn tồn tại và contact vẫn thuộc khách đó thì ghi lại `customer_id`, `contact_id` và đặt hai cột snapshot thành `NULL`. Một trong hai dòng sống không còn thì từ chối re-submit, không đổi trạng thái. Snapshot của vòng đã gửi vẫn còn trên version `quotations_snapshot` của lần gửi đó.

## 2. Snapshot khách và snapshot contact của báo giá

Hai bảng này không phải `customers_snapshot` hay `customer_contacts_snapshot`. Hai bảng lịch sử đó không có `id` và bị xóa theo khách hoặc contact. Ảnh của báo giá đã gửi phải còn sau khi khách hoặc contact bị xóa.

Không khóa ngoại về `customers` hay `customer_contacts`. `source_customer_id` và `source_contact_id` chỉ là giá trị để re-submit tìm lại dòng sống.

### 2.1 `quotation_customer_snapshot`

| Cột | Quy tắc |
|---|---|
| `id` | UUID, khóa chính, database tự sinh. |
| `source_customer_id` | UUID, được `NULL`. Không khóa ngoại. |
| `code`, `customer_type`, `name`, `short_name`, `tax_id`, `phone`, `email`, `address_line`, `province`, `website`, `notes`, `status`, `created_at`, `created_by` | Copy từ dòng khách tại lúc chụp. Cùng giới hạn với `customers`. |
| `captured_at` | Database ghi `now()`. |
| `captured_by` | `varchar(256)`, được `NULL`. Username trong phiên. |

### 2.2 `quotation_contact_snapshot`

| Cột | Quy tắc |
|---|---|
| `id` | UUID, khóa chính, database tự sinh. |
| `source_contact_id` | UUID, được `NULL`. Không khóa ngoại. |
| `source_customer_id` | UUID, được `NULL`. Không khóa ngoại. |
| `full_name`, `job_title`, `department`, `email`, `phone`, `notes`, `is_primary`, `status`, `created_at`, `created_by` | Copy từ dòng contact tại lúc chụp. Cùng giới hạn với `customer_contacts`. |
| `captured_at` | Database ghi `now()`. |
| `captured_by` | `varchar(256)`, được `NULL`. Username trong phiên. |

Ảnh contact lấy từ dòng contact vừa chụp, không lấy từ danh sách contact nằm trong version khách. Sửa riêng contact không tạo version khách.

## 3. `quotations_snapshot`

Ảnh header sau mỗi lần dòng sống thay đổi phần được so. Version 1 ghi lúc tạo báo giá. Khóa `(quotation_id, version)`. `version` là `numeric(16,0)`, `max + 1` trong từng báo giá. Khóa ngoại `quotation_id` tới `quotations(id)`, `ON DELETE CASCADE`. Không có `id` riêng. Không có trigger audit trên bảng này.

| Cột | Quy tắc |
|---|---|
| `quotation_id` | UUID, một phần khóa chính. |
| `version` | `numeric(16,0)`, một phần khóa chính. |
| `code` | Copy mã. |
| `sales_owner_username` | Copy, `varchar(256)`. |
| `customer_id`, `contact_id`, `customer_snapshot_id`, `contact_snapshot_id` | Copy. Được `NULL`. Không khóa ngoại. |
| `cloned_from_snapshot_id` | Copy. Được `NULL`. Không khóa ngoại. |
| `workflow_status`, `business_outcome` | Copy. |
| `current_cycle_id` | Copy. Được `NULL`. Không khóa ngoại. |
| `cancelled_at`, `cancelled_by` | Copy. |
| `created_at`, `created_by` | Copy từ dòng sống. |
| `snapshot_at` | Database ghi `now()` lúc ghi version. |
| `snapshot_by` | `varchar(256)`, được `NULL`. Username trong phiên. |

Phần so: `code`, `sales_owner_username`, `customer_id`, `contact_id`, `customer_snapshot_id`, `contact_snapshot_id`, `cloned_from_snapshot_id`, `workflow_status`, `business_outcome`, `current_cycle_id`, `cancelled_at`, `cancelled_by`. Không so `created_at`, `created_by`, `snapshot_at`, `snapshot_by`. `NULL` bằng `NULL`. Giống version mới nhất thì không ghi version mới.

Xóa báo giá thì xóa các version của chính nó. Bản sao không trỏ vào bảng này.

## 4. Clone

> **Cập nhật 2026-12-17 (user chốt, thay quy tắc cũ «nguồn draft không được clone»):** Sales chỉ clone nháp của chính mình (kết quả là nháp, chỉ dữ liệu Sales); ADMIN clone báo giá không phải nháp theo bước chọn (`copyThroughStep`), bản sao thuộc Sales chủ nguồn. Xem Business_Rules mục 7 (CLN-001…012) và `openapi.yaml`. Các đoạn dưới giữ nguyên phần snapshot nguồn.

Bản sao có `cloned_from_snapshot_id`; bản sao ở bước `sales_draft` là nháp.

`quotation_source_snapshot` giữ snapshot header của nguồn tại lúc sao. Không khóa ngoại về `quotations`, nên xóa báo giá nguồn không xóa snapshot này và không bị bản sao chặn. `cloned_from_snapshot_id` trỏ tới `id` của snapshot đó. Không phải clone thì cột này là `NULL`.

Ảnh nguồn gồm `id`, `source_quotation_id` (không khóa ngoại), `source_code`, `sales_owner_username`, `workflow_status`, `business_outcome`, `customer_id`, `contact_id`, `customer_snapshot_id`, `contact_snapshot_id`, `captured_at`, `captured_by`. Các id khách và contact là giá trị copy, không khóa ngoại.

Nháp mới cần `customer_id` và `contact_id` sống. Lấy từ dòng sống mà snapshot nguồn đang chỉ tới. Một trong hai dòng sống không còn, hoặc contact không còn thuộc khách, thì clone lỗi.

Clone không copy approval, outcome (`not_updated`) và lịch sử workflow nguồn. File đính kèm đi theo bước (xem [2026-12-18 clone-attachments](2026-12-18-clone-attachments.md)). Dữ liệu phòng ban và task chỉ có khi ADMIN clone đến bước tương ứng (xem 2026-12-17 ở trên).

## 5. API đọc và ghi header

Đọc trả các cột mục 1 bằng camelCase: `salesOwnerUsername`, `customerId`, `contactId`, `customerSnapshotId`, `contactSnapshotId`, `clonedFromSnapshotId`, `workflowStatus`, `businessOutcome`, `currentCycleId`, `createdAt`, `createdBy`, `cancelledAt`, `cancelledBy`.

Không còn `version`, `updatedAt`, `updatedBy` trên header báo giá.

Ghi không nhận `id`, `code`, `createdAt`, `createdBy`, `cancelledAt`, `cancelledBy`, `customerSnapshotId`, `contactSnapshotId`, `clonedFromSnapshotId`. Nháp nhận `customerId` và `contactId`. Hủy và gửi xử lý do lệnh riêng ghi các cột hệ thống.
