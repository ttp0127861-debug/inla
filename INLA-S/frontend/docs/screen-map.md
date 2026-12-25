# Screen map (route → entry files)

Chỉ mục tra cứu nhanh cho frontend. **Screen ID** lấy từ `../document/Screen_Inventory_Quotation_Management_MVP.md` (option C — full inventory). `docs/screens.md` chỉ liệt kê một phần; phần chưa có trong `screens.md` vẫn gắn ID inventory và được liệt kê ở cuối file.

Cập nhật map **cùng lúc** khi thêm/đổi/xóa route hoặc page trong `src/App.tsx`.

| Màn (ID — tên) | Route | Page (file → component) | Component chính | lib / api |
|---|---|---|---|---|
| AUTH-01 — Đăng nhập | `/` | `src/pages/auth/AuthPages.tsx` → `LoginPage` | `AuthCard`, `Field`, `Logo` | `src/auth/cognito.ts` |
| AUTH-02 — Quên mật khẩu | `/forgot` | `AuthPages.tsx` → `ForgotPasswordPage` | `AuthCard`, `Field` | `src/auth/cognito.ts` |
| AUTH-03 — Đặt lại mật khẩu | `/reset` | `AuthPages.tsx` → `ResetPasswordPage` | `AuthCard`, `Field` | `src/auth/cognito.ts` |
| AUTH-04 — Hồ sơ cá nhân | `/profile` | `src/pages/dashboard/DashboardPages.tsx` → `ProfilePage` | `Drawer`, `ViewOnlyField` | `src/auth/cognito.ts` |
| AUTH-05 — Phiên hết hạn | `/session-expired` | `AuthPages.tsx` → `SessionExpiredPage` | `AuthCard`, `Button` | `src/auth/cognito.ts` |
| — — Yêu cầu đăng nhập | `/login-required` | `AuthPages.tsx` → `LoginRequiredPage` | `AuthCard`, `Button` | `src/auth/AuthContext.tsx` |
| DASH-01 — Dashboard Sales | `/dashboard` | `DashboardPages.tsx` → `DashSalesPage` | `DashboardLayout`, `SalesKpiRow`, `DataTable` | `src/api/quotations.ts`, `src/api/reports.ts`, `src/lib/operationalQuotationList.ts` |
| DASH-02 — Dashboard EXECUTOR | `/dashboard/executor` | `DashboardPages.tsx` → `DashExecutorPage` | `DashboardLayout`, `TaskInboxSection` | `src/api/quotations.ts`, `src/lib/taskInbox.ts` |
| DASH-03 — Dashboard QA | `/dashboard/qa` | `DashboardPages.tsx` → `DashQaPage` | `DashboardLayout`, `TaskInboxSection` | `src/lib/taskInbox.ts`, `src/api/quotations.ts` |
| DASH-04 — Dashboard R&D | `/dashboard/rnd` | `DashboardPages.tsx` → `DashRndPage` | `DashboardLayout`, `TaskInboxSection` | `src/lib/taskInbox.ts`, `src/api/quotations.ts` |
| DASH-05 — Dashboard Kế toán | `/dashboard/accounting` | `DashboardPages.tsx` → `DashExecutorPage` | cùng UI DASH-02 | `src/auth/cognito.ts` |
| DASH-06 — Dashboard Giám đốc | `/dashboard/director` | `DashboardPages.tsx` → `DashDirectorPage` | `DashboardLayout`, `TaskInboxSection` | `src/lib/taskInbox.ts`, `src/api/quotations.ts` |
| DASH-07 — Dashboard Admin | `/dashboard/admin` | `DashboardPages.tsx` → `DashAdminPage` | `DashboardLayout`, `Stat`, `Button` | `src/api/users.ts`, `src/api/customers.ts`, `src/api/quotations.ts` |
| QUO-01 — Danh sách báo giá | `/quotations` | `src/pages/quotation/QuotePages.tsx` → `QuoteListPage` | `PageTitle`, `DataTable`, `QuotationDeleteDraftDialog` | `src/api/quotations.ts`, `src/lib/quotationAccess.ts`, `src/pages/quotation/quotationListUi.tsx` |
| QUO-02 — Tạo báo giá mới | `/quotations/new` | `QuotePages.tsx` → `QuoteCreatePage` | `sales/SaleQuoteForm`, `LineItemsEditor` | `sales/salesDraftFormModel.ts`, `src/api/quotations.ts`, `src/api/customers.ts`, `src/lib/bm02LineItems.ts` |
| QUO-03 — Sửa báo giá nháp | `/quotations/:code/edit` | `QuotePages.tsx` → `QuoteEditPage` | `sales/SaleQuoteForm`, `LineItemsEditor` | `sales/salesDraftFormModel.ts`, `src/api/quotations.ts` |
| QUO-14 — Clone báo giá (popup trên nền danh sách, mở bằng icon «Sao chép» ở hàng: Sales với nháp của mình, ADMIN với báo giá không phải draft; ADMIN chọn bước qua `clone-options`) | `/quotations/clone?source={code}` | `src/pages/quotation/QuoteFlows.tsx` → `QuoteClonePage` | `Modal`, `QuoteListPage` (nền) | `src/api/quotations.ts` (`cloneQuotation`, `getCloneOptions`), `src/lib/quotationAccess.ts` (`canCloneQuotationFromList`) |
| QUO-13 — Báo giá lại | `/quotations/{code}/closing` (hộp thoại); `/quotations/resubmit` chuyển hướng về đây | `QuoteClosingPage.tsx` → `ResubmitDialog` | `Field`, `Button` | `src/api/quotations.ts`, `src/lib/closingForm.ts` |
| QUO-15 — Báo giá tương tự theo sản phẩm | `/quotations/similar-product` | `QuoteFlows.tsx` → `SimilarProductPage` | `QuotationLayout`, `DataTable` | `src/api/quotations.ts`, `src/lib/quotationAccess.ts` |
| QUO-16 — Báo giá tương tự theo khách hàng | `/quotations/similar-customer` | `QuoteFlows.tsx` → `SimilarCustomerPage` | `QuotationLayout`, `DataTable` | `src/api/quotations.ts` |
| QUO-05 — Chi tiết — Yêu cầu Sales | `/quotations/:code` | `QuotePages.tsx` → `QuoteDefaultDetailPage` / `QuoteRequestPage` (trong `QuotationDetailRoute`) | `QuotationLayout`, `TabRow`, `sales/SaleViewForm`, `LineItemsEditor` | `src/pages/quotation/quotationContext.tsx`, `src/api/quotations.ts`, `src/lib/lineItems.ts` |
| QUO-06 — Chi tiết — QA (+ QUO-07 R&D trong cùng tab) | `/quotations/:code/qa` | `QuotePages.tsx` → `QuoteQaPage` | `TechLineItemsTable`, `QuoteDevelopmentMinutesPage` | `src/lib/qaRndLineData.ts`, `src/lib/quotationLineQaCache.ts`, `src/api/quotations.ts` |
| QUO-08 — Chi tiết — EXECUTOR Tổng hợp | `/quotations/:code/consolidation` | `QuotePages.tsx` → `QuoteConsolidationPage` | `PriceFormatGrid`, `Field`, `WorkflowStatusBadge` | `src/api/quotations.ts`, `src/lib/quotationAccess.ts` |
| QUO-13 — Chi tiết — Kết quả (Sales chốt) | `/quotations/:code/closing` | `QuoteClosingPage.tsx` | `Field`, `Button`, `Badge`, `Card` | `src/api/quotations.ts` (`closeQuotation`), `src/lib/closingForm.ts`, `src/lib/quotationAccess.ts` (`canCloseQuotation`) |
| QUO-11 — Chi tiết — Tệp đính kèm | `/quotations/:code/files` | `QuotePages.tsx` → `QuoteFilesPage` | `SalesImageUpload`, `Dropzone`, `Badge` | `src/api/quotations.ts`, `src/lib/quotationAttachmentUpload.ts` |
| QUO-12 — Chi tiết — Lịch sử (timeline) | `/quotations/:code/history` | `QuotePages.tsx` → `QuoteHistoryPage` | `Button`, `ListSkeleton` | `src/api/quotations.ts` (`getQuotationHistory`) |
| HIS-02 — Danh sách revision | `/quotations/:code/revisions` | `QuotePages.tsx` → `QuoteRevisionsPage` | `Card`, `DataTable`, `ListEmptyState` | `src/api/quotations.ts` (`listRevisions`) |
| QUO-17 — Quotation read-only snapshot | `/quotations/:code/revisions/:id` | `QuoteFlows.tsx` → `QuoteSnapshotPage` | `QuotationLayout`, `QuoteRequestPage` | `src/api/quotations.ts` |
| QUO-17 — Quotation read-only snapshot | `/quotations/:code/snapshot` | `QuoteFlows.tsx` → `QuoteSnapshotPage` | *(cùng component như revisions/:id)* | `src/api/quotations.ts` |
| HIS-04 — Lịch sử SLA theo task | `/quotations/:code/sla` | `src/pages/history/HistoryPages.tsx` → `SlaHistoryPage` | `DataTable`, `SlaIndicatorBadge` | `src/pages/quotation/quotationContext.tsx` (`detail.tasks`) |
| — — Redirect legacy R&D URL | `/quotations/:code/rnd` | `App.tsx` → `LegacyRndTabRedirect` | — | — |
| TASK-07 — Danh sách công việc ưu tiên SLA | `/tasks` | `HistoryPages.tsx` → `TaskListPage` | `TaskPriorityTable`, `PageTitle` | `src/lib/taskInbox.ts`, `src/api/quotations.ts` |
| CUS-01 — Danh sách khách hàng | `/customers` | `src/pages/customer/CustomerPages.tsx` → `CustomerListPage` | `DataTable`, `PageTitle`, `Modal` | `src/api/customers.ts`, `src/lib/useDistinctProvinces.ts` |
| CUS-02 — Tạo khách hàng | `/customers/new` | `CustomerPages.tsx` → `CustomerCreatePage` | `CustomerCreateForm`, `Card` | `src/api/customers.ts`, `src/lib/vietnamProvinces.ts` |
| CUS-03 — Sửa khách hàng | `/customers/:code/edit` | `CustomerPages.tsx` → `CustomerEditPage` | `CustomerFormBody`, `Field` | `src/api/customers.ts` |
| CUS-04 — Chi tiết — Tổng quan | `/customers/:code` | `CustomerPages.tsx` → `CustomerDetailPage` (trong `CustomerShellRoute`) | `CustomerLayout`, `ViewOnlyField`, `Button` | `src/api/customers.ts` |
| CUS-05 — Chi tiết — Người liên hệ | `/customers/:code/contacts` | `CustomerPages.tsx` → `CustomerContactsPage` | `DataTable`, `EntityStatusIcon` | `src/api/customers.ts` |
| CUS-06 — Tạo/Sửa người liên hệ (modal) | `/customers/:code/contacts/new` | `CustomerPages.tsx` → `CustomerContactsPage` (`modal`) | `Modal`, `ContactFormFields` | `src/api/customers.ts` |
| CUS-06 — Tạo/Sửa người liên hệ (modal) | `/customers/:code/contacts/:contactId/edit` | `CustomerPages.tsx` → `CustomerContactsPage` (`modal`) | `Modal`, `ContactFormFields` | `src/api/customers.ts` |
| SHR-08 — Xác nhận Ngừng hoạt động Customer | `/customers/:code/deactivate` | `CustomerPages.tsx` → `CustomerDeactivatePage` | `Card`, `Button` | `src/api/customers.ts` |
| SHR-08 — Xác nhận ngừng hoạt động Contact | `/customers/:code/contacts/:contactId/deactivate` | `CustomerPages.tsx` → `ContactDeactivatePage` | `Card`, `Button` | `src/api/customers.ts` |
| CUS-07 — Chi tiết — Sales liên quan | `/customers/:code/sales` | `CustomerPages.tsx` → `CustomerSalesPage` | `DataTable`, `Combobox` | `src/api/customers.ts`, `src/api/users.ts` |
| CUS-08 — Chi tiết — Báo giá | `/customers/:code/quotes` | `CustomerPages.tsx` → `CustomerQuotesPage` | `DataTable`, `WorkflowStatusBadge` | `src/api/customers.ts`, `src/api/quotations.ts` |
| CUS-09 — Chi tiết — Lịch sử thay đổi | `/customers/:code/history` | `CustomerPages.tsx` → `CustomerHistoryPage` | `DataTable`, `Card` | `src/api/customers.ts` (`listCustomerHistory`) |
| RPT-01 — Báo cáo vận hành | `/reports` | `src/pages/reports/ReportPages.tsx` → `ReportOpsPage` | `ReportNav`, `ReportFilters`, `OperationsDetailTable` | `src/api/reports.ts`, `src/pages/reports/reportMappers.ts` |
| RPT-02 — Báo cáo kết quả kinh doanh | `/reports/business` | `ReportPages.tsx` → `ReportBusinessPage` | `ReportFilters`, `KpiCard`, `DonutChart` | `src/api/reports.ts` |
| RPT-03 — Báo cáo hiệu suất phòng ban | `/reports/departments` | `ReportPages.tsx` → `ReportDeptPage` | `ReportFilters`, `SlaDepartmentBars` | `src/api/reports.ts` |
| RPT-04 — Báo cáo Re-submit | `/reports/resubmit` | `ReportPages.tsx` → `ReportResubmitPage` | `ReportFilters`, `VerticalBarChart` | `src/api/reports.ts` |
| ADM-01 — Danh sách người dùng | `/admin` | `src/pages/admin/AdminPages.tsx` → `UserListPage` | `UserListBody`, `DataTable`, `Field` | `src/api/users.ts`, `src/lib/roleLabels.ts` |
| ADM-02 — Tạo người dùng | `/admin/users/new` | `AdminPages.tsx` → `CreateUserPage` | `AccountFormFields`, `Card` | `src/api/users.ts` |
| ADM-03 — Chi tiết/Sửa người dùng | `/admin/users/:username/edit` | `AdminPages.tsx` → `EditUserPage` | `AccountFormFields`, `ViewOnlyField` | `src/api/users.ts` |
| ADM-04 — Reset mật khẩu | `/admin/users/:username/reset` | `AdminPages.tsx` → `ResetPasswordPage` | `Modal`, `Field` | `src/api/users.ts` (`resetUserPassword`) |
| ADM-05 — Thay account cũ | `/admin/users/:username/replace` | `AdminPages.tsx` → `ReplaceUserPage` | `Card`, `Field` | `src/api/users.ts` |
| ADM-06 — Danh sách cấu hình SLA | `/admin/sla` | `SlaConfigPage.tsx` → `SlaConfigPage` | `DataTable`, `PageTitle` | `src/api/slaConfig.ts`, `src/lib/slaConfigForm.ts` |
| ADM-07 — Sửa cấu hình SLA | `/admin/sla/edit?taskType=…` | `SlaConfigPage.tsx` → `SlaConfigPage` (`modal="edit"`) | `Modal`, `Field` | `src/api/slaConfig.ts` (`createSlaConfiguration`) |
| ADM-08 — Lịch sử cấu hình SLA | `/admin/sla/history` | `SlaConfigPage.tsx` → `SlaConfigPage` (`modal="history"`) | `Modal`, `DataTable` | `src/api/slaConfig.ts` (`fetchSlaConfigurationHistory`) |
| — — Chỉ mục demo shared | `/shared/states` | `src/pages/shared/SharedPages.tsx` → `SharedIndexPage` | `PageTitle`, `Link` | — |
| SHR-12 — Loading State | `/shared/loading` | `SharedPages.tsx` → `LoadingPage` | `CustomerListPage`, `PageTitle` | — |
| SHR-13 — Empty State | `/shared/empty` | `SharedPages.tsx` → `EmptyPage` | `DataTable`, skeleton | — |
| SHR-14 — Validation State | `/shared/validation` | `SharedPages.tsx` → `ValidationPage` | `CustomerListPage`, `Field` | — |
| SHR-15 — Unauthorized/Forbidden | `/shared/forbidden` | `SharedPages.tsx` → `ForbiddenPage` | `Card`, `Button` | `src/auth/cognito.ts` |
| SHR-16 — Not Found | `/shared/not-found` | `SharedPages.tsx` → `NotFoundPage` | `Card`, `Button` | — |
| SHR-10 — Upload tệp | `/shared/upload` | `SharedPages.tsx` → `UploadStatesPage` | `Dropzone`, `Card` | — |
| SHR-11 — Preview/Download tệp | `/shared/preview` | `SharedPages.tsx` → `PreviewPage` | `Modal`, `Dropzone` | — |
| SHR-17 — Conflict/Stale Data | `/shared/conflict` | `SharedPages.tsx` → `ConflictPage` | `QuoteRequestPage`, `Modal` | — |
| SHR-02 — Xác nhận Hủy báo giá | `/shared/cancel` | `SharedPages.tsx` → `CancelQuotePage` | `QuoteRequestPage`, `Modal` | — |
| SHR-03 — Xác nhận Hoàn thành Task | `/shared/complete` | `SharedPages.tsx` → `CompleteTaskPage` | `QuoteQaPage`, `Modal` | — |
| SHR-06 — Cập nhật Outcome | `/shared/outcome` | `SharedPages.tsx` → `OutcomePage` | `Modal`, `Field` | — |
| SHR-07 — Nhập lý do Re-submit | `/shared/resubmit-reason` | `SharedPages.tsx` → `ResubmitReasonPage` | `QuoteRequestPage`, `Modal` | — |
| SHR-08 — Xác nhận Ngừng hoạt động | `/shared/deactivate` | `SharedPages.tsx` → `DeactivatePage` | `CustomerListPage`, `Modal` | — |
| SHR-09 — Xác nhận xóa dữ liệu chưa dùng *(demo toast — lệch tên inventory)* | `/shared/toasts` | `SharedPages.tsx` → `ToastPage` | `Button`, `ToastHost` | — |

