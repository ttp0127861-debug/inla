# Workflow State Machine Quotation Management MVP

> Converted from `Workflow_State_Machine_Quotation_Management_MVP.docx` (Word baseline). **Source of truth:** this Markdown file.
> Annex/deltas: `annex/`, `spec-deltas/`. Templates: `templates/`.
WORKFLOW & STATE MACHINE
Hệ thống quản lý quy trình báo giá thùng carton
Phiên bản
Baseline 0.1
Ngày
13/10/2026
Phạm vi
MVP
Nội dung
Trạng thái, bước xử lý, transition và SLA
Ngôn ngữ UI
Tiếng Việt
Trạng thái tài liệu
Tài liệu làm việc tạm thời


1. Mục đích và phạm vi
Tài liệu định nghĩa workflow chính thức của MVP: các lớp trạng thái, thứ tự xử lý, actor, transition, điều kiện chuyển bước, validation, SLA và Cảnh báo SLA. Đây là contract nghiệp vụ dùng chung cho Figma, frontend, backend, kiểm thử và demo.
Nguyên tắc cốt lõi: workflow tuyến tính; QA và R&D cùng xử lý trên một task chung QA_RND_REVIEW (QA lưu dữ liệu QA, R&D lưu dữ liệu R&D và hoàn thành task); không trả lại bước trước; task có thể hoàn thành trực tiếp mà không cần Bắt đầu xử lý; mọi transition quan trọng phải được kiểm tra ở backend và lưu audit history.

2. Thuật ngữ và mô hình trạng thái
Thuật ngữ
Định nghĩa
Quotation
Bản ghi báo giá ổn định qua nhiều workflow cycle; có đúng một Sales Owner.
Workflow Cycle
Một lần chạy quy trình nội bộ. Loại NEW cho lần đầu; RE_SUBMIT cho lần chạy lại.
Workflow Status
Trạng thái tổng thể của cycle hiện tại.
Task
Công việc cụ thể giao cho một role tại một công đoạn.
Task Status
PENDING, IN_PROGRESS hoặc COMPLETED.
Business Outcome
Kết quả bên ngoài sau APPROVED: NOT_UPDATED, SENT_TO_CUSTOMER, WON, LOST.
SLA Cycle
Khoảng thời gian SLA của một task, từ lúc task được tạo/chuyển tới role đến khi hoàn thành.
Cảnh báo SLA
Trạng thái hiển thị NORMAL, WARNING (cam) hoặc OVERDUE (đỏ); không phải notification.

2.1 Quan hệ giữa các lớp trạng thái
Quotation
  ├─ Sales Owner: đúng 1 account SALES
  ├─ Current Workflow Cycle: NEW hoặc RE_SUBMIT
  │    ├─ Workflow Status
  │    ├─ Task(s)
  │    │    ├─ Task Status
  │    │    └─ SLA Cycle / SLA Alert
  │    └─ Revision / Audit events
  └─ Business Outcome: chỉ có ý nghĩa sau APPROVED
Workflow Status không được dùng thay cho Business Outcome.
REJECTED là kết quả nội bộ; LOST là kết quả khách hàng không chấp nhận.
Task Status mô tả tiến độ của từng phòng ban, không thay thế Workflow Status.
3. Workflow tổng thể
DRAFT
  → QA_RND_REVIEW
       ├─ QA lưu dữ liệu QA
       └─ R&D lưu dữ liệu R&D
       [R&D Complete task chung QA_RND_REVIEW]
  → EXECUTOR_CONSOLIDATION
       ├─ EXECUTOR nhập đơn giá (= duyệt) hoặc Từ chối từng SKU kèm lý do
       [EXECUTOR Complete]
       ├─ ≥ 1 SKU có đơn giá → APPROVED
       └─ Mọi SKU bị từ chối → REJECTED
(Từ 2026-12-08 báo giá không qua ACCOUNTING_REVIEW và DIRECTOR_REVIEW; báo giá đã ở DIRECTOR_REVIEW trước đó vẫn do Giám đốc quyết định. Xem spec-deltas/2026-12-08-executor-consolidation.md.)
3.1 Sau khi APPROVED
APPROVED + NOT_UPDATED
  ├─ Sales cập nhật → SENT_TO_CUSTOMER
  │                    ├─ → WON
  │                    └─ → LOST
  ├─ Sales cập nhật trực tiếp → WON
  └─ Sales cập nhật trực tiếp → LOST
