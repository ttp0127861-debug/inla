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
4. Khối «Chi tiết vận hành báo giá»: bảng gồm Mã Báo giá (link), Khách hàng, Loại vòng (`CycleTypeBadge`), Trạng thái workflow (`WorkflowStatusBadge`), Trạng thái SLA (`SlaIndicatorBadge`).

## Biểu đồ cột theo trạng thái (`WorkflowStatusBarChart`)

- Mỗi trạng thái có ít nhất 1 báo giá là một cột, theo thứ tự API: Bản nháp → QA / R&D đánh giá → Tổng hợp báo giá → Đã phê duyệt → Từ chối phê duyệt → Đã kết thúc → Đã hủy. Trạng thái có 0 báo giá không hiện cột.
- Số lượng ghi trên đỉnh cột; chiều cao cột tỷ lệ với số lượng (cột cao nhất 192px, tối thiểu 8px).
- **Màu cột = màu badge của trạng thái** (`workflowStatusVariantClass`, cùng nguồn với `WorkflowStatusBadge`): nền cột là nền badge, viền trên 3px là màu chữ của badge để cột nền nhạt vẫn rõ trên nền trắng.

  | Trạng thái | Màu |
  |---|---|
  | Bản nháp | xám |
  | Đã kết thúc | xám, chữ đậm hơn |
  | QA / R&D đánh giá, Tổng hợp báo giá | xanh |
  | Đã phê duyệt | xanh lá |
  | Từ chối phê duyệt, Đã hủy | đỏ |

- **Nhãn dưới cột là badge trạng thái** (`WorkflowStatusBadge`), giống badge trong bảng chi tiết và danh sách báo giá.
- Đổi màu badge trạng thái ở `quotationLabels.ts` thì cột đổi theo.

## Trạng thái

- Đang tải: skeleton (`ReportLoadingBlock`).
- Không có báo giá trong kỳ: «Không có dữ liệu» / «Không có bản ghi trong khoảng thời gian đã chọn.» (`ReportEmptyState`).
- Lỗi API: thông báo đỏ (`ReportErrorBanner`); lỗi mạng: «Không kết nối được máy chủ báo cáo.».

## Đã biết, chưa xử lý

- Bảng chi tiết lấy từ `details` của `GET /reports/operations` (cùng kỳ, phòng ban, phạm vi quyền với tổng), tối đa 50 báo giá mới nhất, chưa phân trang. Khi kỳ có hơn 50 báo giá, phụ đề ghi «Hiển thị N trong tổng số M».
- Cột «Thời gian đã xử lý» đã bị bỏ vì `GET /reports/operations` chưa trả trường thời gian xử lý; sẽ thêm lại khi API có trường này.
