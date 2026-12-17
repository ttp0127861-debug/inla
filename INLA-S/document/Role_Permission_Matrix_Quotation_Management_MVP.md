# Role Permission Matrix Quotation Management MVP

> Converted from `Role_Permission_Matrix_Quotation_Management_MVP.docx` (Word baseline). **Source of truth:** this Markdown file.
> Annex/deltas: `annex/`, `spec-deltas/`. Templates: `templates/`.
ROLE & PERMISSION MATRIX
Hệ thống quản lý quy trình báo giá thùng carton
Phiên bản
Baseline 0.1
Ngày
13/10/2026
Phạm vi
MVP
Nội dung
Quyền chức năng và phạm vi dữ liệu theo role
Ngôn ngữ UI
Tiếng Việt
Trạng thái tài liệu
Tài liệu làm việc tạm thời


1. Mục đích và nguyên tắc
Tài liệu định nghĩa ai được xem dữ liệu nào, thực hiện hành động nào và sửa phần dữ liệu nào trong MVP. Ma trận này là đầu vào cho thiết kế UI, route guard, API authorization, kiểm thử bảo mật và cấu hình Amazon Cognito group.
Quy tắc quan trọng: quyền trên giao diện chỉ hỗ trợ trải nghiệm. Backend phải kiểm tra lại role, data scope, ownership, workflow status và task status trước mọi thao tác ghi dữ liệu.

1.1 Ký hiệu sử dụng
Ký hiệu
Ý nghĩa
V
Được xem trong phạm vi dữ liệu được cấp.
C
Được tạo.
E
Được sửa.
A
Được thực hiện action nghiệp vụ.
M
Được quản trị.
RO
Chỉ đọc.
-
Không có quyền.
Owner
Chỉ khi user là Sales Owner của quotation.
Task
Chỉ khi task hiện tại thuộc role và đang active.

2. Danh sách role và phạm vi trách nhiệm
Code role
Label UI
Số account
Trách nhiệm
Phạm vi xem quotation
SALES
Nhân viên Sales
Nhiều
Customer liên quan; tạo/submit/clone/re-submit quotation; chốt kết quả báo giá (QUO-13, task SALES_CLOSING).
Chỉ quotation do chính account sở hữu, mọi trạng thái.
EXECUTOR
Trưởng phòng Kế hoạch
Chính xác 1
Tiếp nhận đã bỏ. Tổng hợp đơn giá.
Mọi trạng thái trừ draft.
QA
QA
Theo cấu hình vận hành
Nhập tiêu chuẩn kỹ thuật QA theo dòng (Data Field Spec §4); chỉ Lưu khi QA_RND_REVIEW, không Complete, không upload.
Mọi trạng thái trừ draft.
RND
R&D
Theo cấu hình vận hành
Cung cấp chi phí bản in/khuôn và ngày dự kiến.
Mọi trạng thái trừ draft.
ACCOUNTING
Kế toán
Theo cấu hình vận hành
Chỉ đọc báo giá: xem mọi tab, không sửa form, không có task, không upload/xóa tệp. Xem báo cáo.
Mọi trạng thái trừ draft.
DIRECTOR
Giám đốc
Theo cấu hình vận hành
Chỉ đọc báo giá: xem mọi tab, không sửa form, không có task, không upload/xóa tệp. Xem dashboard và báo cáo. Bước Giám đốc đã bỏ (2026-12-08).
Mọi trạng thái trừ draft.
ADMIN
Quản trị hệ thống
Theo cấu hình vận hành
Quản lý account, SLA. Xem mọi báo giá trừ nháp. Hủy báo giá ở mọi trạng thái trừ nháp và đã hủy. Không sửa và không xóa báo giá.
Mọi trạng thái trừ draft.

