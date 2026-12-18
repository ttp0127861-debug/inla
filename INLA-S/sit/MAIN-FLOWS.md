# SIT — Danh sách chức năng và main flow cần phủ

> Rule (CLAUDE.md, «Chiến lược test»): mọi chức năng có ít nhất một happy case / main flow ở SIT. File này liệt kê chức năng, main flow kiểm được trên UI, và đối chiếu với SIT **theo trạng thái ngày 2026-12-09** (SIT đang được dọn; mã case có thể đổi, tra lại bằng tên mã trong `sit/tests/**`). Thêm chức năng mới thì cập nhật file này.
>
> Nguồn danh sách: `document/Screen_Inventory_...`, `Role_Permission_Matrix_...`, `document/ui/**`, `frontend/src/App.tsx`, `frontend/src/auth/routeAccess.ts`, `frontend/docs/screen-map.md`, `backend/*/openapi.yaml`, spec-delta 2026-12-08/09.
>
> Quy ước: «Có» = main flow chạy trên UI và có assert kết quả; «Một phần» = phủ một nhánh hoặc chỉ gián tiếp; «Thiếu» = chưa có case SIT. Case ở `it/tests/**` (chỉ API) **không** tính là phủ SIT. `ux/capture.spec.ts` chỉ chụp ảnh, không assert, **không tính**. Đường dẫn case tính từ `INLA-S/sit/tests/`.

## 1. Bảng chức năng

### Nhóm A. Đăng nhập, phiên, hồ sơ

| Mã | Chức năng | Role | Main flow (UI) | Case SIT hiện phủ | Trạng thái | Ghi chú dữ liệu / quota nếu thiếu |
|---|---|---|---|---|---|---|
| F-01 | Đăng nhập (AUTH-01) | Mọi role | 1. Nhập email + mật khẩu, bấm Đăng nhập. 2. Vào đúng dashboard của role. | Ngầm: `lib/global-setup.ts` + `lib/login.ts` đăng nhập 8 role và assert URL `/dashboard…`. `i-ui-abnormal.spec.ts` I1 (chưa đăng nhập vào màn Sales → về trang đăng nhập). Chưa có case riêng cho đăng nhập, sai mật khẩu, hay trang đích theo role. | Một phần | Cần 1 case riêng không dùng storageState: đăng nhập từng role (hoặc 2 role đại diện) và kiểm dashboard đúng route (`homeByGroup`). Không tốn quota. |
| F-02 | Quên và đặt lại mật khẩu (AUTH-02/03) | Khách | 1. `/forgot` nhập email → gửi. 2. `/reset` nhập mã + mật khẩu mới. | Không | Thiếu | Cần xác nhận: bước 2 cần mã Cognito gửi qua email, SIT khó nhận mã. Có thể chỉ kiểm bước 1 (thông báo đã gửi) với tài khoản test; không đổi mật khẩu dùng chung `SIT_USER_PWD`. |
| F-03 | Đăng xuất / phiên hết hạn / treo phiên (AUTH-05, `IdleSessionMonitor`) | Mọi role | 1. Bấm Đăng xuất → về `/`. 2. Phiên hết hạn → `/session-expired` hoặc về đăng nhập. | `i-ui-abnormal.spec.ts` I2 (API 401 khi Lưu nháp → đăng xuất, về đăng nhập). Chưa có đăng xuất chủ động; chưa có hết hạn do idle. | Một phần | Case đăng xuất chủ động: 1 role, không tốn quota. Idle timeout: cần xác nhận thời lượng cấu hình, có thể chỉ để UT. |
| F-04 | Hồ sơ cá nhân (AUTH-04, `/profile`) | Mọi role | 1. Mở Hồ sơ từ header. 2. Thấy tên, email, role đúng tài khoản. | Không | Thiếu | Không tốn quota. Đọc từ tài khoản test sẵn có. |

### Nhóm B. Dashboard theo role

