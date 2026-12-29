# Độ phủ test INLA-S (mốc 2026-12-29)

Tài liệu này là mốc ban đầu để cải thiện test và chất lượng. Số đo trên commit `23f6a6d` của `main`.

## Đo lại

```sh
node .claude/skills/inla-test-coverage/scripts/coverage.mjs all
```

Hoặc gọi skill `inla-test-coverage`. Cần `npm ci` ở từng module trước.

## Cách đọc số

- **UT:** % code khi chạy unit test cục bộ. Ngưỡng của skill `unit-test-core` (tính theo file của từng feature): lines, statements, functions 100%; branches ≥ 90%. Bảng dưới áp ngưỡng đó cho toàn module để so sánh.
- Phần code loại khỏi coverage bằng chú thích ignore (`@covered-by`) không nằm trong %.
- **IT:** độ phủ endpoint, **không phải % code**, vì IT gọi Lambda dev đã deploy. Đọc tĩnh, không chạy IT: «test» nghĩa là có lời gọi trong `it/tests/`, chưa chắc có kiểm kết quả; «helper» nghĩa là chỉ `it/lib/` gọi, có thể chỉ để dựng dữ liệu.
- **Chưa đánh giá:** độ phủ theo mã trạng thái và role, và SIT.

## UT

| Module | Lines | Statements | Functions | Branches | File dưới ngưỡng |
| --- | --- | --- | --- | --- | --- |
| frontend | 82.31 | 82.31 | 70.88 | 82.53 | 114 |
| backend/users | 68.18 | — | 71.42 | 61.74 | 8 |
| backend/customer | 56.55 | — | 57.98 | 64.74 | 17 |
| backend/quotation | 91.33 | — | 87.75 | 89.49 | 41 |
| backend/configuration | 92.77 | — | 94.73 | 80.27 | 4 |
| backend/s3 | 96.13 | — | 98.46 | 90.54 | 6 |
| backend/file-generator | 96.94 | — | 97.75 | 91.16 | 5 |

Không module nào có file nguồn mà test chưa nạp tới. File 0% vẫn có trong bảng chi tiết ở cuối.

## IT

| Module | Endpoint | Test gọi | Chỉ helper gọi | Không thấy gọi |
| --- | --- | --- | --- | --- |
| users | 8 | 0 | 0 | 8 |
| customer | 16 | 4 | 7 | 5 |
| quotation | 36 | 23 | 5 | 8 |
| configuration | 3 | 3 | 0 | 0 |
| s3 | 1 | 1 | 0 | 0 |

## Việc nên làm

Thứ tự dưới đây là đề xuất: quyền và phạm vi dữ liệu trước, rồi tới code nghiệp vụ phủ thấp.

### 1. IT: endpoint chưa thấy gọi

- [ ] `GET /roles` (users)
- [ ] `GET /users` (users)
- [ ] `POST /users` (users)
- [ ] `GET /users/{username}` (users)
- [ ] `PUT /users/{username}` (users)
- [ ] `POST /users/{username}/disable` (users)
- [ ] `POST /users/{username}/enable` (users)
- [ ] `POST /users/{username}/reset-password` (users)
- [ ] `GET /customers/{code}` (customer)
- [ ] `GET /customers/{code}/contacts/{contactId}` (customer)
- [ ] `GET /customers/{code}/contacts/{contactId}/history` (customer)
- [ ] `GET /customers/{code}/sales` (customer)
- [ ] `GET /customers/{code}/history` (customer)
- [ ] `POST /quotations/{code}/close` (quotation)
- [ ] `GET /quotations/{code}/similar-by-product` (quotation)
- [ ] `GET /quotations/{code}/similar-by-customer` (quotation)
- [ ] `GET /customers/{customerCode}/quotations` (quotation)
- [ ] `GET /reports/operations` (quotation)
- [ ] `GET /reports/business` (quotation)
- [ ] `GET /reports/departments` (quotation)
- [ ] `GET /reports/resubmit` (quotation)

### 2. IT: endpoint chỉ helper gọi (cần xem đã kiểm quyền chưa)