Mỗi account thuộc đúng một business role/Cognito group.
Không có permission editor động trong MVP.
EXECUTOR là thuật ngữ thực tế đã chốt; không đổi thành PLANNING.
Admin không sửa form, không Complete, không cập nhật outcome và không xóa báo giá. Chỉ Admin được hủy báo giá.
3. Data Scope Matrix
Đối tượng dữ liệu
SALES
EXECUTOR
QA
R&D
Kế toán
Giám đốc
ADMIN
Quotation
Chỉ Owner, mọi trạng thái
Mọi trạng thái trừ draft
Mọi trạng thái trừ draft
Mọi trạng thái trừ draft
Mọi trạng thái trừ draft
Mọi trạng thái trừ draft
Mọi trạng thái trừ draft, chỉ xem; được hủy
Customer
Có quan hệ
Toàn bộ
Toàn bộ
Toàn bộ
Toàn bộ
Toàn bộ
Toàn bộ
Người liên hệ
Theo Customer
Toàn bộ
Toàn bộ
Toàn bộ
Toàn bộ
Toàn bộ
Toàn bộ
Task hiện tại
Task của quotation Owner nếu có action Sales
Theo role
Theo role
Theo role
RO
RO
RO
Workflow history
Quotation Owner
Toàn bộ
Toàn bộ
Toàn bộ
Toàn bộ
Toàn bộ
Toàn bộ
Attachment
Quotation Owner
Toàn bộ
Toàn bộ
Toàn bộ
Toàn bộ
Toàn bộ
Toàn bộ
Dashboard
Dữ liệu của mình
Toàn bộ
Toàn bộ
Toàn bộ
Toàn bộ
Toàn bộ
Toàn bộ
Reporting
Dữ liệu của mình
Toàn bộ
Toàn bộ
Toàn bộ
Toàn bộ
Toàn bộ
Toàn bộ
User account
Hồ sơ mình
Hồ sơ mình
Hồ sơ mình
Hồ sơ mình
Hồ sơ mình
Hồ sơ mình
Toàn bộ
SLA config
RO nếu hiển thị
RO
RO
RO
RO
RO
M

Customer access không suy ra Quotation access. Hai Sales có thể cùng xem một Customer nếu cùng được liên kết, nhưng Sales A không được xem quotation của Sales B.

3.1 Quy tắc Sales Owner
Mỗi quotation có đúng một Sales Owner là account Sales tạo quotation.
Chỉ đúng Sales Owner được xem và thao tác quotation đó.
Không có chức năng chuyển quotation từ Sales A sang Sales B.
Admin không được đổi Sales Owner trên ứng dụng.
Các role phòng ban xem mọi báo giá trừ draft và chỉ sửa form của task thuộc role khi đúng workflow_status. Admin xem mọi báo giá trừ draft, không sửa.
3.2 Quy tắc Customer–Sales
Customer và Sales có quan hệ nhiều-nhiều.
Sales chỉ xem Customer có quan hệ với account Sales đó.
Các role khác và Admin xem toàn bộ Customer.
Mọi role được tạo và sửa Customer trong phạm vi xem của mình, theo quyết định baseline.
Khách `status = 0`, hoặc chưa có contact `is_primary = true` và `status = 1`, vẫn xem trong hồ sơ. Dropdown tạo báo giá chỉ gọi `GET /customers?status=1&hasPrimaryContact=true`.
4. Quyền truy cập module và màn hình
Module/Màn hình
SALES
EXECUTOR
QA
R&D
Kế toán
Giám đốc
ADMIN
Đăng nhập / Hồ sơ cá nhân
V
V
V
V
V
V
V
Dashboard
V scope mình
V toàn bộ
V toàn bộ
V toàn bộ
V toàn bộ
V toàn bộ
V toàn bộ
Danh sách quotation
V Owner, mọi trạng thái
V trừ draft
V trừ draft
V trừ draft
V trừ draft
V trừ draft
V trừ draft
Tạo quotation
C
-
-
-
-
-
-
Chi tiết quotation
V Owner, mọi trạng thái
V trừ draft
V trừ draft
V trừ draft
V trừ draft
V trừ draft
V trừ draft
Customer list/detail
V scope
V
V
V
V
V
V
Tạo/sửa Customer/Contact
C/E scope
C/E
C/E
C/E
C/E
C/E
C/E
Workflow task panel
V Owner
V/A task
V/A task
V/A task
V RO
V RO
V RO
History/Revision
V Owner
V
V
V
V
V
V
Báo giá tương tự
-
V tại tổng hợp
-
-
-
-
V RO
Reporting
V scope mình
V
V
V
V
V
V
User Management
-
-
-
-
-
-
M
SLA Configuration
-
-
-
-
-
-
M