| Mã | Chức năng | Role | Main flow | Case SIT hiện phủ | Trạng thái | Ghi chú |
|---|---|---|---|---|---|---|
| F-05 | Dashboard Sales (DASH-01) | SALES | 1. Vào `/dashboard`: KPI + danh sách báo giá của mình. 2. Bấm mã báo giá mở đúng tab; nháp mở `/edit`. | Gián tiếp: `sale-submit/a-create-ui.spec.ts` SS-A8 (dashboard có dòng báo giá sau khi gửi); `f-delete.spec.ts` F1 (xóa nháp từ dashboard); nhiều case assert về `/dashboard` sau Lưu nháp. Chưa assert KPI, danh sách, mở báo giá từ dashboard. | Một phần | Dùng báo giá đã có từ fixture; không tốn quota thêm. |
| F-06 | Dashboard QA / R&D / EXECUTOR (DASH-02..04, hộp công việc theo role) | QA, R&D, EXECUTOR | 1. Vào dashboard role: bảng công việc đang mở (task chung). 2. Bấm dòng → mở đúng tab xử lý. | Không (các case QA/R&D/EXEC mở thẳng URL báo giá; EXEC-E3 và RND-E11 chỉ kiểm «về danh sách» sau Hoàn thành) | Thiếu | Cần ≥ 1 báo giá đang `qa_rnd_review` và 1 `executor_consolidation` (tạo bằng `lib/rnd.ts`/`lib/executor.ts`, đã có). Gộp vào báo giá dùng cho F-22/F-24. |
| F-07 | Dashboard Giám đốc và Kế toán (DASH-05/06; `/dashboard/accounting` dùng chung màn EXECUTOR, cần xác nhận) | DIRECTOR, ACCOUNTING | 1. Vào dashboard: danh sách mọi báo giá (trừ nháp) kèm task mới nhất. 2. Mở một báo giá ở chế độ chỉ xem. | Không | Thiếu | Không tốn quota. Đọc dữ liệu có sẵn; chỉ assert có ≥ 1 dòng và link mở được. |
| F-08 | Dashboard Admin (DASH-07) | ADMIN | 1. Vào `/dashboard/admin`: số liệu người dùng, khách hàng, báo giá. 2. Liên kết nhanh sang `/admin`, `/customers`. | Không | Thiếu | Không tốn quota. |

### Nhóm C. Danh sách và vòng đời nháp (Sales)

| Mã | Chức năng | Role | Main flow | Case SIT hiện phủ | Trạng thái | Ghi chú |
|---|---|---|---|---|---|---|
| F-09 | Danh sách báo giá + lọc (QUO-01, `/quotations`) | Mọi role xem; sidebar chỉ ADMIN | 1. Mở danh sách, thấy bảng, phân trang/cuộn. 2. Lọc theo trạng thái / khách / từ khóa → danh sách đổi. 3. Bấm mã → mở tab đúng. | Không có case chính. Chỉ dùng phụ: `g-roles.spec.ts` G-* (nháp không hiện ở danh sách, thuộc kiểm quyền). | Thiếu | Dùng dữ liệu sẵn của dev; không tốn quota. Lọc: chọn bộ lọc có kết quả chắc chắn (trạng thái `qa_rnd_review` từ fixture). |
| F-10 | Tạo báo giá + Lưu nháp (QUO-02) | SALES | 1. Chọn khách, điền dòng sản phẩm, chọn file. 2. Lưu nháp → toast, về dashboard, dữ liệu và file đã lưu. | `a-create.spec.ts` A2 (main flow), A4, A10; `c-files-errors.spec.ts` C7; `v-form-validation-ui.spec.ts` V1 (thuộc validation, nên là UT) | Có | Tốn 1 mã/lần; hiện đã dùng, không cần thêm. |
| F-11 | Sửa nháp + Lưu nháp (QUO-03) | SALES chủ | 1. Mở `/edit`, sửa header/dòng, thêm/xóa file. 2. Lưu → dữ liệu và file khớp. | `b-edit.spec.ts` B1, B3, B4, B5, B6; `c-files-errors.spec.ts` C1 (tải file) | Có | — |
| F-12 | Xóa nháp (QUO-01) | SALES chủ | 1. Bấm Xóa ở dòng nháp → xác nhận. 2. Nháp mất, file dọn. | `f-delete.spec.ts` F1 (main flow), F4 (hủy xác nhận); F2/F3 là kiểm quyền | Có | — |
| F-13 | Lưu & xử lý khi tạo mới (gửi QA/R&D) | SALES | 1. Điền đủ dữ liệu. 2. Lưu & xử lý → sang màn xem, trạng thái `qa_rnd_review`. | `sale-submit/a-create-ui.spec.ts` SS-A1 (main flow), SS-A2, SS-A4, SS-A8 | Có | — |
| F-14 | Lưu & xử lý từ nháp có sẵn | SALES chủ | 1. Mở nháp đủ dữ liệu. 2. Lưu & xử lý → `qa_rnd_review`, REV-01 đúng dữ liệu. | `sale-submit/b-edit-ui.spec.ts` SS-B1, SS-B2, SS-B4, SS-B5, SS-B6 | Có | — |

### Nhóm D. Xem báo giá và các tab

