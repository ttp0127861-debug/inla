# RPT-04 — Báo cáo tỷ lệ Re-submit

| Screen ID | Route | Code |
|-----------|-------|------|
| RPT-04 | `/reports/resubmit` | `frontend/src/pages/reports/ReportPages.tsx` → `ReportResubmitPage` |

API: `GET /reports/resubmit` (`backend/quotation/openapi.yaml`, schema `ResubmitReportResponse`). Mọi role vào được; dữ liệu theo phạm vi: SALES chỉ thấy báo giá mình phụ trách, các role khác thấy mọi báo giá trừ nháp. Mặc định 30 ngày gần nhất.

## Mốc thời gian (đã biết, giữ nguyên)

- Số tổng: báo giá **tạo** trong kỳ (`quotations.created_at`) có ít nhất một vòng đã gửi.
- Chuỗi theo tháng: báo giá tạo trong kỳ, tính theo tháng **gửi** vòng (`workflow_cycles.submitted_at`) nằm trong kỳ.
- Hệ quả: báo giá tạo trước kỳ nhưng gửi lại trong kỳ không được đếm. User giữ nguyên ngày 2026-12-08 và sẽ quyết sau (OQ-RPT-05/06, mốc kỳ báo cáo).

## Hàng KPI

| Thẻ | Giá trị | Dòng phụ |
|---|---|---|
| Báo giá đã gửi | `submittedQuotations` | «báo giá tạo trong kỳ đã gửi xử lý» |
| Báo giá phải gửi lại | `avgResubmitRate` (%) = `quotationsWithResubmit / submittedQuotations` | «{x} / {n} báo giá có vòng Re-submit» |
| Số vòng trung bình | `avgCyclesPerQuotation` («1,3 vòng») | «trên mỗi báo giá đã gửi · {x} báo giá phải gửi lại». Trung bình trên **mọi** báo giá đã gửi, không chỉ báo giá có Re-submit (user chốt 2026-12-08) |

## Biểu đồ đường theo tháng (`LineTrendChart`)

- Khối «Tỷ lệ báo giá phải gửi lại theo tháng», phụ đề «% báo giá được gửi trong tháng có vòng Re-submit; «—» = tháng không có báo giá nào được gửi».
- Mỗi tháng trong kỳ một mốc (`monthsInRange`, tối đa 36), kể cả tháng API không trả. Nhãn «T11»; kỳ qua nhiều năm thì «T11/2026».
- Tháng không có báo giá gửi: không vẽ điểm, ghi «—», đường bị ngắt (không vẽ thành 0%).
- Trục %: trần là mốc tròn nhỏ nhất (10, 20, 25, 50, 100%) ≥ tỷ lệ lớn nhất + 10% (`percentScaleMax`); 6 đường lưới chia 5 khoảng đều nên mốc luôn tròn (2/4/5/10/20%). Điểm đầu và cuối lùi vào 28px để nhãn % không đè nhãn trục.
- Màu hành động (`--color-action-primary`), đường dày 3px có bóng mềm, vùng dưới đường tô nhạt dần; điểm tròn rỗng; số % trên mỗi điểm.
- Một tháng duy nhất: điểm ở giữa, không có đường.
- `aria-label` đọc từng tháng: «T10: không có báo giá gửi», «T11: 30,0%».

## Bố cục

1. Thanh tab, tiêu đề «Báo cáo tỷ lệ Re-submit», mô tả «Theo dõi tỷ lệ báo giá phải gửi lại (Re-submit) và số vòng xử lý trung bình.»
2. Bộ lọc (`ReportFilters` variant `resubmit`): khoảng ngày; «Nguồn kích hoạt», «Người phụ trách», «Trạng thái hiện tại» bị khóa, tooltip «Chưa hỗ trợ».
3. Hàng 3 thẻ KPI.
4. Biểu đồ đường theo tháng.

## Trạng thái

- Đang tải: skeleton. Rỗng (không báo giá nào đã gửi): «Không có dữ liệu». Lỗi API: thông báo đỏ.

## Đã biết, chưa xử lý

- Lý do Re-submit (`workflow_cycles.resubmit_reason`, chữ tự do) chưa có trên màn và chưa có trong API.
- Thiết kế lại (B): chờ chọn phương án mockup.