- [ ] `GET /customers` (customer)
- [ ] `POST /customers` (customer)
- [ ] `POST /customers/{code}/activate` (customer)
- [ ] `POST /customers/{code}/contacts` (customer)
- [ ] `PUT /customers/{code}/contacts/{contactId}` (customer)
- [ ] `POST /customers/{code}/contacts/{contactId}/deactivate` (customer)
- [ ] `POST /customers/{code}/sales` (customer)
- [ ] `GET /tasks` (quotation)
- [ ] `GET /quotations/{code}/line-items/{lineNumber}/qa` (quotation)
- [ ] `PUT /quotations/{code}/executor/consolidation` (quotation)
- [ ] `GET /quotations/{code}/history` (quotation)
- [ ] `GET /quotations/{code}/revisions` (quotation)

### 3. UT: module phủ thấp

- [ ] `backend/customer`: xem bảng chi tiết, bắt đầu từ service và handler.
- [ ] `backend/users`: service Cognito và validation.
- [ ] `frontend`: các file 0% và các màn lớn có functions thấp.

### 4. Test chập chờn

- [ ] `frontend/src/pages/customer/CustomerListPaging.test.tsx`, case «lịch sử total 60: tải page=2 và hiện đúng tổng»: fail một lần khi chạy cả bộ kèm coverage (nhận `page: 1` thay vì 2) ngày 2026-12-29. Chạy riêng 3 lần và chạy lại cả bộ 1 lần đều pass.

## Lịch sử đo

Mỗi lần đo lại thêm một dòng.

| Ngày | Commit | frontend lines | users lines | customer lines | quotation lines | configuration lines | s3 lines | file-generator lines | Endpoint IT không thấy gọi |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 2026-12-29 | 23f6a6d | 82.31 | 68.18 | 56.55 | 91.33 | 92.77 | 96.13 | 96.94 | 21/64 |

## Chi tiết IT theo endpoint