| Mã | Chức năng | Role | Main flow | Case SIT hiện phủ | Trạng thái | Ghi chú |
|---|---|---|---|---|---|---|
| F-15 | Xem báo giá: header, trạng thái workflow, tab Yêu cầu Sales (QUO-04/05) | Mọi role (nháp chỉ Sales chủ) | 1. Mở `/quotations/{code}`. 2. Thấy header, badge trạng thái, dòng SKU mở được, tóm tắt. | `e-bm02-regression.spec.ts` E3, E4, E5; `sale-submit/d-handoff.spec.ts` SS-D2, SS-D3 | Có | — |
| F-16 | Tab Tệp đính kèm (QUO-11) | Mọi role xem; tải lên theo role/section | 1. Mở `/files`: danh sách theo section, tải về một tệp. 2. Upload (role có quyền) → xuất hiện. | Gián tiếp: `c-files-errors.spec.ts` C1 (tải file ở màn sửa/xem), `executor/f-files.spec.ts` EXEC-F4, `rnd/e-ui.spec.ts` RND-E10. Chưa case nào mở tab `/files`. | Một phần | Dùng báo giá có sẵn file từ fixture (S3 thật). Cần xác nhận phạm vi tab `/files` so với khối tệp trong từng tab. |
| F-17 | Tab Lịch sử / timeline (QUO-12) | Mọi role xem | 1. Mở `/history`. 2. Thấy các mốc: tạo, gửi, hoàn thành task đúng thứ tự. | Không | Thiếu | Dùng báo giá đã qua nhiều bước từ fixture (gộp với F-24/F-26). Không tốn quota thêm. |
| F-18 | Danh sách revision và snapshot chỉ đọc (HIS-02, QUO-17) | Mọi role xem | 1. Mở `/revisions`: có REV-01. 2. Bấm vào → snapshot đúng dữ liệu lúc gửi, không sửa được. | Không (SS-B2/SS-B6 chỉ đọc REV-01 qua API, không qua UI) | Thiếu | Báo giá đã gửi (≥ 1 revision) từ fixture; không tốn quota thêm. |
| F-19 | Tab Lịch sử SLA theo task (HIS-04, `/sla`) | Mọi role xem | 1. Mở `/sla`. 2. Thấy task, hạn, trạng thái SLA đúng. | Không | Thiếu | Báo giá có task `qa_rnd_review` và `executor_consolidation` đã xong. Cần xác nhận cột hiển thị (screen-map ghi «chưa có cột người xử lý»). |

### Nhóm E. Xử lý theo công đoạn (QA, R&D, EXECUTOR) và chốt kết quả