3.2 Re-submit
REJECTED hoặc LOST
  → Sales khởi tạo re-submit
  → Chuẩn bị dữ liệu trong DRAFT của cycle RE_SUBMIT
  → Sales nhập lý do và submit
  → QA_RND_REVIEW
  → chạy lại toàn bộ workflow với SLA RE_SUBMIT
4. Workflow Status chính thức
Code
Label UI
Entry condition
Được sửa bởi
Exit
DRAFT
Bản nháp
Quotation mới hoặc cycle re-submit đang được Sales chuẩn bị.
Sales Owner
Submit. Chỉ Admin hủy.
QA_RND_REVIEW
QA và R&D đang xử lý
Sales submit hợp lệ; tạo 1 task chung QA_RND_REVIEW (IN_PROGRESS ngay lúc submit).
QA/R&D: phần của role, không phụ thuộc trạng thái task
R&D Complete task chung → EXECUTOR_CONSOLIDATION.
EXECUTOR_CONSOLIDATION
Trưởng phòng Kế hoạch tổng hợp
R&D hoàn thành task chung QA_RND_REVIEW; task tổng hợp tạo IN_PROGRESS.
EXECUTOR: phạm vi task
Complete → APPROVED (≥ 1 SKU có đơn giá) hoặc REJECTED (mọi SKU bị từ chối).
ACCOUNTING_REVIEW
Kế toán đang xử lý
EXECUTOR tổng hợp hoàn thành.
ACCOUNTING: phạm vi task
Complete → DIRECTOR_REVIEW.
DIRECTOR_REVIEW
Chờ Giám đốc phê duyệt
Kế toán hoàn thành.
DIRECTOR: ghi chú/quyết định
Approve → APPROVED; Reject → REJECTED.
APPROVED
Đã phê duyệt
Giám đốc phê duyệt.
Sales Owner: outcome
Workflow nội bộ kết thúc.
REJECTED
Đã từ chối
Giám đốc từ chối với lý do.
Sales Owner: khởi tạo re-submit
Cycle kết thúc; có thể re-submit.
CANCELLED
Đã hủy
Admin hủy từ mọi trạng thái khác cancelled.
Không
Trạng thái kết thúc.

Quy tắc re-submit để giữ mô hình đơn giản: khi Sales chọn Re-submit, hệ thống tạo workflow cycle mới loại RE_SUBMIT ở DRAFT. Cycle cũ vẫn APPROVED/REJECTED trong lịch sử; quotation identity không thay đổi.

5. Task Status và hành động chung
Task Status
Label UI
Ý nghĩa
PENDING
Chờ xử lý
Task đã được giao và SLA đã chạy; người dùng chưa bấm Bắt đầu xử lý.
IN_PROGRESS
Đang xử lý
Người dùng đã bấm Bắt đầu xử lý; SLA vẫn tiếp tục.
COMPLETED
Đã hoàn thành
Task đã qua validation; SLA cycle kết thúc; task không được sửa lại trực tiếp.

5.1 Transition task hợp lệ
Từ
Action
Đến
Điều kiện
PENDING
Bắt đầu xử lý
IN_PROGRESS
Actor đúng role; task đang active.
PENDING
Hoàn thành
COMPLETED
Actor đúng role; pass toàn bộ validation.
IN_PROGRESS
Hoàn thành
COMPLETED
Actor đúng role; pass toàn bộ validation.