| Module | Endpoint | Trạng thái IT | Mã trong openapi | Ví dụ lời gọi |
| --- | --- | --- | --- | --- |
| users | `GET /roles` | **THIẾU** | 200, 400, 401, 403, 404, 429, 500 | — |
| users | `GET /users` | **THIẾU** | 200, 400, 401, 403, 404, 429, 500 | — |
| users | `POST /users` | **THIẾU** | 201, 400, 401, 403, 404, 409, 429, 500, 502 | — |
| users | `GET /users/{username}` | **THIẾU** | 200, 400, 401, 403, 404, 429, 500 | — |
| users | `PUT /users/{username}` | **THIẾU** | 200, 400, 401, 403, 404, 409, 429, 500 | — |
| users | `POST /users/{username}/disable` | **THIẾU** | 200, 400, 401, 403, 404, 429, 500 | — |
| users | `POST /users/{username}/enable` | **THIẾU** | 200, 400, 401, 403, 404, 409, 429, 500 | — |
| users | `POST /users/{username}/reset-password` | **THIẾU** | 200, 400, 401, 403, 404, 429, 500, 502 | — |
| customer | `GET /customers` | helper | 200, 400, 401, 403, 500, 503 | it/lib/data.ts:88 |
| customer | `POST /customers` | helper | 201, 400, 401, 403, 409, 500, 503 | it/lib/data.ts:99 |
| customer | `GET /customers/{code}` | **THIẾU** | 200, 401, 403, 404, 500, 503 | — |
| customer | `PUT /customers/{code}` | test | 200, 400, 401, 403, 404, 409, 500, 503 | it/tests/sale-submit/c-data.spec.ts:73 |
| customer | `POST /customers/{code}/deactivate` | test | 200, 401, 403, 404, 500, 503 | it/tests/sale-submit/e-validation.spec.ts:84 |
| customer | `POST /customers/{code}/activate` | helper | 200, 401, 403, 404, 500, 503 | it/lib/data.ts:111 |
| customer | `GET /customers/{code}/contacts` | test | 200, 400, 401, 403, 404, 500, 503 | it/tests/sale-submit/e-validation.spec.ts:147 |
| customer | `POST /customers/{code}/contacts` | helper | 201, 400, 401, 403, 404, 409, 500, 503 | it/lib/data.ts:119 |
| customer | `GET /customers/{code}/contacts/{contactId}` | **THIẾU** | 200, 400, 401, 403, 404, 500, 503 | — |
| customer | `PUT /customers/{code}/contacts/{contactId}` | helper | 200, 400, 401, 403, 404, 409, 500, 503 | it/lib/data.ts:124 |
| customer | `GET /customers/{code}/contacts/{contactId}/history` | **THIẾU** | 200, 400, 401, 403, 404, 500, 503 | — |
| customer | `POST /customers/{code}/contacts/{contactId}/deactivate` | helper | 200, 400, 401, 403, 404, 500, 503 | it/lib/data.ts:195 |
| customer | `GET /customers/{code}/sales` | **THIẾU** | 200, 400, 401, 403, 404, 500, 503 | — |
| customer | `POST /customers/{code}/sales` | helper | 201, 400, 401, 403, 404, 409, 500, 503 | it/lib/data.ts:128 |
| customer | `POST /customers/{code}/sales/{salesUsername}/remove` | test | 200, 401, 403, 404, 500, 503 | it/tests/sale-submit/f-relation.spec.ts:46 |
| customer | `GET /customers/{code}/history` | **THIẾU** | 200, 400, 401, 403, 404, 500, 503 | — |
| quotation | `GET /tasks` | helper | 200, 400, 401, 403, 500 | it/lib/data.ts:425 |
| quotation | `GET /quotations` | test | 200, 400, 401, 403, 500 | it/tests/draft/g-roles.spec.ts:79 |
| quotation | `POST /quotations` | test | 201, 400, 401, 403, 409, 500 | it/tests/draft/g-roles.spec.ts:54 |
| quotation | `GET /quotations/{code}` | test | 200, 401, 404, 500 | it/tests/draft/g-roles.spec.ts:60 |
| quotation | `PUT /quotations/{code}` | test | 200, 400, 401, 403, 404, 409, 500 | it/tests/draft/g-roles.spec.ts:55 |
| quotation | `DELETE /quotations/{code}` | test | 204, 401, 403, 404, 409, 500 | it/tests/draft/g-roles.spec.ts:56 |
| quotation | `GET /quotations/{code}/line-items/{lineNumber}/sales` | test | 200, 400, 401, 404, 500 | it/tests/draft/g-roles.spec.ts:61 |
| quotation | `GET /quotations/{code}/line-items/{lineNumber}/qa` | helper | 200, 400, 401, 404, 500 | it/lib/qa.ts:127 |
| quotation | `GET /quotations/{code}/line-items/{lineNumber}/rnd` | test | 200, 400, 401, 404, 500 | it/tests/rnd/a-access.spec.ts:95 |
| quotation | `GET /quotations/{code}/line-items/{lineNumber}/executor` | test | 200, 400, 401, 404, 500 | it/tests/executor/a-access.spec.ts:51 |
| quotation | `POST /quotations/{code}/cancel` | test | 200, 401, 403, 404, 409, 500 | it/tests/draft/g-roles.spec.ts:63 |
| quotation | `POST /quotations/{code}/submit` | test | 200, 400, 401, 403, 404, 409, 500 | it/tests/draft/g-roles.spec.ts:57 |
| quotation | `POST /quotations/{code}/resubmit/prepare` | test | 200, 400, 401, 403, 404, 409, 500 | it/tests/draft/g-roles.spec.ts:59 |
| quotation | `POST /quotations/{code}/resubmit/submit` | test | 200, 400, 401, 403, 404, 409, 500 | it/tests/resubmit/a-flow.spec.ts:112 |
| quotation | `POST /quotations/{code}/clone` | test | 201, 400, 401, 403, 404, 409, 500 | it/tests/draft/g-roles.spec.ts:58 |
| quotation | `GET /quotations/{code}/clone-options` | test | 200, 401, 403, 404, 500 | it/tests/resubmit/clone.spec.ts:452 |
| quotation | `POST /quotations/{code}/close` | **THIẾU** | 200, 400, 401, 403, 404, 409, 500 | — |
| quotation | `POST /quotations/{code}/print` | test | 200, 400, 401, 403, 404, 409, 500 | it/tests/print/a-access.spec.ts:40 |
| quotation | `POST /quotations/{code}/tasks/{taskType}/start` | test | 200, 401, 403, 404, 409, 500 | it/tests/qa/a-access.spec.ts:93 |
| quotation | `POST /quotations/{code}/tasks/{taskType}/complete` | test | 200, 400, 401, 403, 404, 409, 500 | it/tests/qa/a-access.spec.ts:94 |
| quotation | `PUT /quotations/{code}/qa` | test | 200, 400, 401, 403, 404, 409, 500 | it/tests/qa/a-access.spec.ts:51 |
| quotation | `PUT /quotations/{code}/rnd` | test | 200, 400, 401, 403, 404, 409, 500 | it/tests/rnd/a-access.spec.ts:94 |
| quotation | `PUT /quotations/{code}/executor/consolidation` | helper | 200, 400, 401, 403, 404, 409, 500 | it/lib/executor.ts:45 |
| quotation | `GET /quotations/{code}/attachments` | test | 200, 400, 401, 404, 500 | it/tests/executor/f-files.spec.ts:68 |
| quotation | `POST /quotations/{code}/attachments/confirm` | test | 201, 400, 401, 403, 404, 409, 500 | it/tests/draft/g-roles.spec.ts:65 |
| quotation | `DELETE /quotations/{code}/attachments/{attachmentId}` | test | 200, 400, 401, 403, 404, 409, 500 | it/tests/draft/g-roles.spec.ts:66 |
| quotation | `GET /quotations/{code}/history` | helper | 200, 400, 401, 404, 500 | it/lib/data.ts:449 |
| quotation | `GET /quotations/{code}/revisions` | helper | 200, 400, 401, 404, 500 | it/lib/data.ts:443 |
| quotation | `GET /quotations/{code}/revisions/{revisionCode}` | test | 200, 401, 404, 500 | it/tests/sale-submit/c-data.spec.ts:103 |
| quotation | `GET /quotations/{code}/similar-by-product` | **THIẾU** | 200, 401, 404, 500 | — |
| quotation | `GET /quotations/{code}/similar-by-customer` | **THIẾU** | 200, 401, 404, 500 | — |
| quotation | `GET /customers/{customerCode}/quotations` | **THIẾU** | 200, 400, 401, 404, 500 | — |
| quotation | `GET /reports/operations` | **THIẾU** | 200, 400, 401, 403, 500 | — |
| quotation | `GET /reports/business` | **THIẾU** | 200, 400, 401, 403, 500 | — |
| quotation | `GET /reports/departments` | **THIẾU** | 200, 400, 401, 403, 500 | — |
| quotation | `GET /reports/resubmit` | **THIẾU** | 200, 400, 401, 403, 500 | — |
| configuration | `GET /sla-configurations` | test | 200, 401, 403, 500, 503 | it/tests/sla/a-config.spec.ts:30 |
| configuration | `POST /sla-configurations` | test | 201, 400, 401, 403, 500, 503 | it/tests/sla/a-config.spec.ts:42 |
| configuration | `GET /sla-configurations/history` | test | 200, 400, 401, 403, 500, 503 | it/tests/sla/a-config.spec.ts:102 |
| s3 | `POST /storage/presign` | test | 200, 400, 401, 403, 404, 500 | it/tests/draft/g-roles.spec.ts:35 |