| Mã | Chức năng | Role | Main flow | Case SIT hiện phủ | Trạng thái | Ghi chú |
|---|---|---|---|---|---|---|
| F-20 | QA nhập và lưu tiêu chuẩn kỹ thuật (QUO-06) | QA | 1. Mở tab QA, nhập lớp giấy, chống thấm. 2. Lưu → tải lại còn, API khớp. | `qa/d-ui.spec.ts` QA-D3 (main flow), D4 | Có | Case validation (D5, D6, D7) nên chuyển UT theo rule mới. |
| F-21 | R&D nhập dữ liệu SKU và tệp R&D (QUO-07) | R&D | 1. Mở tab, nhập chi phí, sóng, pallet. 2. Lưu; tải/xóa tệp R&D. | `rnd/e-ui.spec.ts` RND-E3, RND-E10 (E2 dirty, E13 in) | Có | — |
| F-22 | R&D Hoàn thành task chung QA/R&D → `executor_consolidation` | R&D (task chung qa_rnd_review) | 1. Đủ dữ liệu + tệp, bấm Hoàn thành. 2. Về danh sách; mở lại chỉ xem; trạng thái sang `executor_consolidation`. | `rnd/e-ui.spec.ts` RND-E11 | Có | Cần xác nhận: QA không có nút Hoàn thành (QA-D1); task chung do R&D hoàn thành. Nếu rule đổi thì thêm case QA. |
| F-23 | EXECUTOR Tổng hợp: nhập đơn giá, lưu (QUO-08) | EXECUTOR | 1. Mở tab Tổng hợp, nhập giá trên hàng SKU. 2. Lưu → API khớp. | `executor/e-ui.spec.ts` EXEC-E1, EXEC-E2 | Có | — |
| F-24 | EXECUTOR Hoàn thành (approved / rejected) | EXECUTOR | 1. Nhập giá (hoặc Từ chối + lý do). 2. Hoàn thành → `approved` / `rejected`, về danh sách. | `executor/e-ui.spec.ts` EXEC-E3 (Từ chối một phần rồi Hoàn thành → `approved`) | Có | Nhánh từ chối toàn bộ → `rejected` chỉ ở IT (`it/tests/executor/d-complete`); cần để SIT dựng fixture `rejected` cho F-27/F-28 (có thể dựng bằng API `lib/executor.ts`). |
| F-25 | Tệp EXECUTOR theo SKU | EXECUTOR | 1. Mở dòng SKU, tải tệp lên. 2. Role khác chỉ xem. | `executor/f-files.spec.ts` EXEC-F4 | Có | — |
| F-26 | Sales chốt kết quả khi `approved`: won/lost + giá bán thực tế / lý do lost (QUO-13, `/closing`) | SALES chủ | 1. Mở tab Kết quả, tick won, nhập giá ≥ đơn giá EXECUTOR (hoặc lost + lý do). 2. Submit + xác nhận → `closed`, badge kết quả, SKU hiện won/lost. | Không | Thiếu | Cần báo giá `approved` của sales chủ (dựng bằng API `lib/executor.ts`, tốn 1 mã). Gộp F-17/F-18/F-19/F-32 vào cùng báo giá (đọc tab sau khi chốt). |
| F-27 | Sales Kết thúc báo giá khi `rejected` (QUO-13) | SALES chủ | 1. Mở tab Kết quả của báo giá `rejected` (thấy lý do từ chối). 2. Kết thúc báo giá + xác nhận → `closed`, kết quả «Chưa có kết quả». | Không | Thiếu | Cần báo giá `rejected` (1 mã, dựng bằng API). Không dùng chung với F-28 vì F-28 cần còn `rejected`. |
| F-52 | In form Sales / QA / R&D ra PDF (2026-12-09, `document/ui/QUO/_shared/print-form.md`) | SALES, QA, R&D (mọi role đọc được báo giá; nút hiện theo trạng thái) | 1. Mở form Sales (`/quotations/{code}`) hoặc tab QA/R&D (`/qa`, hai khối riêng): bấm nút in canh phải ở đầu form. 2. Backend sinh PDF lên S3 (bất đồng bộ), trình duyệt tải file về (`YCBG-`, `TCKT-`, `PASX-{mã}.pdf`), đầu file là `%PDF-`. | `executor/g-print-ui.spec.ts` PRINT-G1 (một báo giá `executor_consolidation`, ba form) | Có | Tốn 1 mã (dựng `executor_consolidation`). Ma trận role × trạng thái × form kiểm ở IT `it/tests/print` và UT. Chưa chạy được trên dev tới khi deploy file-generator, s3, quotation và frontend. |

### Nhóm F. Gửi lại, clone, tương tự

| Mã | Chức năng | Role | Main flow | Case SIT hiện phủ | Trạng thái | Ghi chú |
|---|---|---|---|---|---|---|
| F-28 | Gửi lại: chuẩn bị (prepare) có lý do (QUO-13 theo screen-map, `/quotations/resubmit?source=`) | SALES chủ | 1. Từ báo giá `rejected`, mở màn gửi lại, nhập lý do. 2. Tạo chu kỳ `re_submit` ở `draft`, giữ SKU. | Không (API ở `it/tests/resubmit/a-flow.spec.ts` RES-A) | Thiếu | Cần xác nhận lối vào UI: nút «Báo giá lại» ở tab Kết quả đang `disabled`, title «Sắp có» (`QuoteClosingPage.tsx`, spec-delta 2026-12-08), trong khi API đã làm (commit 07dd791); `QuoteResubmitPage` gọi `prepareResubmit` khi mở, chưa rõ ô lý do. Cần xác nhận trước khi viết case. Cần báo giá `rejected` (1 mã). |
| F-29 | Nháp gửi lại → Lưu & xử lý (`POST /resubmit/submit`) | SALES chủ | 1. Mở nháp re-submit, sửa dữ liệu. 2. Lưu & xử lý → vòng mới, `qa_rnd_review`, revision mới. | Không | Thiếu | Chuỗi cùng F-28 (cùng 1 báo giá, không tốn thêm mã). Cần xác nhận như F-28. |
| F-30 | Hủy nháp gửi lại (Sales chủ) | SALES chủ | 1. Mở nháp gửi lại, bấm Hủy + xác nhận. 2. Trạng thái `cancelled`. | Không | Thiếu | Cần báo giá `rejected` + prepare riêng (1 mã). Nháp NEW không có nút Hủy (409 ở API). Cần xác nhận vị trí nút Hủy trên UI. |
| F-31 | Clone báo giá (QUO-14, icon «Sao chép» ở danh sách; đặc tả làm lại 2026-12-17) | SALES (nháp của mình), ADMIN (báo giá không phải nháp) | 1. Sales: icon ở hàng nháp của mình → xác nhận → `/quotations/<mới>/edit`, nhãn «Sao chép từ» hiện mã nguồn. 2. ADMIN: icon ở hàng không phải nháp → popup chọn bước → Sao chép → chi tiết bản sao. | Đã viết, chưa chạy trên dev: `sale-submit/clone-ui.spec.ts` CLN-S1 (Sales), CLN-S2 (ADMIN, bước `sales_submitted` → `qa_rnd_review`) | Có | Tốn 3 mã (nguồn nháp dựng bằng API, bản sao Sales, bản sao ADMIN); nguồn được gửi ở đầu CLN-S2 để thành non-draft (serial). Các bước `qa_rnd`/`executor` chỉ ở IT. File đính kèm đi theo bước (2026-12-18) kiểm ở IT `resubmit/clone.spec.ts` (API + S3 thật), SIT không lặp lại; popup chỉ có dòng mô tả. Cần deploy backend + frontend clone làm lại; locator popup (radio theo bước) chưa đối chiếu UI thật. |
| F-32 | Báo giá tương tự theo sản phẩm / theo khách (QUO-15/16) | SALES | 1. Từ màn xem (nút «Báo giá tương tự»), mở danh sách. 2. Thấy báo giá khớp, bấm mở được. | Không | Thiếu | Không tốn mã; dùng báo giá fixture có cùng khách/sản phẩm. Cần dữ liệu có ≥ 1 báo giá tương tự. |