IN_PROGRESS là tùy chọn.
Bắt đầu xử lý không reset, pause hoặc gia hạn SLA.
Task COMPLETED không mở lại trong cùng cycle.
MVP không có Return, Reject ở cấp task, Reopen hoặc Request More Information.
6. Transition Matrix của Workflow
ID
Từ trạng thái
Action/Event
Actor
Điều kiện chính
Đến trạng thái
TR-01
Không có
Tạo quotation
SALES
Customer/Contact hợp lệ trong data scope.
DRAFT
TR-02
DRAFT
Lưu nháp
Sales Owner
Không yêu cầu form hoàn chỉnh.
DRAFT
TR-03
Mọi trạng thái trừ CANCELLED
Hủy
ADMIN
Không phụ thuộc bước workflow.
CANCELLED
TR-04
DRAFT
Submit
Sales Owner
Pass field validation; nếu RE_SUBMIT phải có lý do.
QA_RND_REVIEW
TR-07
QA_RND_REVIEW
QA lưu dữ liệu QA
QA
Lưu được khi workflow ở QA_RND_REVIEW, không phụ thuộc task. QA không upload file, không Complete task.
Giữ QA_RND_REVIEW
TR-08
QA_RND_REVIEW
R&D hoàn thành task chung QA_RND_REVIEW
R&D
R&D fields + >=1 attachment R&D; dữ liệu QA đầy đủ (tạm thời, đến khi có luồng R&D submit).
EXECUTOR_CONSOLIDATION
TR-09
QA_RND_REVIEW
Chuyển bước
Hệ thống
Task chung QA_RND_REVIEW = COMPLETED (cùng transaction với TR-08).
EXECUTOR_CONSOLIDATION
TR-10
EXECUTOR_CONSOLIDATION
Hoàn thành
EXECUTOR
Mỗi SKU có đơn giá > 0 hoặc bị từ chối kèm lý do; VAT 0–100. Không yêu cầu file.
APPROVED (≥ 1 SKU có đơn giá) / REJECTED (mọi SKU bị từ chối)
TR-11
ACCOUNTING_REVIEW
Hoàn thành
ACCOUNTING
Giá trị cuối cùng hợp lệ.
DIRECTOR_REVIEW
TR-12
DIRECTOR_REVIEW
Phê duyệt
DIRECTOR
Ghi chú tùy chọn.
APPROVED
TR-13
DIRECTOR_REVIEW
Từ chối
DIRECTOR
Lý do từ chối bắt buộc.
REJECTED
TR-14
APPROVED
Đã gửi khách hàng
Sales Owner
Outcome hiện tại NOT_UPDATED.
APPROVED + SENT_TO_CUSTOMER
TR-15
APPROVED
Thành công
Sales Owner
Outcome NOT_UPDATED hoặc SENT_TO_CUSTOMER.
APPROVED + WON
TR-16
APPROVED
Thất bại
Sales Owner
Outcome NOT_UPDATED hoặc SENT_TO_CUSTOMER.
APPROVED + LOST
TR-17
REJECTED
Khởi tạo Re-submit
Sales Owner
Quotation thuộc Sales; nhập/sẽ nhập lý do trước Submit.
Cycle mới DRAFT/RE_SUBMIT
TR-18
APPROVED + LOST
Khởi tạo Re-submit
Sales Owner
Outcome hiện tại LOST.
Cycle mới DRAFT/RE_SUBMIT

7. Điều kiện và validation theo bước
7.1 Sales Submit
Chỉ Sales Owner.
Quotation/current cycle phải ở DRAFT.
Customer đang hoạt động, có quan hệ với Sales, và có ít nhất một người liên hệ chính đang dùng.
Contact được chọn phải đang dùng và thuộc khách đó. Cá nhân không dùng thông tin khách thay cho người liên hệ.
Các trường carton bắt buộc phải hợp lệ.
Cycle RE_SUBMIT bắt buộc có lý do re-submit.
Backend tái kiểm tra toàn bộ điều kiện và chống submit lặp.
7.2 Bỏ tiếp nhận
Không có bước EXECUTOR tiếp nhận. Submit tạo một task chung QA_RND_REVIEW cho QA và R&D, ở IN_PROGRESS, SLA bắt đầu lúc gửi.
7.3 Dữ liệu QA (kiểm mỗi lần QA Lưu và khi R&D Complete task chung)
Validation
Quy tắc
Quyền
Chỉ role QA lưu (PUT theo dòng), chỉ khi báo giá ở QA_RND_REVIEW (409 ở trạng thái khác). R&D, ADMIN và role khác 403; không token 401. QA không Hoàn thành, không Submit, không upload.
Bục, Nén
Bắt buộc, không để trống.
Chống thấm
Bắt buộc, một trong 4 giá trị như Sales. Khác «Không chống thấm» thì TC chống thấm bắt buộc và > 0; «Không chống thấm» thì TC để trống.
Kết cấu giấy
1–5 kết cấu. Mỗi kết cấu: lớp 1..N (N = số lớp của dòng Sales) có cả loại giấy và định lượng; lớp N+1..7 để trống.
Trọng lượng, Nén cạnh, Góc trượt, Ghi chú
Tùy chọn.
Kết quả
Sai bất kỳ luật nào → 400 VALIDATION_ERROR nêu dòng, field, kết cấu, lớp; không ghi gì. Complete dùng cùng hàm kiểm (tạm thời, đến khi có R&D submit).
Attachment
Không yêu cầu. QA không upload file; presign và xác nhận file section qa trả 403 với mọi role.

