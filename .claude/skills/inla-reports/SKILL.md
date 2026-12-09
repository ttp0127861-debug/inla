---
name: inla-reports
description: Nghiệp vụ, hợp đồng API và bản đồ code của màn Báo cáo INLA-S (RPT-01..04, `/reports/*`, `GET /reports/*` ở backend quotation). Nạp khi làm bất kỳ việc gì với báo cáo: sửa giao diện, số liệu, bộ lọc, API, đặc tả. Luôn nạp kèm skill `inla-ux-design`.
---

# Báo cáo INLA-S (RPT-01..04)

Nạp skill này cùng `inla-ux-design` mỗi khi việc chạm báo cáo. Theo `CLAUDE.md`, trước khi sửa vẫn phải đọc rule của từng vùng (`INLA-S/frontend/.cursor/rules/*.mdc`, `INLA-S/backend/quotation/.cursor/rules/*.mdc`, `backend/db/SCHEMA.md` khi viết SQL).

Mục **Hiện trạng** dưới đây là ảnh chụp ngày 2026-12-08. Đọc lại code trước khi dựa vào nó; code thay đổi thì code đúng, rồi sửa skill này.

## Nguồn sự thật

| Cần biết | Đọc |
|---|---|
| Hợp đồng API (field, kiểu, nullable) | `INLA-S/backend/quotation/openapi.yaml`: path `/reports/*`, schema `*ReportResponse`, `ReportPeriodMeta`, `DepartmentReportRow`, `ResubmitMonthlyPoint` |
| Cách tính số liệu | `INLA-S/backend/quotation/src/services/reports.js` (SQL), `src/handlers/reports.js`, `parseReportFilters` trong `src/services/validation.js` |
| Màn hình | `INLA-S/document/Screen_Inventory_Quotation_Management_MVP.md` mục «9. Reporting Screens»; `document/ui/RPT/{NN}/` khi đã có |
| Quyền xem | `INLA-S/document/Role_Permission_Matrix_Quotation_Management_MVP.md`, `frontend/src/auth/routeAccess.ts` (`reportPatterns`) |
| Câu hỏi chưa chốt | `INLA-S/document/Open_Questions_Assumptions_Quotation_Management_MVP.md` OQ-RPT-01..06 |
| Workflow hiện hành | `INLA-S/document/spec-deltas/` (mới nhất thắng đặc tả gốc), nhất là `2026-12-08-sales-closing.md` (QUO-13), `2026-12-08-remove-director-accounting.md` |

## Bốn báo cáo

| Màn | Route frontend | API | Nội dung |
|---|---|---|---|
| RPT-01 Báo cáo vận hành | `/reports` | `GET /reports/operations` | `total`, `byWorkflowStatus[]` theo thứ tự draft → qa_rnd_review → executor_consolidation → approved → rejected → closed → cancelled |
| RPT-02 Kết quả kinh doanh | `/reports/business` | `GET /reports/business` | Theo báo giá: `sent = won + lost` (báo giá `closed` có kết quả), `won`, `lost`, `winRate`. Theo SKU (tỷ lệ thắng chính, OQ-RPT-05 chốt 2026-12-08): `skuSent`, `skuWon`, `skuLost`, `skuWinRate` từ `quotation_line_execution.sales_won`, bỏ SKU EXECUTOR từ chối và báo giá chốt trước `059` |
| RPT-03 Hiệu suất phòng ban | `/reports/departments` | `GET /reports/departments` | Mỗi loại task đã hoàn thành: `completedTasks`, `avgDurationHours` (started → completed), `avgSlaHours`, `overSlaCount` (hoàn thành sau deadline) |
| RPT-04 Tỷ lệ Re-submit | `/reports/resubmit` | `GET /reports/resubmit` | Theo các vòng gửi trong kỳ: `submittedQuotations`, `quotationsWithResubmit`, `avgResubmitRate`, `avgCyclesPerQuotation` (vòng / báo giá), `monthlySeries[]` theo tháng `submitted_at` |

Mọi response có `fromDate`, `toDate`, `periodAnchor` (`ReportPeriodMeta`).

## Luật chung của API