### Nhóm G. Công việc và báo cáo

| Mã | Chức năng | Role | Main flow | Case SIT hiện phủ | Trạng thái | Ghi chú |
|---|---|---|---|---|---|---|
| F-33 | Công việc / task inbox (TASK-07, `/tasks`) | SALES, QA, R&D, EXECUTOR | 1. Mở `/tasks`: bảng theo thứ tự SLA (Quá hạn → Gần đến hạn → Trong hạn). 2. Bấm dòng: nháp → `/edit`, task QA/R&D/EXEC → tab xử lý. | Không | Thiếu | Sales: cần ≥ 1 nháp có task `sales_draft` (nháp tạo sau migration 061). QA/R&D/EXEC: báo giá đang chờ (fixture F-06). |
| F-34 | Báo cáo vận hành (RPT-01, `/reports`) | EXECUTOR, DIRECTOR, ACCOUNTING, ADMIN (SALES theo phạm vi cần xác nhận) | 1. Mở báo cáo, kỳ mặc định 30 ngày. 2. Đổi khoảng ngày → biểu đồ + bảng chi tiết cập nhật; bấm mã mở báo giá. | Không | Thiếu | Không tốn quota, dữ liệu dev đọc được. Assert cấu trúc (có tiêu đề, bảng, tổng khớp), không assert số tuyệt đối. |
| F-35 | Báo cáo kết quả kinh doanh (RPT-02, `/reports/business`) | Như trên | 1. Mở trang, thấy KPI + donut. 2. Đổi kỳ → cập nhật. | `executor/e-ui.spec.ts` EXEC-E4 chỉ mở trang với ADMIN và kiểm không còn «Tổng giá trị Won» (thuộc hồi quy, không phải main flow) | Một phần | Như F-34. |
| F-36 | Báo cáo hiệu suất phòng ban (RPT-03, `/reports/departments`) | Như trên | 1. Mở trang, thấy thanh SLA theo phòng. 2. Đổi kỳ. | Không | Thiếu | Như F-34. |
| F-37 | Báo cáo Re-submit (RPT-04, `/reports/resubmit`) | Như trên | 1. Mở trang, KPI + biểu đồ cột. 2. Đổi kỳ. | Không | Thiếu | Như F-34. |

### Nhóm H. Khách hàng