## Ghi chú nhanh

- **Chrome báo giá (QUO-04):** Inventory có tab “Tổng quan”; app gom header/workflow/outcome vào `QuotationLayout` (`quotationContext.tsx`) chung mọi tab, không có route riêng cho QUO-04.
- **TASK-02 … TASK-04:** Inventory tách panel theo role; app nhúng trong tab QUO-06 … QUO-08 (không route `/tasks/...` riêng). **TASK-01**, **TASK-05/06** (Kế toán, Giám đốc) đã bỏ — không route.
- **Bước Giám đốc đã bỏ (2026-12-08):** QUO-10 `/quotations/:code/approval`, SHR-04 `/shared/approve`, SHR-05 `/shared/reject` không còn route. Catalog trong `routeAccess.ts` vẫn giữ pattern `/quotations/:code/approval` để chặn.
- **Shell:** Mọi route trong `AppShell` dùng `src/components/ui/AppShell.tsx` + guard `RequireAuth` / `RequirePath` (`App.tsx`).

## Thống kê (đối chiếu `App.tsx`, 2026-11)

| Chỉ số | Giá trị |
|---|---|
| Số dòng màn/bề mặt trong bảng | **82** |
| Route không gắn ID inventory | **4** (`/login-required`, `/shared/states`, 2 legacy redirect) |
| Inventory **có ID** nhưng **không** có route riêng trong app | **QUO-04**, **TASK-01**, **TASK-02…06** (panel trong tab báo giá), **HIS-01** *(gộp UI timeline trong QUO-12)*, **HIS-03** *(có thể trùng QUO-17)* |