7.4 R&D Complete task chung QA_RND_REVIEW
Validation
Quy tắc
Chi phí bản in
Bắt buộc; số >= 0; mặc định 0 VNĐ.
Chi phí khuôn
Bắt buộc; số >= 0; mặc định 0 VNĐ.
Ngày đặt bản in dự kiến
Bắt buộc; mặc định ngày hiện tại.
Ngày đặt khuôn bế dự kiến
Bắt buộc; mặc định ngày hiện tại.
Attachment
Ít nhất 1 file do R&D upload trong đúng task/cycle.

7.5 EXECUTOR tổng hợp (QUO-08, cập nhật 2026-12-08)
Validation
Quy tắc
Lưu
Không kiểm luật nghiệp vụ, chỉ kiểu dữ liệu và độ dài. Nút Lưu chỉ bật khi form có thay đổi.
Đơn giá cho 1 thùng (theo SKU)
Nhập đơn giá là duyệt SKU. Khi Hoàn thành: bắt buộc và > 0 với SKU không bị từ chối; VNĐ; hệ thống không tự tính.
Từ chối SKU
EXECUTOR bấm «Từ chối» trên SKU; lý do bắt buộc khi Hoàn thành, nhiều dòng, tối đa 4000 ký tự; SKU bị từ chối không có đơn giá. «Bỏ từ chối» đưa SKU về nhập giá.
Chi phí bản in/khuôn
Read-only, lấy từ R&D theo SKU.
Thuế VAT (%)
Mặc định 10; khi Hoàn thành phải từ 0 đến 100.
Điều khoản thanh toán, Điều kiện giao hàng
Tùy chọn, tối đa 500 ký tự.
Ghi chú tổng hợp
Tùy chọn, tối đa 4000 ký tự.
Giá trị báo giá cuối
Không còn. Báo giá chỉ có đơn giá theo từng SKU.
Attachment
Không yêu cầu.
Kết quả Complete
Nút Hoàn thành chỉ bật khi form hợp lệ. ≥ 1 SKU có đơn giá → APPROVED (Sales cập nhật kết quả); mọi SKU bị từ chối → REJECTED.

7.6 Kế toán Complete
Validation
Quy tắc
Điều kiện thanh toán
Tùy chọn.
VAT
Tùy chọn; mặc định 10%; Kế toán được chỉnh.
Chi phí/điều chỉnh tài chính
Tùy chọn; không có công thức tự động.
Giá trị cuối cùng
Bắt buộc; Kế toán tự tính và nhập; VNĐ.
Ghi chú/Attachment
Tùy chọn.

7.7 Giám đốc
Approve: ghi chú tùy chọn; hoàn thành workflow cycle ở APPROVED.
Reject: lý do bắt buộc; hoàn thành workflow cycle ở REJECTED.
Không có quyền điều chỉnh giá trong MVP.
Approve/Reject phải idempotent: một task đã xử lý không được quyết định lần hai.
8. Business Outcome State Machine
Current Outcome
Action
Actor
Next Outcome
Cho phép re-submit
NOT_UPDATED
Đã gửi khách hàng
Sales Owner
SENT_TO_CUSTOMER
Không
NOT_UPDATED
Thành công
Sales Owner
WON
Không
NOT_UPDATED
Thất bại
Sales Owner
LOST
Có
SENT_TO_CUSTOMER
Thành công
Sales Owner
WON
Không
SENT_TO_CUSTOMER
Thất bại
Sales Owner
LOST
Có
WON
Không có transition MVP
-
WON
Không
LOST
Khởi tạo Re-submit
Sales Owner
Cycle mới; outcome cycle mới NOT_UPDATED
Có