- Query: `fromDate`, `toDate` dạng `YYYY-MM-DD`, mặc định 30 ngày gần nhất (UTC, OQ-RPT-02); `fromDate > toDate` → 400. `department` = một `task_type` hoặc `all`.
- Mốc kỳ báo cáo (`periodAnchor`, user chốt 2026-12-08), mỗi màn ghi mốc trong dòng mô tả:
  - RPT-01: `quotations.created_at` (`quotationCreatedAt`).
  - RPT-02: ngày Sales chốt = `max(action_at)` của sự kiện `close` trong `quotation_workflow_events` (`quotationClosedAt`). Báo giá đóng bằng migration `059` mang ngày chạy migration.
  - RPT-03: chỉ `quotation_tasks.completed_at` (`taskCompletedAt`).
  - RPT-04: `workflow_cycles.submitted_at` (`cycleSubmittedAt`).
- Phạm vi dữ liệu (`buildQuotationScope`): SALES chỉ thấy báo giá mình là `sales_owner_username` (OQ-RPT-03); các role đọc khác (QA, R&D, EXECUTOR, ACCOUNTING, DIRECTOR, ADMIN) thấy mọi báo giá trừ nháp. RPT-03 trả 403 cho SALES.
- Nhãn phòng ban: `qa_rnd_review` «QA / R&D», `executor_consolidation` «Tổng hợp», `sales_closing` «Sales chốt kết quả».
- Tỷ lệ trả về dạng phân số 0..1, frontend tự đổi sang %.

## Bản đồ code frontend (`INLA-S/frontend/src/`)

| File | Vai trò |
|---|---|
| `api/reports.ts` | Kiểu response, `buildReportQuery`, `fetch*Report`, `reportsErrorMessage` |
| `pages/reports/ReportPages.tsx` | 4 trang `ReportOpsPage`, `ReportBusinessPage`, `ReportDeptPage`, `ReportResubmitPage` |
| `pages/reports/ReportShared.tsx` | `ReportNav`, `KpiCard`, `ReportSection`, trạng thái tải / rỗng / lỗi, biểu đồ SVG tự vẽ (`DonutChart` (hình học ở `donutGeometry.ts`), `VerticalBarChart`, `RevenueBarChart`, `ResubmitMonthlyColumns`, `SlaDepartmentBars`), `OperationsDetailTable` |
| `pages/reports/ReportFilters.tsx` | Bộ lọc theo `variant` (`ops`, `business`, `departments`, `resubmit`) và role |
| `pages/reports/reportConstants.ts` | `ReportFilterState`, khoảng ngày mặc định, `REPORT_NAV`, danh sách phòng ban |
| `pages/reports/reportMappers.ts` | Response → view model, định dạng số, kiểm «rỗng» |
| `pages/reports/useReportQuery.ts` | Hook tải dữ liệu |
| `App.tsx`, `auth/routeAccess.ts`, `components/ui/Sidebar.tsx` | Route, quyền route, mục menu «Báo cáo» |

## Hiện trạng cần kiểm khi bắt đầu (2026-12-08)

