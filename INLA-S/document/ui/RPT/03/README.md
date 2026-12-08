# RPT-03 — Báo cáo hiệu suất phòng ban

| Screen ID | Route | Code |
|-----------|-------|------|
| RPT-03 | `/reports/departments` | `frontend/src/pages/reports/ReportPages.tsx` → `ReportDeptPage` |

API: `GET /reports/departments` (`backend/quotation/openapi.yaml`, schema `DepartmentsReportResponse`). SALES nhận 403. Các role khác thấy task của mọi báo giá trừ nháp. Kỳ báo cáo: báo giá tạo trong kỳ và task hoàn thành (`completedAt`) trong kỳ, mặc định 30 ngày gần nhất.

## Số liệu mỗi phòng (một dòng mỗi loại task có ≥ 1 task hoàn thành)

| Hiển thị | Nguồn | Ghi chú |
|---|---|---|
| Tên phòng | `taskTypeLabel(taskType)`: «QA / R&D đánh giá», «Tổng hợp báo giá», «Chốt kết quả» | Loại task lạ → `departmentLabel` của API |
| «{trung bình} / {SLA} giờ SLA» | `avgDurationHours` (hoàn thành − bắt đầu), `avgSlaHours` | Giờ lịch 24/7 (user chốt 2026-12-08, không tính theo giờ làm việc), giống SLA; 1 chữ số thập phân; null → «—» |
| «{n} task hoàn thành · {k} task trễ hạn ({%})» | `completedTasks`, `overSlaCount` (hoàn thành sau `sla_deadline_at`) | % = k / n |
| Badge «Vượt định mức», nền đỏ nhạt, thanh đỏ | `avgDurationHours > avgSlaHours` | User chốt 2026-12-08. Có task trễ nhưng trung bình trong SLA thì **không** vượt; số task trễ hiện riêng |

## Biểu đồ thanh có vạch định mức (`SlaDepartmentBars`)

- Chú giải trên cùng: thanh màu thương hiệu = thời gian xử lý trung bình; thanh đỏ = vượt định mức; vạch đứng màu chữ đậm = định mức SLA trung bình.
- Thang chung cho mọi dòng = giá trị lớn nhất (thực tế hoặc SLA) + 10%, tối thiểu 1 giờ. Thanh và vạch tỷ lệ theo thang này.
- Không có SLA → không vẽ vạch. Không có thời gian trung bình → thanh rỗng.

## Bố cục

1. Thanh tab báo cáo, tiêu đề «Báo cáo hiệu suất phòng ban», dòng mô tả.
2. Bộ lọc (`ReportFilters` variant `departments`): khoảng ngày, «Phòng ban» (API nhận `department`); «Tình trạng SLA», «Công đoạn» bị khóa, tooltip «Chưa hỗ trợ».
3. Khối «Thời gian xử lý trung bình theo phòng ban so với Định mức SLA», phụ đề «Đơn vị: giờ — dữ liệu trung bình trong kỳ báo cáo»: biểu đồ trên.

## Trạng thái

- Đang tải: skeleton (`ReportLoadingBlock`).
- Rỗng (không phòng nào có task hoàn thành): «Không có dữ liệu» (`ReportEmptyState`).
- Lỗi API, gồm 403 cho SALES: thông báo đỏ (`ReportErrorBanner`).

## Đã biết, chưa xử lý

- Nhãn phòng ban của API (`DEPARTMENT_LABELS` ở `services/reports.js`: «QA / R&D», «Tổng hợp», «Sales chốt kết quả») khác thuật ngữ app; màn hình dùng `taskTypeLabel`.
- Thiết kế lại (hàng KPI tổng, biểu đồ kiểu mới): chờ chọn phương án mockup.