Chỉ áp dụng khi workflow nội bộ đã APPROVED.
Sales có đường tắt từ NOT_UPDATED sang WON hoặc LOST.
Khi re-submit từ LOST, outcome LOST của cycle cũ vẫn giữ trong history; cycle mới bắt đầu với NOT_UPDATED sau khi được submit.
MVP không cho sửa ngược WON thành LOST hoặc LOST thành WON. Nếu cần sửa sai, phải là yêu cầu mới có audit rõ ràng.
9. Workflow Cycle và Re-submit
Thuộc tính
NEW
RE_SUBMIT
Điều kiện tạo
Quotation mới được Sales submit lần đầu.
Quotation REJECTED hoặc outcome LOST.
Lý do
Không bắt buộc.
Bắt buộc.
Điểm bắt đầu xử lý
QA_RND_REVIEW.
QA_RND_REVIEW.
Workflow
Đầy đủ toàn bộ bước.
Đầy đủ toàn bộ bước.
SLA
Cấu hình New.
Cấu hình Re-submit.
Quotation identity
Tạo mới.
Giữ nguyên.
Task/SLA cũ
Không có.
Không kế thừa; giữ trong history.
Revision
Tạo lịch sử bình thường.
Tạo revision/cycle mới; dữ liệu cũ không bị ghi đè.

9.1 Chuỗi re-submit
Sales chọn Re-submit từ REJECTED hoặc LOST.
Hệ thống tạo cycle mới loại RE_SUBMIT ở DRAFT và liên kết cycle trước.
Sales nhập lý do bắt buộc và có thể sửa dữ liệu đầu vào.
Sales submit; backend validate và khóa dữ liệu Sales trong khi workflow chạy.
Hệ thống tạo task chung QA_RND_REVIEW cùng SLA Re-submit.
Toàn bộ workflow chạy lại; lịch sử hiển thị theo cycle.
10. SLA Specification
Công đoạn/Task
NEW
RE_SUBMIT
Bắt đầu
Kết thúc
QA_RND_REVIEW (task chung QA + R&D)
5 giờ
2 giờ
Sales submit và task được tạo.
R&D Complete task chung.
EXECUTOR_CONSOLIDATION
2 giờ
2 giờ
R&D Complete task chung QA_RND_REVIEW; task được tạo (IN_PROGRESS).
EXECUTOR Complete.
ACCOUNTING_REVIEW
4 giờ
2 giờ
EXECUTOR tổng hợp Complete.
Kế toán Complete.
DIRECTOR_REVIEW
4 giờ
2 giờ
Kế toán Complete.
Giám đốc Approve hoặc Reject.

10.1 Công thức thời gian
deadlineAt = startedAt + configuredDurationHours
elapsed = now - startedAt
progressRatio = elapsed / configuredDuration
Alert state
Điều kiện
Label UI
Màu
NORMAL
progressRatio <= 0.5 hoặc task đã COMPLETED
Trong hạn
Mặc định
WARNING
0.5 < progressRatio < 1 và task chưa COMPLETED
Gần đến hạn
Cam
OVERDUE
progressRatio >= 1 và task chưa COMPLETED
Quá hạn
Đỏ

Tính theo thời gian liên tục 24/7, gồm ngoài giờ và cuối tuần.
Không có SLA tổng thể của quotation.
Bắt đầu xử lý không ảnh hưởng startedAt hoặc deadlineAt.
Khi task Complete, lưu completedAt và actualDuration; alert không tiếp tục tăng.
Thay đổi cấu hình SLA không hồi tố task đang chạy.
10.2 Hiển thị Cảnh báo SLA
Mã báo giá; badge SLA; deadline; thời gian còn lại/quá hạn.
Nền nhạt ở hàng danh sách và thanh/viền trạng thái ở trang chi tiết.
Không đổi toàn bộ text thành cam/đỏ.
Màu phải đi kèm text/badge/icon để đáp ứng accessibility.
Dashboard chỉ hiển thị số cam/đỏ nếu count lớn hơn 0.
11. Quy tắc tạo task
Event
Task được tạo
Task active song song
Workflow Status
Sales Submit
QA_RND_REVIEW (task chung, IN_PROGRESS)
Không, 1 task
QA_RND_REVIEW
QA lưu dữ liệu QA
Không tạo task mới
Task chung còn active
QA_RND_REVIEW
R&D Complete task chung QA_RND_REVIEW
EXECUTOR_CONSOLIDATION
Không
EXECUTOR_CONSOLIDATION
EXECUTOR consolidation Complete
APPROVED/REJECTED
Không
ACCOUNTING_REVIEW
ACCOUNTING Complete
DIRECTOR_REVIEW
Không
DIRECTOR_REVIEW
DIRECTOR Approve/Reject
Không
Không
APPROVED/REJECTED