| Mã | Chức năng | Role | Main flow | Case SIT hiện phủ | Trạng thái | Ghi chú |
|---|---|---|---|---|---|---|
| F-38 | Danh sách khách hàng + tìm/lọc (CUS-01) | SALES, ADMIN | 1. Mở `/customers`: bảng, tìm theo tên/mã. 2. Bấm một khách → chi tiết. | Không (SIT chỉ dùng khách làm dữ liệu nền qua API `lib/api/customer.ts`) | Thiếu | Không tốn quota. Sales chỉ thấy khách có quan hệ; ADMIN thấy hết (cần xác nhận). |
| F-39 | Tạo khách hàng (CUS-02) | SALES, ADMIN (cần xác nhận role) | 1. `/customers/new` điền đủ trường + người liên hệ chính. 2. Lưu → chi tiết khách mới. | Không | Thiếu | Tạo dữ liệu thật trên dev, không xóa được (chỉ Ngừng hoạt động): đặt tên theo tag chạy (như `RUN_TAG` bên IT), ngừng hoạt động cuối case (gộp với F-40). Không tốn mã báo giá. |
| F-40 | Sửa khách + Ngừng hoạt động / kích hoạt lại (CUS-03, SHR-08) | SALES, ADMIN | 1. Sửa trường, lưu → chi tiết đổi. 2. Ngừng hoạt động + xác nhận → badge trạng thái đổi; kích hoạt lại. | Không | Thiếu | Chạy trên khách do F-39 tạo, không đụng khách nền của SIT (A6 cần khách 2 liên hệ). |
| F-41 | Chi tiết khách: Tổng quan, Báo giá, Lịch sử thay đổi (CUS-04/08/09) | SALES, ADMIN | 1. Mở các tab. 2. Tab Báo giá liệt kê báo giá của khách, link mở được; Lịch sử có mốc tạo/sửa. | Không | Thiếu | Dùng khách nền SIT (có báo giá sẵn) cho tab Báo giá; khách F-39/F-40 cho Lịch sử. |
| F-42 | Người liên hệ: tạo / sửa / ngừng (CUS-05/06) | SALES, ADMIN | 1. Thêm liên hệ qua modal. 2. Sửa; ngừng hoạt động liên hệ. 3. Đổi người liên hệ chính (cần xác nhận). | Không (`sale-submit` SS-A4 chỉ chọn liên hệ phụ khi tạo báo giá) | Thiếu | Chạy trên khách do F-39 tạo để không phá dữ liệu nền (khách có 2 liên hệ cho A6/SS-A4). |
| F-43 | Gán / gỡ Sales cho khách (CUS-07) | SALES (xem), ADMIN (cần xác nhận ai được gán) | 1. Tab Sales liên quan, chọn Sales qua combobox → Gán. 2. Gỡ → biến khỏi danh sách. | Không | Thiếu | Dùng khách F-39 và tài khoản `sales2` (đã có trong `.accounts`) để gán rồi gỡ. |

### Nhóm I. Người dùng và quản trị (ADMIN)

| Mã | Chức năng | Role | Main flow | Case SIT hiện phủ | Trạng thái | Ghi chú |
|---|---|---|---|---|---|---|
| F-44 | Danh sách người dùng + tìm/lọc (ADM-01, `/admin`) | ADMIN | 1. Mở `/admin`, bảng người dùng, lọc theo role/trạng thái. 2. Bấm vào một dòng → sửa. | Không | Thiếu | Không tốn quota; chỉ đọc. |
| F-45 | Tạo người dùng (ADM-02) | ADMIN | 1. `/admin/users/new`: email, họ tên, role. 2. Lưu → có trong danh sách. | Không | Thiếu | Tạo tài khoản Cognito thật (có thể gửi email mời); dùng email tag `+sit` hoặc miền test, và vô hiệu hóa cuối case (gộp F-46). Cần xác nhận tác dụng phụ lên Cognito dev và cách dọn. |
| F-46 | Sửa, vô hiệu hóa / kích hoạt người dùng (ADM-03) | ADMIN | 1. Sửa họ tên/role → lưu. 2. Vô hiệu hóa → badge đổi; kích hoạt lại. | Không | Thiếu | Chỉ chạy trên user do F-45 tạo, không đụng 8 tài khoản test. |
| F-47 | Reset mật khẩu người dùng (ADM-04) | ADMIN | 1. Mở modal reset cho user. 2. Xác nhận → thông báo thành công. | Không | Thiếu | Chỉ trên user do F-45 tạo; không reset tài khoản dùng chung `SIT_USER_PWD`. |
| F-48 | Thay account cũ (ADM-05, `/admin/users/:username/replace`) | ADMIN | 1. Chọn account cũ → nhập account mới. 2. Xác nhận → account cũ vô hiệu hóa, dữ liệu chuyển. | Không | Thiếu | Cần xác nhận hành vi chi tiết (chuyển dữ liệu nào, có hoàn tác không) trước khi viết case; chỉ dùng user rác do SIT tạo. |

### Nhóm J. Cấu hình SLA và hủy báo giá