## Chi tiết UT: file dưới ngưỡng

«Dòng chưa phủ» giúp chọn chỗ làm trước. Đường dẫn tính từ thư mục module.

### frontend (114 file)

| File | Lines | Functions | Branches | Dòng chưa phủ |
| --- | --- | --- | --- | --- |
| src/pages/quotation/Bm02LineItemsView.tsx | 75.08 | 43.84 | 60.35 | 623 |
| src/pages/customer/CustomerPages.tsx | 65.22 | 53.57 | 72.48 | 561 |
| src/pages/admin/AdminPages.tsx | 36.09 | 50 | 67.08 | 386 |
| src/pages/quotation/Bm02LineItemsEditor.tsx | 86.95 | 62.96 | 79.08 | 321 |
| src/pages/shared/SharedPages.tsx | 0 | 0 | 0 | 225 |
| src/pages/quotation/QuotePages.tsx | 91.53 | 76.58 | 88.92 | 195 |
| src/App.tsx | 0 | 0 | 0 | 148 |
| src/api/quotations.ts | 58.75 | 33.33 | 93.75 | 139 |
| src/auth/cognito.ts | 46.29 | 52.63 | 69.23 | 116 |
| src/components/ui/Dropzone.tsx | 0 | 0 | 0 | 105 |
| src/pages/auth/AuthPages.tsx | 75.46 | 57.14 | 61.11 | 93 |
| src/lib/bm02LineItems.ts | 91.5 | 94.54 | 83.08 | 71 |
| src/auth/AuthProvider.tsx | 0 | 0 | 0 | 66 |
| src/pages/quotation/sales/SaleQuoteForm.tsx | 92 | 71.42 | 86.16 | 61 |
| src/components/ui/ListPanelState.tsx | 54.28 | 50 | 75 | 48 |
| src/components/ui/FieldSalesInfoButton.tsx | 54.08 | 42.85 | 47.36 | 45 |
| src/api/users.ts | 49.42 | 26.66 | 58.33 | 44 |
| src/api/customers.ts | 66.92 | 40.9 | 50 | 43 |
| src/pages/dashboard/DashboardPages.tsx | 86.39 | 68.75 | 87.8 | 43 |
| src/pages/dashboard/dashboardShared.tsx | 86.64 | 75 | 68.75 | 41 |
| src/api/reports.ts | 27.27 | 10 | 25 | 40 |
| src/pages/customer/CustomerCreateForm.tsx | 89.52 | 50 | 80.64 | 40 |
| src/pages/reports/ReportShared.tsx | 92.45 | 86.36 | 96.55 | 40 |
| src/components/ui/Combobox.tsx | 79.68 | 38.46 | 70 | 39 |
| src/pages/reports/ReportPages.tsx | 80.42 | 100 | 81.25 | 37 |
| src/components/ui/AttachmentUploadWizard.tsx | 74.28 | 33.33 | 59.09 | 36 |
| src/lib/quotationMappers.ts | 87.32 | 94.44 | 72.64 | 36 |
| src/pages/quotation/QuoteFlows.tsx | 86.77 | 76.92 | 92.22 | 32 |
| src/pages/quotation/quotationListUi.tsx | 81.39 | 83.33 | 76.66 | 32 |
| src/auth/sessionPolicy.ts | 18.42 | 0 | 100 | 31 |
| src/components/ui/DataTableSkeleton.tsx | 0 | 0 | 0 | 29 |
| src/auth/sessionUser.ts | 28.2 | 33.33 | 50 | 28 |
| src/pages/quotation/quotationTabLoading.tsx | 63.01 | 40 | 100 | 27 |
| src/pages/quotation/quoteLineReviewUi.tsx | 57.14 | 50 | 100 | 27 |
| src/components/ui/CompactFormField.tsx | 80.62 | 80 | 84 | 25 |
| src/components/ui/Sidebar.tsx | 80 | 83.33 | 76.47 | 24 |
| src/pages/quotation/QuotationLayout.tsx | 86.36 | 37.5 | 65.07 | 24 |
| src/lib/phoneVN.ts | 0 | 100 | 100 | 23 |
| src/lib/quotationLabels.ts | 83.6 | 80 | 76.92 | 20 |
| src/auth/AuthNavigationRegistrar.tsx | 0 | 0 | 0 | 19 |
| src/lib/qaRndLineData.ts | 95.95 | 96 | 93.95 | 18 |
| src/lib/salesImageFiles.ts | 26.08 | 33.33 | 100 | 17 |
| src/pages/quotation/PrintFormButton.tsx | 90.39 | 83.33 | 97.5 | 17 |
| src/components/ui/Skeleton.tsx | 82.35 | 83.33 | 86.66 | 15 |
| src/pages/quotation/quoteQaShared.tsx | 59.37 | 50 | 100 | 13 |
| src/api/slaConfig.ts | 53.84 | 40 | 71.42 | 12 |
| src/pages/customer/customerContactForm.tsx | 87.87 | 66.66 | 88.88 | 12 |
| src/main.tsx | 0 | 0 | 0 | 10 |
| src/auth/AuthContext.tsx | 37.5 | 0 | 100 | 10 |
| src/pages/quotation/quotationContext.tsx | 68.75 | 60 | 90 | 10 |
| src/components/ui/tabLinks.ts | 57.14 | 50 | 100 | 9 |
| src/pages/quotation/QuoteInlineContactDrawer.tsx | 95.23 | 88.88 | 81.48 | 9 |
| src/pages/quotation/RndFluteKindField.tsx | 82 | 50 | 50 | 9 |
| src/auth/authNavigation.ts | 27.27 | 0 | 100 | 8 |
| src/lib/quotationLineRndCache.ts | 89.18 | 77.77 | 81.81 | 8 |
| src/pages/quotation/QuoteRequestViewLoading.tsx | 20 | 0 | 100 | 8 |
| src/pages/reports/reportMappers.ts | 96.26 | 93.75 | 89.69 | 8 |
| src/components/ui/AttachmentItemCard.tsx | 95.42 | 100 | 93.1 | 7 |
| src/pages/quotation/lineContext.ts | 65 | 66.66 | 85.71 | 7 |
| src/api/storage.ts | 86.36 | 87.5 | 84.61 | 6 |
| src/components/ui/badgeTone.ts | 77.77 | 100 | 20 | 6 |
| src/lib/quotationAccess.ts | 95.62 | 85.71 | 95.45 | 6 |
| src/lib/quotationLineQaCache.ts | 89.83 | 85.71 | 77.77 | 6 |
| src/pages/customer/customerListIcons.tsx | 62.5 | 50 | 100 | 6 |
| src/components/ui/AccountStatusIcon.tsx | 88.09 | 100 | 69.23 | 5 |
| src/components/ui/Field.tsx | 97.73 | 80 | 83.03 | 5 |
| src/components/ui/attachmentFormat.ts | 66.66 | 100 | 69.23 | 5 |
| src/lib/draftSaveQueue.ts | 98.26 | 93.75 | 94 | 5 |
| src/pages/quotation/PalletDiagramBlock.tsx | 95.76 | 71.42 | 79.41 | 5 |
| src/pages/quotation/QuoteInlineCustomerDrawer.tsx | 92.59 | 66.66 | 100 | 4 |
| src/auth/IdleSessionMonitor.tsx | 94.64 | 100 | 68.75 | 3 |
| src/components/ui/AppShell.tsx | 95.83 | 100 | 71.42 | 3 |
| src/pages/admin/SlaConfigPage.tsx | 98.84 | 100 | 92.77 | 3 |
| src/pages/quotation/SalesImageUpload.tsx | 97.6 | 100 | 85.48 | 3 |
| src/pages/quotation/quotationListHelpers.tsx | 92.85 | 100 | 84.61 | 3 |
| src/pages/quotation/quoteGroups.ts | 0 | 0 | 0 | 3 |
| src/pages/quotation/salesImagePreview.ts | 85 | 75 | 66.66 | 3 |
| src/pages/quotation/useSkuStickyStack.ts | 97.87 | 87.5 | 80 | 3 |
| src/pages/quotation/sales/SaleViewForm.tsx | 94 | 100 | 50 | 3 |
| src/pages/quotation/sales/index.ts | 0 | 0 | 0 | 3 |
| src/api/http.ts | 96.29 | 100 | 80.55 | 2 |
| src/components/ui/HoverTooltip.tsx | 95.34 | 100 | 66.66 | 2 |
| src/components/ui/Logo.tsx | 92.59 | 100 | 50 | 2 |
| src/components/ui/Modal.tsx | 96.36 | 66.66 | 88.88 | 2 |
| src/components/ui/fieldIcons.tsx | 99.18 | 66.66 | 64.81 | 2 |
| src/components/ui/toast.ts | 93.75 | 100 | 89.47 | 2 |
| src/lib/qaSalesFieldReference.ts | 96.66 | 83.33 | 91.66 | 2 |
| src/lib/quotationAttachmentUpload.ts | 98.82 | 100 | 89.87 | 2 |
| src/lib/useDistinctProvinces.ts | 95.12 | 100 | 80.95 | 2 |
| src/pages/quotation/QaRndExpandableTableShell.tsx | 98.74 | 100 | 85.41 | 2 |
| src/pages/quotation/quoteQaHelpers.ts | 81.81 | 100 | 90 | 2 |
| src/components/ui/DataTable.tsx | 99.07 | 100 | 87.09 | 1 |
| src/components/ui/tableShell.tsx | 93.33 | 100 | 66.66 | 1 |
| src/lib/pagination.ts | 0 | 100 | 100 | 1 |
| src/pages/reports/ReportFilters.tsx | 99.46 | 29.41 | 94.73 | 1 |
| src/components/ui/Badge.tsx | 100 | 100 | 50 | 0 |
| src/components/ui/CycleTypeBadge.tsx | 100 | 100 | 33.33 | 0 |
| src/components/ui/FieldStrokeIcon.tsx | 100 | 100 | 75 | 0 |
| src/components/ui/SlaIndicatorBadge.tsx | 100 | 100 | 80 | 0 |
| src/components/ui/formControlChrome.tsx | 100 | 100 | 80 | 0 |
| src/lib/roleLabels.ts | 100 | 100 | 33.33 | 0 |
| src/lib/skuStickyStack.ts | 100 | 100 | 86.66 | 0 |
| src/lib/storageKey.ts | 100 | 100 | 76.66 | 0 |
| src/lib/taskInbox.ts | 100 | 100 | 66.66 | 0 |
| src/lib/useUnsavedChangesGuard.ts | 100 | 100 | 73.68 | 0 |
| src/pages/admin/levelLabel.ts | 100 | 100 | 50 | 0 |
| src/pages/customer/customerContactValidation.ts | 100 | 100 | 55.55 | 0 |
| src/pages/customer/customerFormShared.ts | 100 | 100 | 80.43 | 0 |
| src/pages/customer/customerValidation.ts | 100 | 100 | 75 | 0 |
| src/pages/quotation/qaRndFieldChrome.tsx | 100 | 100 | 83.33 | 0 |
| src/pages/quotation/qaRndSummaryColumns.tsx | 100 | 100 | 66.66 | 0 |
| src/pages/reports/chartScale.ts | 100 | 100 | 81.81 | 0 |
| src/pages/reports/donutGeometry.ts | 100 | 100 | 88.88 | 0 |
| src/pages/reports/useReportQuery.ts | 100 | 50 | 83.33 | 0 |