5. Customer & Người liên hệ Permission Matrix
Action
SALES
EXECUTOR
QA
R&D
Kế toán
Giám đốc
ADMIN
Điều kiện
Xem danh sách/chi tiết
V scope
V
V
V
V
V
V
Data scope áp dụng.
Tạo Customer
C
C
C
C
C
C
C
Field bắt buộc hợp lệ.
Sửa Customer
E scope
E
E
E
E
E
E
Trong data scope.
Thêm Người liên hệ
C scope
C
C
C
C
C
C
Doanh nghiệp phải có >=1 contact.
Sửa Người liên hệ
E scope
E
E
E
E
E
E
Trong Customer scope.
Đặt liên hệ chính
E scope
E
E
E
E
E
E
Theo Customer.
Liên kết Customer–Sales
Theo flow UI
Theo flow UI
Theo flow UI
Theo flow UI
Theo flow UI
Theo flow UI
M
Chi tiết UX còn mở; không vượt data scope.
Ngừng hoạt động
A scope
A
A
A
A
A
A
Không xóa lịch sử.
Xóa Customer chưa dùng
A scope
A
A
A
A
A
A
Chỉ khi chưa có quotation; xác nhận rủi ro.
Xóa Customer đã dùng
-
-
-
-
-
-
-
Tuyệt đối không hard delete.

Baseline đã chốt là tất cả business role có quyền xem/tạo/sửa Customer trong phạm vi dữ liệu. Đây là quyền rộng và cần được backend audit đầy đủ; tài liệu không tự thu hẹp quyền này.

6. Quotation Lifecycle Permission Matrix
Action
SALES
EXECUTOR
QA
R&D
Kế toán
Giám đốc
ADMIN
Điều kiện
Tạo quotation
C
-
-
-
-
-
-
Sales tự trở thành Owner.
Sửa Draft
E Owner
-
-
-
-
-
-
Current cycle DRAFT.
Lưu Draft
A Owner
-
-
-
-
-
-
Cho phép form chưa hoàn chỉnh.
Submit New
A Owner
-
-
-
-
-
-
Pass validation.
Hủy báo giá
-
-
-
-
-
-
A
Mọi trạng thái trừ cancelled.
Xóa nháp
A Owner
-
-
-
-
-
-
Chỉ draft của đúng owner. Xóa hẳn dòng.
Clone quotation
A Owner
-
-
-
-
-
A
Sales chỉ clone nháp (DRAFT) của chính mình (bản sao DRAFT); Sales clone báo giá không phải draft: 403. ADMIN chỉ clone báo giá không phải draft, chọn bước `copyThroughStep` (bắt buộc) qua popup; bản sao thuộc Sales chủ nguồn. Vai khác: 403.
Xem quotation
V Owner
V
V
V
V
V
V RO
Data scope.
Sửa dữ liệu Sales sau Submit
-
-
-
-
-
-
-
Bị khóa trong workflow.
Cập nhật Sent
A Owner
-
-
-
-
-
-
Workflow APPROVED; outcome NOT_UPDATED.
Cập nhật Won
A Owner
-
-
-
-
-
-
APPROVED + NOT_UPDATED/SENT.
Cập nhật Lost
A Owner
-
-
-
-
-
-
APPROVED + NOT_UPDATED/SENT.
Khởi tạo Re-submit
A Owner
-
-
-
-
-
-
REJECTED hoặc LOST.
Sửa dữ liệu Re-submit Draft
E Owner
-
-
-
-
-
-
Trước submit cycle mới.
Chuyển Sales Owner
-
-
-
-
-
-
-
Không tồn tại chức năng.

