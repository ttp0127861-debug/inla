# RPT-01 — Báo cáo vận hành

| Screen ID | Route | Code |
|-----------|-------|------|
| RPT-01 | `/reports` | `frontend/src/pages/reports/ReportPages.tsx` → `ReportOpsPage` |

API: `GET /reports/operations` (`backend/quotation/openapi.yaml`, schema `OperationsReportResponse`). Mọi role vào được `/reports` (`routeAccess.ts`, `reportPatterns`); dữ liệu theo phạm vi: SALES chỉ thấy báo giá mình phụ trách, các role khác thấy mọi báo giá trừ nháp. Kỳ báo cáo lọc theo ngày tạo báo giá (`periodAnchor = quotationCreatedAt`, user giữ nguyên ngày 2026-12-08), mặc định 30 ngày gần nhất. Dòng mô tả của màn ghi «Kỳ báo cáo tính theo ngày tạo báo giá.»

## Bố cục

1. Thanh tab báo cáo (`ReportNav`), tiêu đề «Báo cáo vận hành», dòng mô tả.
2. Bộ lọc (`ReportFilters` variant `ops`):
   - khoảng ngày;
   - «Phòng ban» (ẩn với SALES);
   - «Trạng thái quy trình» và «Loại vòng» bị khóa, tooltip «Chưa hỗ trợ» (API chưa nhận các bộ lọc này).
3. Khối «Thống kê số lượng báo giá theo Trạng thái quy trình», phụ đề «Tổng số {total} báo giá trong kỳ»: biểu đồ cột (mục dưới).
4. Khối «Chi tiết vận hành báo giá»: bảng gồm Mã Báo giá (link), Khách hàng, Loại vòng (`CycleTypeBadge`), Trạng thái workflow (`WorkflowStatusBadge`), Trạng thái SLA (`SlaIndicatorBadge`), Thời gian đã xử lý.

## Biểu đồ cột theo trạng thái (`WorkflowStatusBarChart`)

- Mỗi trạng thái có ít nhất 1 báo giá là một cột, theo thứ tự API: Bản nháp → QA / R&D đánh giá → Tổng hợp báo giá → Đã phê duyệt → Từ chối phê duyệt → Đã kết thúc → Đã hủy. Trạng thái có 0 báo giá không hiện cột.
- Số lượng ghi trên đỉnh cột; chiều cao cột tỷ lệ với số lượng (cột cao nhất 192px, tối thiểu 8px).
- **Màu cột:** một màu cam cho cả chuỗi (`--color-chart-3`), bóng kiểu glossy (`chartGloss.ts`: gradient cùng tông sáng → màu gốc → đậm, vệt sáng mép, bóng đổ nhẹ cùng màu; mọi màu từ token, không mã hex), theo mẫu khách gửi 2026-12-09 (tông cam gần màu chủ đạo công ty). Ý nghĩa trạng thái nằm ở nhãn badge dưới cột, không ở màu cột.

- **Nhãn dưới cột là badge trạng thái** (`WorkflowStatusBadge`), giống badge trong bảng chi tiết và danh sách báo giá.

## Trạng thái

- Đang tải: skeleton (`ReportLoadingBlock`).
- Không có báo giá trong kỳ: «Không có dữ liệu» / «Không có bản ghi trong khoảng thời gian đã chọn.» (`ReportEmptyState`).
- Lỗi API: thông báo đỏ (`ReportErrorBanner`); lỗi mạng: «Không kết nối được máy chủ báo cáo.».

## Đã biết, chưa xử lý

- Bảng chi tiết lấy dữ liệu ở trình duyệt (`loadOperationsDetailRows`): 100 báo giá mới nhất, lọc theo ngày, tối đa 50 dòng. Khi kỳ có hơn 50 báo giá, bảng không đủ so với tổng.
- Cột «Thời gian đã xử lý» luôn hiện «—».