### backend/users (8 file)

| File | Lines | Functions | Branches | Dòng chưa phủ |
| --- | --- | --- | --- | --- |
| src/services/cognito.js | 60.8 | 65.38 | 65.51 | 127 |
| src/services/validation.js | 61.9 | 66.66 | 23.33 | 32 |
| src/handlers/users.js | 71.71 | 58.33 | 63.33 | 28 |
| src/lib/http.js | 68.75 | 100 | 44.44 | 10 |
| src/index.js | 79.48 | 100 | 85.71 | 8 |
| src/handlers/roles.js | 62.5 | 0 | 100 | 3 |
| src/middleware/auth.js | 96.77 | 100 | 85.71 | 2 |
| src/lib/request.js | 100 | 100 | 33.33 | 0 |

### backend/customer (17 file)

| File | Lines | Functions | Branches | Dòng chưa phủ |
| --- | --- | --- | --- | --- |
| src/services/customers.js | 8.37 | 0 | 100 | 208 |
| src/services/contacts.js | 55.3 | 58.33 | 89.28 | 101 |
| src/services/mappers.js | 29.45 | 22.22 | 75 | 91 |
| src/handlers/contacts.js | 13.97 | 0 | 100 | 80 |
| src/services/validation.js | 82.6 | 85.29 | 65.31 | 80 |
| src/services/sales.js | 31.81 | 20 | 40 | 60 |
| src/services/history.js | 9.43 | 0 | 100 | 48 |
| src/handlers/customers.js | 25.45 | 0 | 100 | 41 |
| src/services/access.js | 51.11 | 50 | 66.66 | 22 |
| src/handlers/sales.js | 53.65 | 33.33 | 62.5 | 19 |
| src/lib/request.js | 73.68 | 100 | 45 | 15 |
| src/middleware/auth.js | 90.85 | 89.47 | 62.29 | 15 |
| src/lib/cognito.js | 82.75 | 66.66 | 84.61 | 10 |
| src/handlers/history.js | 50 | 0 | 100 | 7 |
| src/index.js | 85.71 | 100 | 22.72 | 7 |
| src/lib/actor.js | 40 | 0 | 100 | 6 |
| src/lib/http.js | 93.33 | 100 | 81.81 | 2 |