7. Workflow Task Permission Matrix
Task/Action
SALES
EXECUTOR
QA
R&D
Kế toán
Giám đốc
ADMIN
EXECUTOR Intake - Start/Complete
-
-
-
-
-
-
-
Đã bỏ. Submit tạo một task chung QA_RND_REVIEW cho QA và R&D.
QA Review - Start/Complete (đã bỏ: QA chỉ lưu dữ liệu QA khi QA_RND_REVIEW, không có task riêng)
-
-
-
-
-
-
-
QA/R&D Review (task chung QA_RND_REVIEW) - Start/Complete
-
-
-
A Task
-
-
-
EXECUTOR Consolidation - Start/Complete
-
A Task
-
-
-
-
-
Accounting Review - Start/Complete (đã bỏ)
-
-
-
-
-
-
-
Director Review - Approve/Reject (đã bỏ: EXECUTOR Hoàn thành kết thúc chu kỳ ở APPROVED / REJECTED)
-
-
-
-
-
-
-
Xem task phòng ban khác
V Owner RO
V RO
V RO
V RO
V RO
V RO
V RO
Return/Request Info/Reopen
-
-
-
-
-
-
-
Pause/Extend SLA
-
-
-
-
-
-
-

Task role có thể PENDING→IN_PROGRESS→COMPLETED hoặc PENDING→COMPLETED.
Chỉ active task của đúng role mới được sửa/hoàn thành.
Task COMPLETED chuyển chỉ đọc; không role nào mở lại trong MVP.
Admin không được thao tác workflow dù xem toàn bộ.
8. Field Ownership Matrix
Nhóm dữ liệu
Owner được nhập/sửa
Role khác
Thời điểm khóa
Customer/Contact
Các role theo Customer scope
Xem/sửa theo baseline CRUD rộng
Theo trạng thái Customer; audit mọi thay đổi.
Thông tin yêu cầu carton
Sales Owner
RO
Khi Submit; mở lại khi chuẩn bị Re-submit.
Lý do Re-submit
Sales Owner
RO
Khi submit cycle Re-submit.
QA result/quality requirement/note
QA
RO
Khi báo giá rời QA_RND_REVIEW (R&D Complete task chung).
R&D printing/die cost & dates/note
R&D
RO
Khi R&D Complete task chung QA_RND_REVIEW.
EXECUTOR unit price/production/delivery/note
EXECUTOR
RO
Khi consolidation Complete.
R&D cost trên form EXECUTOR
R&D là nguồn
EXECUTOR RO
Không được EXECUTOR sửa.
Business Outcome
Sales Owner
RO
Theo outcome transitions.
Audit/Revision/SLA history
Hệ thống
Tất cả RO theo scope
Bất biến theo event/revision.

9. Attachment Permission Matrix
Action
Sales
EXECUTOR
QA
R&D
Kế toán
Giám đốc
Admin
Quy tắc
Upload trong phần của mình
A Owner/Draft
-
-
A Task
-
-
-
Chỉ SALES (section sales, nháp), R&D (section rnd, QA_RND_REVIEW) và EXECUTOR (section executor_consolidation, EXECUTOR_CONSOLIDATION) tải tệp. R&D tối đa 10 tệp mỗi SKU, Sales 5, EXECUTOR 3.
Xem attachment
V Owner
V
V
V
V
V
V
Theo quotation data scope.
Download/Preview
V Owner
V
V
V
V
V
V
Theo loại file được hỗ trợ.
Xóa file trước Complete
A Owner/Draft
-
-
A Task
-
-
-
Chỉ file do mình upload: Sales khi còn nháp, R&D khi QA_RND_REVIEW.
Xóa file sau Complete
-
-
-
-
-
-
-
Không cho sửa lịch sử.
Dùng file task trước để pass validation
-
-
-
-
-
-
-
Bị cấm.
Chọn file khi Clone
A Owner
-
-
-
-
-
-
Tạm hoãn: clone chưa copy attachment (`copyAttachmentIds` không rỗng bị từ chối 400).