1. **Bộ lọc chưa có API:** `ReportFilterState` có `workflowStatus`, `cycleType`, `outcome`, `salesStaff`, `customerGroup`, `slaStatus`, `stage`, `triggerSource`, `assignee`, `currentStatus`, nhưng API chỉ nhận `fromDate`, `toDate`, `department`. Các ô đó hiện ra ở trạng thái khóa (`FilterSelect unsupported`, tooltip «Chưa hỗ trợ»). Muốn dùng thì thêm vào API (openapi + handler + frontend cùng việc); không dùng thì cân nhắc ẩn. Hỏi user chọn.
2. **Lệch hợp đồng:** frontend khai `recentLostOutcomes?` trong `BusinessReportResponse`, nhưng `openapi.yaml` không có field này.
3. **Bảng chi tiết RPT-01 tải phía client:** `loadOperationsDetailRows` gọi `GET /quotations?pageSize=100`, lọc theo ngày ở client, rồi gọi `GET /quotations/{code}` cho tối đa 50 báo giá. Chậm, thiếu dữ liệu khi có hơn 100 báo giá, và lệch phạm vi với số liệu tổng. Sửa đúng là thêm dữ liệu chi tiết vào API báo cáo.
4. `ReportTableFooter` có `totalPages = 4` mặc định: kiểm xem có phải phân trang giả không.
5. Biểu đồ dùng token `--color-chart-1..5` (tông cam đơn sắc, bóng glossy qua `chartGloss.ts`, theo mẫu khách gửi 2026-12-09) trong `tokens.css`; `OUTCOME_COLORS`, `SLA_COLORS` ở `reportMappers.ts`. Thẻ KPI thành công/thất bại vẫn viền xanh lá/đỏ.
6. Không có thư viện biểu đồ; mọi biểu đồ là SVG tự vẽ.
7. Đặc tả màn: có `INLA-S/document/ui/RPT/01/`, `RPT/02/`, `RPT/03/`, `RPT/04/` (đủ 4 màn).
8. RPT-01: cột biểu đồ trạng thái dùng màu và nhãn của badge trạng thái (`WorkflowStatusBarChart`), làm ngày 2026-12-08.
9. RPT-02: tỷ lệ thắng theo SKU (hàng KPI «Theo SKU» + «Theo báo giá» chỉ số lượng), làm ngày 2026-12-08. Donut phương án A (khúc bo tròn có khe, màu badge chuyển sáng → đậm, giữa là tỷ lệ thắng). Khối «5 lý do thất bại gần nhất» vẫn chờ `recentLostOutcomes`.
10. RPT-03: sửa thang thanh SLA theo dữ liệu (trước cố định 5 giờ), hiện số task hoàn thành / trễ, «Vượt định mức» theo trung bình, null → «—», tên phòng theo `taskTypeLabel`, làm ngày 2026-12-08. Thiết kế lại phương án A (hàng KPI tổng + thanh định mức bóng màu badge, trục giờ, `chartScale.ts`).
11. RPT-04: KPI đúng nghĩa (đã gửi, % phải gửi lại kèm x / n, số vòng trên mọi báo giá); phương án B: cột số báo giá gửi mỗi tháng, phần đáy xanh đậm là báo giá phải gửi lại, đủ tháng trong kỳ, tháng trống «—»; kỳ theo ngày gửi vòng. Làm ngày 2026-12-08.

## Quyết định thuộc về user (hỏi, không tự chọn)

- OQ-RPT-01 xuất Excel/PDF; OQ-RPT-06 giá trị Won lấy từ chu kỳ nào; đổi mốc kỳ của bất kỳ báo cáo nào; thêm hay bỏ chỉ số.
- RPT-03 «Vượt định mức» = thời gian trung bình > SLA trung bình (đã chốt 2026-12-08, không phải «có task trễ»).
- RPT-04 «Số vòng trung bình» tính trên mọi báo giá đã gửi (đã chốt 2026-12-08). Mốc kỳ: đã chốt từng báo cáo ngày 2026-12-08 (xem «Luật chung của API»).
- Thời gian xử lý và SLA tính theo giờ lịch 24/7, không phải giờ làm việc (đã chốt 2026-12-08).
- Thêm thư viện biểu đồ (ảnh hưởng bundle) hay giữ SVG tự vẽ.
- **API báo cáo mới:** hỏi đặt ở module nào (đang ở `backend/quotation`; có thể tách module riêng như `configuration`), kèm phương án. Không tự xếp.

## Quy trình

1. Nạp `inla-ux-design`, đọc các nguồn ở trên và đặc tả màn nếu đã có.
2. Đổi giao diện đáng kể → làm mockup trong artifact Design, user duyệt rồi mới code (chi tiết ở `inla-ux-design`).
3. Đổi field hoặc chỉ số → sửa `openapi.yaml`, `services/reports.js` + handler, test backend, `api/reports.ts` và trang trong **cùng một việc**.
4. Viết hoặc cập nhật `INLA-S/document/ui/RPT/{NN}/README.md` (theo skill `frontend-screen-ui-spec`): bố cục, chỉ số và công thức, bộ lọc, trạng thái tải / rỗng / lỗi, quyền theo role.
5. Báo cáo **không cần SIT** (user chốt 2026-12-08). Kiểm theo `CLAUDE.md`: frontend `npm test`, `npm run lint`, `npm run build`; backend `quotation` `npm test` khi có sửa. Thêm test vitest cho mapper và định dạng số; thêm test backend cho SQL hoặc phạm vi theo role khi đổi.
6. Kiểm bằng mắt theo `inla-ux-design` trước khi báo xong.