## Route / ID không có trong `docs/screens.md`

Toàn bộ ID trong bảng (trừ lượt nhắc AUTH-01 và “DASH-02 … DASH-07” không map route) đến từ **Screen Inventory**, không phải `docs/screens.md`. Sau này nên sync `docs/screens.md` hoặc trỏ thẳng tới inventory.

## Lệch đáng chú ý: `docs/screens.md` + inventory ↔ `App.tsx`

| Chủ đề | Spec / inventory | Code hiện tại |
|---|---|---|
| Dashboard | `screens.md` nói DASH-02…07, bỏ DASH-01 | App có **DASH-01** `/dashboard` + 02…07 map role; **DASH-05** dùng `DashExecutorPage` tại `/dashboard/accounting` |
| Báo cáo | Inventory sitemap gợi ý `/reports/operations` | App dùng `/reports` (RPT-01) |
| Quản trị SLA | Sitemap gợi ý `/admin/sla-config` | App: `/admin/sla`, `/admin/sla/edit`, `/admin/sla/history` |
| QA / R&D | QUO-06 và QUO-07 tab riêng | Một tab `/quotations/:code/qa`; URL `rnd` redirect |
| Tổng quan báo giá | QUO-04 tab | Chỉ `QuotationLayout`, tab đầu là QUO-05 |
| SLA báo giá | HIS-04 | Tab hiện `detail.tasks` (chưa có cột người xử lý) |
| SHR-09 | “Xác nhận xóa dữ liệu” | `/shared/toasts` demo toast |
| `/shared/cancel` | SHR-02 trong inventory | Index demo không gắn nhãn SHR-02 |