R&D (task chung QA_RND_REVIEW) bắt buộc có ít nhất một tệp R&D mỗi SKU trước Complete. Chỉ SALES, R&D và EXECUTOR tải tệp; QA không upload (section qa: presign get → 404, put/delete và confirm/xóa → 403). Không còn section executor_intake (migration 060). EXECUTOR tải tối đa 3 tệp mỗi SKU khi EXECUTOR_CONSOLIDATION, không bắt buộc.
Sales attachment tùy chọn. Kế toán, Giám đốc và Admin không upload, không xóa tệp. Không có attachment bắt buộc cho bước tiếp nhận vì bước đó đã bỏ.
Frontend và backend cùng validate; backend là lớp kiểm soát cuối.
10. History, Dashboard và Reporting Permissions
Chức năng
SALES
Các phòng ban
Giám đốc
ADMIN
Quy tắc
Timeline quotation
V Owner
V toàn bộ
V toàn bộ
V toàn bộ
Read-only.
Xem revision
V Owner
V toàn bộ
V toàn bộ
V toàn bộ
Read-only; không diff song song MVP.
Task/SLA history
V Owner
V toàn bộ
V toàn bộ
V toàn bộ
Theo data scope.
Dashboard vận hành
Dữ liệu Owner
Toàn bộ
Toàn bộ
Toàn bộ
Role UI có thể ưu tiên task tương ứng.
Dashboard outcome
Dữ liệu Owner
Toàn bộ
Toàn bộ
Toàn bộ
Sent/Won/Lost và giá trị.
Reporting
Dữ liệu Owner
Toàn bộ
Toàn bộ
Toàn bộ
Bộ lọc không được vượt data scope.
Export report
Chưa chốt
Chưa chốt
Chưa chốt
Chưa chốt
COULD; chưa thuộc baseline bắt buộc.

11. Admin Permission Matrix
Chức năng Admin
Quyền
Ràng buộc
Xem danh sách account
M
Xem role, trạng thái và thông tin liên hệ.
Tạo Sales account
M
Theo nhu cầu vận hành.
Quản lý account QA/R&D/Kế toán/Giám đốc
M
Theo quy tắc account cố định của khách hàng.
Tạo EXECUTOR account
M có ràng buộc
Chỉ khi chưa tồn tại; hệ thống chặn account EXECUTOR thứ hai.
Sửa họ tên/email/số điện thoại
M
Audit người và thời điểm thay đổi.
Khóa/Mở khóa account
M
Không xóa lịch sử.
Reset mật khẩu
M
Theo cơ chế Cognito.
Thay account cũ khi nghỉ việc
M
Không đồng nghĩa chuyển quotation Sales.
Xem toàn bộ quotation/Customer/history
V
Chế độ đọc cho quotation workflow.
Complete task/Outcome
-
Tuyệt đối không có quyền mặc định.
Xem/Sửa SLA configuration
M
Cấu hình mới không hồi tố task đang chạy.
Permission editor động
-
Không thuộc MVP.

12. Quy tắc kiểm tra quyền tại Backend
Lớp kiểm tra
Câu hỏi bắt buộc
Ví dụ
Authentication
Token có hợp lệ và chưa hết hạn?
JWT từ Cognito.
Role
Account thuộc đúng group được phép gọi action?
Chỉ EXECUTOR gọi Hoàn thành tổng hợp.
Data scope
User có quyền xem object?
Sales chỉ quotation Owner; Customer phải có quan hệ.
Ownership
Action có yêu cầu Sales Owner?
Submit, clone nháp của mình (ADMIN clone non-draft: xem CloneQuotation), outcome, re-submit.
Workflow status
Action có hợp lệ ở trạng thái hiện tại?
Hủy chỉ Admin và mọi trạng thái trừ cancelled. Chốt kết quả (close) chỉ APPROVED / REJECTED, task SALES_CLOSING đang mở và đúng Sales Owner; role khác chỉ xem tab Kết quả. Xóa chỉ Sales Owner và chỉ draft.
Task assignment
Task có active và thuộc role?
QA không complete task; chỉ R&D complete task chung QA_RND_REVIEW. Lưu dữ liệu QA/R&D chỉ cần trạng thái QA_RND_REVIEW.
Field ownership
Payload có sửa field của role khác?
EXECUTOR không sửa chi phí R&D.
Validation
Field/attachment bắt buộc đã đủ?
R&D cần >=1 attachment riêng khi Complete task chung; QA không cần.
Concurrency
Resource version còn mới?
Optimistic locking.
Audit
Transition và thay đổi đã được ghi nhận?
Actor, role, timestamp, before/after.