### backend/quotation (41 file)

| File | Lines | Functions | Branches | Dòng chưa phủ |
| --- | --- | --- | --- | --- |
| src/handlers/quotations.js | 53.3 | 41.66 | 84.37 | 99 |
| src/services/mappers.js | 84.31 | 75 | 52.63 | 64 |
| src/services/sqlHelpers.js | 38.96 | 50 | 100 | 47 |
| src/handlers/lineItems.js | 60.18 | 60 | 61.53 | 43 |
| src/services/lineItems.js | 85 | 75 | 96.66 | 42 |
| src/handlers/history.js | 28.3 | 0 | 100 | 38 |
| src/middleware/auth.js | 83.63 | 80.76 | 88.88 | 36 |
| src/services/validation.js | 93.01 | 86.84 | 89.17 | 35 |
| src/handlers/tasks.js | 33.33 | 0 | 100 | 32 |
| src/handlers/attachments.js | 32.6 | 0 | 100 | 31 |
| src/services/revisions.js | 16.21 | 0 | 100 | 31 |
| src/services/previousCycle.js | 61.33 | 80 | 77.27 | 29 |
| src/services/quotations.js | 96.08 | 95.45 | 90.42 | 28 |
| src/services/tasks.js | 93.33 | 100 | 79.62 | 27 |
| src/services/history.js | 19.35 | 0 | 100 | 25 |
| src/services/workflow.js | 45.65 | 33.33 | 66.66 | 25 |
| src/services/access.js | 82.94 | 76.92 | 96.66 | 22 |
| src/services/cycles.js | 55.26 | 20 | 100 | 17 |
| src/services/qaRndLinePayload.js | 95.81 | 100 | 91.37 | 17 |
| src/lib/request.js | 74.5 | 66.66 | 78.57 | 13 |
| src/services/references.js | 86.86 | 88.88 | 52.38 | 13 |
| src/handlers/reports.js | 62.5 | 40 | 100 | 12 |
| src/services/reports.js | 97.07 | 93.33 | 86.84 | 11 |
| src/handlers/payloads.js | 77.77 | 66.66 | 100 | 10 |
| src/services/rndLineColumns.js | 94.32 | 90.9 | 87.87 | 8 |
| src/handlers/customerQuotations.js | 50 | 0 | 100 | 7 |
| src/services/attachments.js | 97.66 | 94.44 | 93.33 | 7 |
| src/services/printForm.js | 98.51 | 95.65 | 93.78 | 7 |
| src/services/lineItemBm02.js | 98.88 | 96.77 | 91.07 | 6 |
| src/services/qaLineColumns.js | 94.44 | 87.5 | 83.87 | 5 |
| src/services/lineItemQa.js | 80 | 0 | 100 | 4 |
| src/index.js | 97.7 | 100 | 65.85 | 2 |
| src/lib/workflowLocks.js | 96.61 | 100 | 93.33 | 2 |
| src/services/aggregate.js | 97.93 | 83.33 | 91.66 | 2 |
| src/services/quotationLanding.js | 97.7 | 50 | 100 | 2 |
| src/handlers/print.js | 94.11 | 100 | 75 | 1 |
| src/services/lineItemExecutor.js | 99.61 | 100 | 94.11 | 1 |
| src/lib/quotationKey.js | 100 | 100 | 33.33 | 0 |
| src/services/quotationListOrder.js | 100 | 100 | 80 | 0 |
| src/services/similar.js | 100 | 100 | 86.66 | 0 |
| src/services/sla.js | 100 | 100 | 83.33 | 0 |