Complete task chung QA_RND_REVIEW và chuyển sang EXECUTOR_CONSOLIDATION phải atomic ở backend; Complete lặp không tạo trùng task EXECUTOR_CONSOLIDATION.

12. Quyền transition theo role
Action
SALES
EXECUTOR
QA
R&D
Kế toán
Giám đốc
Admin
Create/Edit/Cancel Draft
Owner
Không
Không
Không
Không
Không
Không
Submit/Re-submit
Owner
Không
Không
Không
Không
Không
Không
Start/Complete intake đã bỏ
Không
Không
Không
Không
Không
Không
Không
Start/Complete QA (đã bỏ: QA chỉ lưu dữ liệu QA)
Không
Không
Không
Không
Không
Không
Không
Start/Complete task chung QA_RND_REVIEW
Không
Không
Không
Có
Không
Không
Không
Start/Complete consolidation
Không
Có
Không
Không
Không
Không
Không
Start/Complete Accounting
Không
Không
Không
Không
Có
Không
Không
Approve/Reject
Không
Không
Không
Không
Không
Có
Không
Sent/Won/Lost
Owner
Không
Không
Không
Không
Không
Không
Xem toàn bộ quotation
Không
Có
Có
Có
Có
Có
Có

Admin có quyền xem và quản trị cấu hình/account, nhưng không mặc nhiên thực hiện transition nghiệp vụ thay role khác.
13. Transition không hợp lệ cần chặn
Tình huống
Kết quả mong đợi
Sales khác mở quotation không thuộc mình
Trả về không có quyền/không tìm thấy theo chính sách API; không lộ dữ liệu.
Sales sửa quotation sau Submit
Chặn ở UI và backend.
Sales Cancel sau Submit
Chặn.
QA hoặc R&D Reject
Chặn; chỉ Giám đốc được Reject.
QA gọi Complete task chung
Chặn (403); chỉ R&D Complete task chung QA_RND_REVIEW.
R&D Complete thiếu field/ngày/attachment
Chặn.
EXECUTOR tổng hợp Complete thiếu đơn giá/attachment
Chặn.
Kế toán Complete thiếu giá trị cuối cùng
Chặn.
Giám đốc Reject thiếu lý do
Chặn.
Complete task đã COMPLETED
Không thực hiện lần hai; trả kết quả idempotent hoặc conflict.
Re-submit từ APPROVED+NOT_UPDATED/SENT/WON
Chặn; chỉ REJECTED hoặc LOST.
Cập nhật outcome trước APPROVED
Chặn.
Outcome WON/LOST bị đổi ngược trong MVP
Chặn.
Admin gọi API Complete/Approve/Reject
Chặn dù Admin xem được dữ liệu.
Cấu hình SLA sửa deadline task đang chạy
Không hồi tố; task giữ snapshot SLA ban đầu.

14. Audit và dữ liệu lịch sử bắt buộc
Mỗi transition lưu quotationId, workflowCycleId, taskId nếu có, fromStatus, toStatus, action, actorUserId, actorRole, timestamp và ghi chú/lý do.
Mỗi task lưu createdAt, startedAt nếu có, completedAt, assignedRole và người thực hiện.
Mỗi SLA cycle lưu duration snapshot, startedAt, deadlineAt, completedAt, actualDuration và trạng thái overdue tại thời điểm hoàn thành.
Approve lưu ghi chú tùy chọn; Reject lưu lý do bắt buộc.
Outcome update và re-submit reason được lưu riêng.
Hibernate Envers quản lý revision dữ liệu; workflow/task/SLA events vẫn cần mô hình lịch sử đủ để truy vấn nghiệp vụ.
15. Hành vi UI theo trạng thái
Workflow Status
Action chính hiển thị
View mặc định
DRAFT
Sales Owner: Lưu nháp, Submit, Xóa. Admin: Hủy. Nếu clone/re-submit hiển thị nguồn/lý do.
Form Sales có thể sửa khi đúng owner.
QA_RND_REVIEW
QA: Lưu. R&D: Lưu, Hoàn thành (khi form QA và R&D hợp lệ). Một task chung.
Hai section/tabs; role chỉ sửa section của mình.
EXECUTOR_CONSOLIDATION
Bắt đầu xử lý, Hoàn thành; carousel tương tự.
Kết quả QA/R&D read-only + form tổng hợp.
ACCOUNTING_REVIEW
Bắt đầu xử lý, Hoàn thành.
Dữ liệu trước read-only + form Kế toán.
DIRECTOR_REVIEW
Phê duyệt, Từ chối.
Tổng hợp toàn bộ thông tin; dialog lý do khi Reject.
APPROVED
Sales: Đã gửi KH, Thành công, Thất bại tùy outcome.
Bản đã phê duyệt + outcome panel.
REJECTED
Sales: Re-submit.
Lý do từ chối + lịch sử cycle.
CANCELLED
Không có action nghiệp vụ.
Read-only.