Không tin dữ liệu role, ownerId hoặc taskId do frontend gửi. Backend lấy identity từ JWT và xác minh quan hệ trực tiếp trong dữ liệu.

13. Cognito Group Mapping đề xuất cho MVP
Cognito Group
Business Role
Ghi chú
SALES
SALES
Nhiều account; data scope theo Sales Owner và Customer relation.
EXECUTOR
EXECUTOR
Chính xác một account active.
QA
QA
Một role/account; không kiêm role khác.
RND
RND
Một role/account; không kiêm role khác.
ACCOUNTING
ACCOUNTING
Một role/account; không kiêm role khác. Chỉ đọc báo giá.
DIRECTOR
DIRECTOR
Chỉ đọc báo giá; không có quyền quyết định workflow.
ADMIN
ADMIN
Quản trị, không được workflow action.

Giữ mapping một group tương ứng một business role.
Một người có thể thuộc nhiều group (kể cả ADMIN cùng business role): quyền là HỢP các group (user 2026-12-09). ADMIN đứng riêng chỉ đọc (và hủy báo giá); có thêm group nghiệp vụ thì thao tác được phần của group đó. Frontend và backend dùng cùng luật này, không dựa vào «role chính» (nhóm đầu theo thứ tự ưu tiên, chỉ dùng để hiển thị và ghi nhật ký).
Không cần scope chi tiết cho từng button trong token; backend kiểm tra role + state + ownership.
Các route/action frontend được derive từ role, nhưng backend là nguồn quyết định cuối.
14. Action/Command Authorization Map
Command nghiệp vụ
Role cho phép
Data scope/Guard
CreateCustomer
Tất cả business role + Admin
Customer được tạo phải liên kết ít nhất với Sales phù hợp theo UX được chốt.
UpdateCustomer
Tất cả business role + Admin
Sales phải có Customer relation; role khác toàn bộ.
DeactivateCustomer
Tất cả business role + Admin
Theo data scope; không hard delete lịch sử.
CreateQuotation
SALES
Customer có quan hệ; creator trở thành Owner.
UpdateDraftQuotation
SALES
Owner + DRAFT.
SubmitQuotation
SALES
Owner + DRAFT + validation.
CancelQuotation
ADMIN
Mọi trạng thái trừ cancelled.
DeleteDraftQuotation
SALES
Owner + DRAFT. Xóa hẳn dòng.
CloneQuotation
SALES, ADMIN
SALES: nháp của chính Owner. ADMIN: báo giá không phải draft, kèm `copyThroughStep`.
GetCloneOptions
ADMIN
Báo giá không phải draft trong scope; vai khác 403, nguồn draft 404.
StartTask
EXECUTOR/QA/RND
Active task của đúng role.
CompleteTask
EXECUTOR/QA/RND
Active task + field/attachment validation.
CloseQuotation (thay UpdateOutcome, spec-deltas/2026-12-08-sales-closing.md)
SALES
Owner + APPROVED / REJECTED + task SALES_CLOSING đang mở. Task SALES_CLOSING không Start/Complete qua API task.
PrepareResubmit
SALES
Owner + REJECTED hoặc LOST.
SubmitResubmit
SALES
Owner + RE_SUBMIT DRAFT + lý do/validation.
ViewQuotationHistory
Theo quotation scope
Sales Owner mọi trạng thái; phòng ban, Giám đốc và Admin trừ draft.
ManageUsers
ADMIN
Không cấp workflow action.
ManageSlaConfig
ADMIN
Không hồi tố active task.