### backend/configuration (4 file)

| File | Lines | Functions | Branches | Dòng chưa phủ |
| --- | --- | --- | --- | --- |
| src/middleware/auth.js | 81.48 | 86.66 | 59.57 | 25 |
| src/lib/request.js | 80 | 100 | 60 | 4 |
| src/index.js | 93.75 | 100 | 88.23 | 2 |
| src/lib/http.js | 100 | 100 | 80 | 0 |

### backend/s3 (6 file)

| File | Lines | Functions | Branches | Dòng chưa phủ |
| --- | --- | --- | --- | --- |
| src/lib/request.js | 55 | 100 | 33.33 | 9 |
| src/services/storagePolicy.js | 88.73 | 100 | 90.9 | 8 |
| src/handlers/internal.js | 92.68 | 100 | 82.6 | 6 |
| src/services/quotationAccess.js | 91.07 | 66.66 | 53.33 | 5 |
| src/services/presign.js | 96.96 | 100 | 61.53 | 2 |
| src/lib/http.js | 100 | 100 | 80 | 0 |

### backend/file-generator (5 file)

| File | Lines | Functions | Branches | Dòng chưa phủ |
| --- | --- | --- | --- | --- |
| src/tableFit.js | 95.51 | 92.3 | 82.43 | 7 |
| src/templates.js | 93 | 100 | 77.77 | 7 |
| src/index.js | 94.82 | 100 | 90.69 | 6 |
| src/storage.js | 96.77 | 100 | 91.3 | 2 |
| src/validate.js | 95.83 | 100 | 90.47 | 2 |