| Mã | Chức năng | Role | Main flow | Case SIT hiện phủ | Trạng thái | Ghi chú |
|---|---|---|---|---|---|---|
| F-49 | Cấu hình SLA: xem bảng và sửa (ADM-06/07) | ADMIN | 1. `/admin/sla` thấy 2 công đoạn với giờ từ API. 2. Sửa → lưu phiên bản mới. | `sla/a-config.spec.ts` SLA-A5 (main flow; khôi phục giá trị gốc), SLA-A9 (validation, nên là UT) | Có | Đổi cấu hình dùng chung của dev: chạy riêng project `sla`, đã có khôi phục. |
| F-50 | Lịch sử cấu hình SLA (ADM-08) | ADMIN | 1. Mở modal Lịch sử. 2. Thấy phiên bản mới nhất, người lưu. | `sla/a-config.spec.ts` SLA-A5 (kiểm lịch sử hiện người lưu) | Có | Cần xác nhận SLA-A5 mở modal Lịch sử trên UI (README ghi «lịch sử hiện người lưu»). |
| F-51 | Hủy báo giá của ADMIN (nút «Hủy» ở `QuotationLayout`, `POST /cancel`, SHR-02) | ADMIN (báo giá không phải nháp) | 1. Mở báo giá đang xử lý, bấm Hủy + xác nhận (lý do nếu có). 2. Trạng thái `cancelled`, tab khóa. | Không | Thiếu | Cần báo giá không phải nháp (1 mã, hủy là không hoàn tác): dùng một báo giá `qa_rnd_review` riêng. Cần xác nhận hộp xác nhận có ô lý do không. |

## 2. Tổng hợp

| Trạng thái | Số chức năng | Mã |
|---|---|---|
| Có | 16 | F-10, F-11, F-12, F-13, F-14, F-15, F-20, F-21, F-22, F-23, F-24, F-25, F-31, F-49, F-50, F-52 |
| Một phần | 5 | F-01, F-03, F-05, F-16, F-35 |
| Thiếu | 31 | F-02, F-04, F-06, F-07, F-08, F-09, F-17, F-18, F-19, F-26, F-27, F-28, F-29, F-30, F-32, F-33, F-34, F-36, F-37, F-38, F-39, F-40, F-41, F-42, F-43, F-44, F-45, F-46, F-47, F-48, F-51 |
| **Tổng** | **52** | |

Nhận xét: phần Sales tạo/sửa/nháp/gửi và QA/R&D/EXECUTOR xử lý đã phủ tốt (nhiều case thuộc validation hoặc quyền, nên chuyển UT/IT theo rule mới). Khoảng trống lớn: **chốt kết quả và gửi lại** (nghiệp vụ lõi sau EXECUTOR), **báo cáo**, **khách hàng**, **quản trị người dùng**, **dashboard theo role/hộp công việc**.

## 3. Bảng «Thiếu», ưu tiên theo rủi ro nghiệp vụ (để duyệt trước khi viết SIT mới)

Mức: **P1** = lỗi làm sai kết quả kinh doanh hoặc chặn luồng chính; **P2** = chặn người dùng nhưng có đường vòng, hoặc lỗi hiển thị dữ liệu; **P3** = phụ trợ, dữ liệu nền.

| Ưu tiên | Mã | Chức năng | Lý do rủi ro | Dữ liệu / quota | Cần xác nhận |
|---|---|---|---|---|---|
| P1 | F-26 | Sales chốt `approved` (won/lost) | Quyết định kết quả kinh doanh và giá bán thực tế; luật ≥ đơn giá EXECUTOR. Chưa có SIT nào qua bước này (workflow dừng ở `approved`). | 1 mã (dựng `approved` bằng API) | Không |
| P1 | F-27 | Kết thúc báo giá `rejected` | Điểm cuối của nhánh từ chối; `closed` sai kết quả ảnh hưởng báo cáo. | 1 mã | Không |
| P1 | F-28, F-29 | Gửi lại: prepare có lý do + gửi vòng mới | Nghiệp vụ Re-submit (chu kỳ mới, giữ SKU, đóng task cũ, SLA riêng). Mới có IT. | 1 mã `rejected` dùng chung cho cả F-28/F-29 | **Có**: nút «Báo giá lại» đang `disabled`, lối vào UI thật là gì? |
| P1 | F-33 | Công việc / task inbox | Là màn làm việc hằng ngày của Sales/QA/R&D/EXEC, thứ tự theo SLA. | Dùng fixture của F-06 | Không |
| P1 | F-06 | Dashboard QA/R&D/EXEC | Cửa vào công việc của 3 role xử lý. | Dùng fixture đang chờ | Không |
| P2 | F-09 | Danh sách báo giá + lọc | Điểm vào chính của mọi role. | Không tốn | Không |
| P2 | F-30 | Hủy nháp gửi lại | Nhánh kết thúc của Re-submit. | 1 mã `rejected` + prepare | Có (vị trí nút Hủy) |
| P2 | F-51 | ADMIN hủy báo giá | Hành động không hoàn tác. | 1 mã | Có (ô lý do) |
| P2 | F-17, F-18, F-19 | Lịch sử, revision/snapshot, SLA tab | Truy vết và bằng chứng nghiệp vụ; gộp vào báo giá của F-26 (không tốn thêm). | 0 thêm | Cột SLA (F-19) |
| P2 | F-01, F-03 | Đăng nhập riêng + đăng xuất | Cổng vào hệ thống; hiện chỉ có gián tiếp. | Không tốn | Không |
| P2 | F-34, F-35, F-36, F-37 | Báo cáo RPT-01..04 | Số liệu cho giám đốc; sai số khó phát hiện (assert cấu trúc, không assert giá trị). | Không tốn | SALES có vào được không |
| P2 | F-38, F-39, F-40, F-41, F-42, F-43 | Khách hàng | Nền cho mọi báo giá (khách, liên hệ, quan hệ Sales). | Tạo khách rác, ngừng cuối case | Ai được tạo/gán |
| P2 | F-44, F-45, F-46, F-47 | Quản trị người dùng | Mất khả năng cấp tài khoản = chặn vận hành; có tác dụng phụ trên Cognito. | Tạo user rác | Cách dọn Cognito |
| P3 | F-05 (phần thiếu), F-16 | Dashboard Sales đầy đủ, tab `/files` | Bổ sung nhánh còn thiếu của chức năng đã Một phần. | Không tốn | Phạm vi tab `/files` |
| P3 | F-07, F-08 | Dashboard Giám đốc/Kế toán, Admin | Chỉ đọc. | Không tốn | `/dashboard/accounting` dùng chung màn EXECUTOR? |
| P3 | F-32 | Báo giá tương tự | Tiện ích tạo nhanh. | Không tốn | Không |
| P3 | F-04, F-02, F-48 | Hồ sơ, quên mật khẩu, thay account | Ít dùng / khó tự động hóa. | Không tốn | F-02 (mã Cognito), F-48 (hành vi) |