16. Quy tắc backend và tính nhất quán
Backend là nguồn quyết định state transition; frontend chỉ hỗ trợ trải nghiệm và validation sớm.
Mỗi command phải kiểm tra current status, role và data scope tại thời điểm xử lý.
Header báo giá không có cột `version`. Hai lần lưu nháp ghi đè theo lệnh tới sau. Mọi lệnh đổi trạng thái vẫn kiểm tra `workflow_status` hiện tại. Task không dùng cột `version` của header.
Complete/Approve/Reject cần idempotency hoặc kiểm tra trạng thái để tránh tạo task tiếp theo hai lần.
Complete task chung QA_RND_REVIEW phải atomic và chỉ tạo một task EXECUTOR tổng hợp.
SLA duration được snapshot khi task tạo để lịch sử không đổi khi Admin sửa cấu hình.
Mọi lỗi transition trả mã lỗi nghiệp vụ và message tiếng Việt đủ rõ cho UI.
17. Kịch bản kiểm thử State Machine tối thiểu
ID
Kịch bản
Kết quả cần xác nhận
SM-01
Luồng New thành công
DRAFT→...→APPROVED→SENT_TO_CUSTOMER→WON.
SM-02
Approve rồi Won trực tiếp
APPROVED+NOT_UPDATED→WON.
SM-03
Reject và re-submit
DIRECTOR_REVIEW→REJECTED→cycle RE_SUBMIT DRAFT→full workflow.
SM-04
Lost và re-submit
APPROVED→LOST→cycle RE_SUBMIT DRAFT→full workflow.
SM-05
QA lưu dữ liệu QA
Workflow giữ QA_RND_REVIEW; task chung không đổi trạng thái.
SM-06
R&D Complete khi dữ liệu QA chưa đủ
Bị chặn (tạm thời); workflow giữ QA_RND_REVIEW.
SM-07
Complete trực tiếp
PENDING→COMPLETED hợp lệ mà không qua IN_PROGRESS.
SM-08
Thiếu attachment
R&D/EXECUTOR tổng hợp bị chặn Complete (QA không có attachment bắt buộc).
SM-09
SLA warning/overdue
Task chuyển NORMAL→WARNING→OVERDUE theo thời gian.
SM-10
Complete lặp task chung
Hai Complete gần đồng thời chỉ tạo một task tổng hợp.
SM-11
Sai role/data scope
Action bị chặn ở backend.
SM-12
Double submit/double approve
Không tạo cycle/task hoặc quyết định trùng.
SM-13
Sửa SLA Admin
Task đang chạy giữ deadline cũ; task mới dùng cấu hình mới.
SM-14
Sales khác truy cập
Không xem hoặc thao tác quotation của Sales Owner khác.

18. Baseline và chi tiết còn mở
18.1 Đã chốt
Workflow tuyến tính; một task chung QA_RND_REVIEW cho QA và R&D (R&D Complete).
Status, actor, action, validation, outcome và điều kiện re-submit.
SLA từng công đoạn cho New/Re-submit; 24/7; alert cam/đỏ.
Không Return/Reopen/Pause; Complete trực tiếp được phép.
Sales Owner 1-1 với quotation. Admin xem mọi báo giá kể cả nháp, không sửa và không xóa; chỉ Admin hủy, mọi trạng thái trừ cancelled.
18.2 Còn mở nhưng không đổi state machine
Format mã quotation/cycle/revision.
Mã lỗi nghiệp vụ/API cụ thể.
Ngưỡng và trọng số similar quotation.
Cơ chế lưu file vật lý và preview.
UI chi tiết của timeline và audit revision.
