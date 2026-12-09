# RPT-03 — Báo cáo hiệu suất phòng ban

| Screen ID | Route | Code |
|-----------|-------|------|
| RPT-03 | `/reports/departments` | `frontend/src/pages/reports/ReportPages.tsx` → `ReportDeptPage` |

API: `GET /reports/departments` (`backend/quotation/openapi.yaml`, schema `DepartmentsReportResponse`). SALES nhận 403. Các role khác thấy task của mọi báo giá trừ nháp. Kỳ báo cáo: task hoàn thành (`completed_at`) trong kỳ, không xét ngày tạo báo giá (`periodAnchor = taskCompletedAt`, user chốt 2026-12-08); mặc định 30 ngày gần nhất. Dòng mô tả của màn ghi «Kỳ báo cáo tính theo ngày hoàn thành task.»

## Hàng KPI tổng (phương án A, user chọn 2026-12-08)

Cộng từ các phòng có task hoàn thành (không cần field API mới):

| Thẻ | Giá trị | Dòng phụ |
|---|---|---|
| Task hoàn thành | Σ `completedTasks` | «trong kỳ, {k} phòng ban» |
| Đúng hạn (xanh lá) | (Σ completed − Σ overSla) / Σ completed | «{đúng hạn} / {tổng} task» |
| Trễ hạn (đỏ) | Σ `overSlaCount` | «task · {%}» |
| Phòng vượt định mức | «{x} / {k}» | tên các phòng vượt, hoặc «Không có phòng nào» |

## Số liệu mỗi phòng (một dòng mỗi loại task có ≥ 1 task hoàn thành)

| Hiển thị | Nguồn | Ghi chú |
|---|---|---|
| Tên phòng | `taskTypeLabel(taskType)`: «QA / R&D đánh giá», «Tổng hợp báo giá», «Chốt kết quả» | Loại task lạ → `departmentLabel` của API |
| Số giờ trung bình (trong thanh) và «SLA {SLA} giờ» | `avgDurationHours` (hoàn thành − bắt đầu), `avgSlaHours` | Giờ lịch 24/7 (user chốt 2026-12-08, không tính theo giờ làm việc), giống SLA; 1 chữ số thập phân; null → «—» |
| «{n} task hoàn thành · {k} task trễ hạn ({%})» (cùng dòng với SLA) | `completedTasks`, `overSlaCount` (hoàn thành sau `sla_deadline_at`) | % = k / n |
| Nhãn «Vượt định mức» (đỏ) / «Trong định mức» (xanh lá), thanh cùng màu | `avgDurationHours > avgSlaHours` | User chốt 2026-12-08. Có task trễ nhưng trung bình trong SLA thì **không** vượt; số task trễ hiện riêng |

## Biểu đồ thanh có vạch định mức (`SlaDepartmentBars`, phương án A)

- Chú giải trên cùng: thanh cam sáng = trung bình trong định mức; thanh cam đậm = vượt định mức; vạch đứng 3px màu chữ đậm = định mức SLA trung bình.
- Màu tông cam (`SLA_COLORS` trong `reportMappers.ts`: `--color-chart-3` / `--color-chart-1`), bóng kiểu glossy (`chartGloss.ts`: gradient cùng tông sáng → màu gốc → đậm, vệt sáng mép, bóng đổ nhẹ cùng màu; mọi màu từ token, không mã hex); rãnh xám nhạt; thanh cao 22px bo tròn.
- Số giờ («14,2 giờ») ghi trắng ở cuối thanh; thanh ngắn hơn 14% thang thì ghi chữ đậm ngay sau thanh.
- Thang chung cho mọi dòng = giá trị lớn nhất (thực tế hoặc SLA) + 10%, tối thiểu 1 giờ (`chartScale.ts`). Trục giờ dưới cùng, bước tròn giờ (1, 2, 3, 4, 6, 12, 24, 48…), tối đa 6 khoảng.
- Không có SLA → không vẽ vạch. Không có thời gian trung bình → không có thanh, ghi «—».

## Bố cục

1. Thanh tab báo cáo, tiêu đề «Báo cáo hiệu suất phòng ban», dòng mô tả.
2. Bộ lọc (`ReportFilters` variant `departments`): khoảng ngày, «Phòng ban» (API nhận `department`); «Tình trạng SLA», «Công đoạn» bị khóa, tooltip «Chưa hỗ trợ».
3. Hàng 4 thẻ KPI (2 cột trên tablet, 1 cột trên điện thoại).
4. Khối «Thời gian xử lý trung bình so với định mức SLA», phụ đề «Đơn vị: giờ (giờ lịch 24/7) — trung bình các task hoàn thành trong kỳ»: biểu đồ trên.

## Trạng thái

- Đang tải: skeleton (`ReportLoadingBlock`).
- Rỗng (không phòng nào có task hoàn thành): «Không có dữ liệu» (`ReportEmptyState`).
- Lỗi API, gồm 403 cho SALES: thông báo đỏ (`ReportErrorBanner`).

## Đã biết, chưa xử lý

- Nhãn phòng ban của API (`DEPARTMENT_LABELS` ở `services/reports.js`: «QA / R&D», «Tổng hợp», «Sales chốt kết quả») khác thuật ngữ app; màn hình dùng `taskTypeLabel`.
