# RPT-02 — Báo cáo kết quả kinh doanh

| Screen ID | Route | Code |
|-----------|-------|------|
| RPT-02 | `/reports/business` | `frontend/src/pages/reports/ReportPages.tsx` → `ReportBusinessPage` |

API: `GET /reports/business` (`backend/quotation/openapi.yaml`, schema `BusinessReportResponse`). Mọi role vào được; dữ liệu theo phạm vi: SALES chỉ thấy báo giá mình phụ trách, các role khác thấy mọi báo giá trừ nháp. Kỳ báo cáo lọc theo **ngày Sales chốt** báo giá (`periodAnchor = quotationClosedAt`, user chốt 2026-12-08): sự kiện `close` mới nhất trong `quotation_workflow_events`, không theo ngày tạo. Mặc định 30 ngày gần nhất. Báo giá được chuyển sang `closed` bằng migration `059` có ngày chốt là ngày chạy migration. Dòng mô tả của màn ghi «Kỳ báo cáo tính theo ngày Sales chốt báo giá.»

## Chỉ số

Chỉ đếm báo giá `closed` có kết quả `won` / `lost` (Sales đã chốt, QUO-13).

**Theo SKU (hàng chính, OQ-RPT-05 chốt 2026-12-08):**

| Thẻ | Giá trị | Dòng phụ |
|---|---|---|
| SKU đã chốt | `skuSent` = `skuWon` + `skuLost` | «SKU có kết quả won / lost»; 0 SKU → «Chưa có SKU chốt kết quả trong kỳ» |
| SKU thành công (Won) | `skuWon` | «Tỷ lệ thắng {skuWinRate}» |
| SKU thất bại (Lost) | `skuLost` | «Tỷ lệ thua {skuLost / skuSent}» |

- Mỗi SKU là kết quả Sales chốt trên dòng sản phẩm (`quotation_line_execution.sales_won`).
- Không đếm SKU bị từ chối ở bước Tổng hợp báo giá (không có kết quả).
- Không đếm báo giá chốt trước khi có kết quả theo SKU (trước migration `059`). Vì vậy ở kỳ cũ số SKU có thể ít hơn số báo giá. Màn hình ghi chú điều này ngay dưới tiêu đề «Theo SKU».
- Tỷ lệ hiện `%` với 1 chữ số thập phân (`37,5%`); `skuSent = 0` → «—».

**Theo báo giá (hàng phụ, chỉ số lượng, không có tỷ lệ):**

| Thẻ | Giá trị | Dòng phụ |
|---|---|---|
| Báo giá đã chốt | `sent` = `won` + `lost` | «báo giá có kết quả» |
| Báo giá thành công | `won` | «có ít nhất 1 SKU thành công» |
| Báo giá thất bại | `lost` | «mọi SKU đều thất bại» |

API vẫn trả `winRate` (theo báo giá); màn hình không hiện để tránh hai tỷ lệ thắng.

## Bố cục

1. Thanh tab báo cáo, tiêu đề «Báo cáo kết quả kinh doanh», dòng mô tả.
2. Bộ lọc (`ReportFilters` variant `business`): khoảng ngày; «Kết quả», «Nhóm khách hàng» và «Nhân viên kinh doanh» (chỉ ADMIN, DIRECTOR) bị khóa, tooltip «Chưa hỗ trợ» (API chưa nhận).
3. «Theo SKU»: ghi chú phạm vi, 3 thẻ KPI (đã chốt trung tính, thành công xanh lá, thất bại đỏ).
4. «Theo báo giá»: 3 thẻ KPI trung tính.
5. Hai khối cạnh nhau (một cột trên mobile):
   - «Tỷ lệ SKU thành công / thất bại»: donut (mục dưới). Ẩn khi `skuSent = 0`.
   - «5 lý do thất bại gần nhất» (xem «Đã biết, chưa xử lý»).

## Donut tỷ lệ SKU (`DonutChart`, phương án A user chọn 2026-12-08)

- Vòng 232px, khúc dày 30px, đầu vuông, khe trắng mảnh 3px giữa các khúc; khúc «Thành công» bắt đầu ở đỉnh, chạy theo chiều kim đồng hồ, rồi đến «Thất bại». Chỉ một khúc có giá trị → vòng kín, không khe. Khúc 0 không vẽ.
- Màu theo mẫu khách gửi 2026-12-09 (biểu đồ tông cam đơn sắc, bóng kiểu glossy (`chartGloss.ts`: gradient cùng tông sáng → màu gốc → đậm, vệt sáng mép, bóng đổ nhẹ cùng màu; mọi màu từ token, không mã hex); donut thêm vệt sáng trên nửa ngoài của vòng): thành công cam đậm `--color-chart-1`, thất bại cam nhạt `--color-chart-4`, nền nhãn `--color-chart-5`; `DONUT_COLORS` trong `reportMappers.ts` (chỉ donut; các báo cáo khác giữ màu badge), token ở `tokens.css`. Nhãn và số ở chú giải mang nghĩa, không chỉ màu.
- Giữa vòng: tỷ lệ thắng theo SKU (chữ cam đậm, «—» khi chưa có SKU), «Tỷ lệ thắng», «{skuSent} SKU đã chốt».
- Chú giải bên phải (xuống dưới khi hẹp): nhãn kiểu badge, «{n} SKU · {%}», thanh tiến độ cùng màu trên nền badge.
- `aria-label` của SVG đọc đủ: tỷ lệ thắng, từng khúc (số SKU, %), tổng SKU.

## Trạng thái

- Đang tải: skeleton (`ReportLoadingBlock`).
- Rỗng: `sent = 0` → «Không có dữ liệu» (`ReportEmptyState`). Có báo giá chốt nhưng 0 SKU: không coi là rỗng, thẻ SKU hiện 0 và tỷ lệ «—».
- Lỗi API: thông báo đỏ (`ReportErrorBanner`).

## Đã biết, chưa xử lý

- «5 lý do thất bại gần nhất» luôn rỗng vì API chưa trả field; UI hiện câu trung tính «Chưa có lý do thất bại để hiển thị trong kỳ này.», không còn chữ TODO. Backend còn phải làm: frontend đọc `recentLostOutcomes` nhưng API chưa trả field này. Lý do lost có sẵn theo SKU (`quotation_line_execution.sales_lost_reason`).
- Chỉ donut dùng tông cam; thẻ KPI «thành công / thất bại» giữ xanh lá / đỏ theo badge (user chốt 2026-12-09: các báo cáo khác giữ kiểu badge).