### Gợi ý gộp để tiết kiệm quota mã báo giá

Mỗi báo giá dựng bằng API (`lib/executor.ts`) rồi đi qua UI:

1. **Báo giá A** (`approved`, sales chủ): F-26 chốt → đọc lại F-17, F-18, F-19, F-16, F-32 trên cùng báo giá; có thể làm nguồn clone (F-31 hiện dùng nguồn riêng, 3 mã).
2. **Báo giá B** (`rejected`): F-28 → F-29 (nhánh gửi lại, cần lối vào UI).
3. **Báo giá C** (`rejected`): F-27 (kết thúc).
4. **Báo giá D** (`rejected` rồi prepare): F-30 (hủy nháp gửi lại).
5. **Báo giá E** (`qa_rnd_review`): F-51 (ADMIN hủy).
6. Báo giá đang chờ sẵn từ các bộ qa/rnd/executor dùng lại cho F-06, F-33.

Tổng ước tính 5–6 mã mới cho nhóm Thiếu (còn xa hạn mức 999 mã/Sales/ngày).

## 4. Điểm cần xác nhận (không tự suy diễn)

- **Lối vào UI của gửi lại (F-28..F-30)**: nút «Báo giá lại» ở `QuoteClosingPage.tsx` đang `disabled` («Sắp có»); `QuoteResubmitPage` gọi `prepareResubmit` ngay khi mở theo `?source=`, chưa thấy ô lý do trên màn đó. Spec-delta 2026-12-08 ghi «bàn sau»; commit `07dd791` (2026-12-09) đã làm API.
- **Mã màn trùng**: `screen-map.md` dùng `QUO-13` cho cả «Chuẩn bị Re-submit» (`/quotations/resubmit`) lẫn «Kết quả — Sales chốt» (`/quotations/:code/closing`); `document/ui/QUO/13` mô tả closing.
- **QA hoàn thành**: không có nút Hoàn thành ở QA (QA-D1); task chung do R&D hoàn thành (RND-E11). Cần xác nhận nếu nghiệp vụ muốn QA cũng xác nhận.
- **`/dashboard/accounting`** render `DashExecutorPage` (screen-map ghi lệch với `screens.md`).
- **Phạm vi role ở báo cáo và khách hàng**: `routeAccess.ts` cho SALES vào `/customers`, nhưng không có `/reports` cho SALES/QA/R&D trong `permittedByGroup` dù tài liệu RPT-01 ghi «mọi role vào được». Lệch tài liệu ↔ code, báo user (không tự chọn bên).
- **Case validation/quyền còn nằm ở SIT** (V1/V2, A8, QA-D5..D7, RND-E4/E5, SLA-A9, các `G-*`, F2/F3, SS-G, SS-D2): theo rule mới nên chuyển UT/IT; ngoài phạm vi file này.