15. Các trường hợp bắt buộc từ chối
Sales truy cập quotation không thuộc mình, kể cả cùng Customer.
QA, R&D, EXECUTOR, Kế toán hoặc Giám đốc xem hoặc sửa draft.
Admin sửa, xóa, Complete hoặc cập nhật outcome.
Role khác Admin gọi hủy.
Sales hoặc Admin xóa báo giá không còn draft, hoặc Sales xóa nháp của người khác.
Role phòng ban sửa dữ liệu Sales hoặc dữ liệu phòng ban khác.
Sales truy cập Customer không có quan hệ.
QA/R&D/Kế toán/Giám đốc Reject quotation.
Kế toán hoặc Giám đốc sửa form, upload hoặc xóa tệp.
Sales sửa quotation sau Submit, trừ cập nhật outcome khi APPROVED và re-submit khi REJECTED hoặc LOST.
Role task Complete task đã hoàn thành hoặc task không active.
Sales re-submit quotation không ở REJECTED hoặc LOST.
Cập nhật Sent/Won/Lost trước APPROVED hoặc bởi Sales không phải Owner.
Xóa Customer đã có quotation.
Tạo EXECUTOR account thứ hai.
Gán nhiều business role cho một account.
16. Quy tắc UI theo quyền
Loại kiểm soát
Quy tắc UI
Menu/Route
Ẩn module không thuộc role; truy cập URL trực tiếp vẫn phải bị backend chặn.
Button
Chỉ hiển thị action hợp lệ theo role + ownership + state + task.
Field
Field của role khác ở read-only; không chỉ disable bằng CSS mà không có backend check.
Quotation list
Sales không có filter Sales Owner để khám phá Sales khác; dữ liệu API đã scope trước.
Customer list
Sales chỉ nhận Customer có relation; các role khác nhận toàn bộ.
Admin view
Hiển thị rõ read-only đối với workflow action.
Unauthorized
Hiển thị thông báo tiếng Việt phù hợp, không lộ dữ liệu nhạy cảm.
Audit
Các action rủi ro có confirmation và được lưu lịch sử.

17. Kịch bản kiểm thử Permission tối thiểu
ID
Kịch bản
Kết quả mong đợi
PM-01
Sales A mở quotation Sales B
Bị từ chối; không lộ thông tin.
PM-02
Sales A và B cùng liên quan Customer X
Cả hai xem Customer X; chỉ xem quotation của chính mình.
PM-03
QA sửa field R&D
Bị chặn ở UI và backend.
PM-04
EXECUTOR sửa chi phí bản in/khuôn
Bị chặn; field read-only từ R&D.
PM-05
Admin gọi API Complete
Bị từ chối dù xem được quotation.
PM-06
Sales Owner cập nhật Won trực tiếp từ Approved
Được phép.
PM-07
Sales khác cập nhật outcome
Bị từ chối.
PM-08
R&D Complete task chung thiếu file của R&D
Bị từ chối dù có file Sales.
PM-09
Business role tạo/sửa Customer trong scope
Được phép và audit.
PM-10
Xóa Customer đã có quotation
Bị chặn; chỉ Ngừng hoạt động.
PM-11
Tạo EXECUTOR thứ hai
Bị chặn.
PM-12
Gán account vào hai Cognito groups
Bị chặn/không chấp nhận cấu hình.
PM-13
Direct URL vào Admin page bởi non-Admin
Bị chặn frontend và backend.
PM-14
Role phòng ban xem toàn bộ quotation
Được xem nhưng chỉ sửa task của mình.

18. Baseline và chi tiết còn mở
18.1 Quyết định đã chốt
Sales quotation scope theo Owner; không chuyển Owner.
Customer nhiều-nhiều với Sales; Sales xem Customer liên quan.
Các phòng ban và Admin xem toàn bộ quotation/Customer.
Mỗi role chỉ sửa phần task của mình; Admin không thao tác nghiệp vụ.
Tất cả business role có CRUD Customer trong data scope.
Một account một role; EXECUTOR chính xác một account; không permission editor động.
18.2 Chi tiết cần làm rõ sau, không thay đổi matrix cốt lõi
UX và actor cụ thể được phép thêm/xóa quan hệ Customer–Sales khi Customer đã tồn tại.
Quy tắc xử lý account Sales nghỉ việc khi không cho chuyển quotation.
Chính sách API trả 403 hay 404 cho object ngoài data scope.
Permission cho export report nếu chức năng được đưa vào MVP.
Khả năng user tự sửa hồ sơ cá nhân ngoài Admin.
