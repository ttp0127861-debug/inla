# RPT-04 — Báo cáo tỷ lệ Re-submit

| Screen ID | Route | Code |
|-----------|-------|------|
| RPT-04 | `/reports/resubmit` | `frontend/src/pages/reports/ReportPages.tsx` → `ReportResubmitPage` |

API: `GET /reports/resubmit` (`backend/quotation/openapi.yaml`, schema `ResubmitReportResponse`). Mọi role vào được; dữ liệu theo phạm vi: SALES chỉ thấy báo giá mình phụ trách, các role khác thấy mọi báo giá trừ nháp. Mặc định 30 ngày gần nhất.

## Mốc thời gian: ngày gửi vòng (user chốt 2026-12-08)

- `periodAnchor = cycleSubmittedAt`. Kỳ lọc theo `workflow_cycles.submitted_at`, không theo ngày tạo báo giá. Báo giá tạo trước kỳ nhưng gửi (hoặc gửi lại) trong kỳ **được** đếm.
- Phạm vi role giữ như cũ: SALES chỉ báo giá mình phụ trách; role khác bỏ báo giá đang ở `draft` (kể cả báo giá đang mở vòng Re-submit chưa gửi).
- Mỗi báo cáo có mốc riêng (RPT-01 ngày tạo, RPT-02 ngày chốt, RPT-03 ngày hoàn thành task); dòng mô tả của từng màn ghi rõ mốc.

## Hàng KPI

| Thẻ | Giá trị | Dòng phụ |
|---|---|---|
| Báo giá đã gửi | `submittedQuotations` = báo giá có ≥ 1 vòng gửi trong kỳ | «báo giá có vòng gửi trong kỳ» |
| Báo giá phải gửi lại | `avgResubmitRate` (%) = `quotationsWithResubmit / submittedQuotations`; `quotationsWithResubmit` = báo giá có vòng `re_submit` gửi trong kỳ | «{x} / {n} báo giá có vòng Re-submit» |
| Số vòng trung bình | `avgCyclesPerQuotation` («1,3 vòng») = số vòng gửi trong kỳ / `submittedQuotations` | «trên mỗi báo giá đã gửi · {x} báo giá phải gửi lại». Trung bình trên **mọi** báo giá đã gửi, không chỉ báo giá có Re-submit (user chốt 2026-12-08) |

## Biểu đồ cột theo tháng (`ResubmitMonthlyColumns`, phương án B, user chọn 2026-12-08)

- Khối «Báo giá được gửi và phần phải gửi lại theo tháng», phụ đề «Cột: số báo giá được gửi trong tháng; phần cam đậm: báo giá có vòng Re-submit; số trên cột: tỷ lệ. «—» = tháng không có báo giá nào được gửi».
- Chú giải trên biểu đồ: «Báo giá được gửi trong tháng» (cam nhạt `--color-chart-5`), «Trong đó phải gửi lại (Re-submit)» (cam đậm `--color-chart-1`).
- Mỗi tháng trong kỳ một cột (`monthsInRange`, tối đa 36), kể cả tháng API không trả. Nhãn «T11»; kỳ qua nhiều năm thì «T11/2026».
- Cột = `submittedQuotations` của tháng; phần đáy = `quotationsWithResubmit`, có số trắng bên trong khi đủ cao (≥ 20px). Trên cột: tỷ lệ («25,0%», cam đậm) và «7/28 báo giá».
- Một báo giá gửi ở nhiều tháng được đếm ở mỗi tháng, nên tổng các cột có thể lớn hơn thẻ «Báo giá đã gửi».
- Tháng không có báo giá gửi: không có cột, ghi «—» (không vẽ thành 0%).
- Trục số báo giá bắt đầu từ 0, bước tròn (1, 2, 5, 10, 20, 25, 50…), tối đa 5 khoảng, trần ≥ giá trị lớn nhất + 15% để chừa chỗ cho nhãn (`countAxis` ở `chartScale.ts`).
- Màu: tông cam theo token `--color-chart-*`, bóng kiểu glossy (`chartGloss.ts`: gradient cùng tông sáng → màu gốc → đậm, vệt sáng mép, bóng đổ nhẹ cùng màu; mọi màu từ token, không mã hex).
- Mỗi cột rộng tối đa 72px; mỗi tháng tối thiểu 88px, nhiều tháng thì khung cuộn ngang.
- `aria-label` đọc từng tháng: «T10: không có báo giá gửi», «T11: 7/28 báo giá phải gửi lại (25,0%)».

## Bố cục

1. Thanh tab, tiêu đề «Báo cáo tỷ lệ Re-submit», mô tả «Theo dõi tỷ lệ báo giá phải gửi lại (Re-submit) và số vòng xử lý trung bình. Kỳ báo cáo tính theo ngày gửi từng vòng.»
2. Bộ lọc (`ReportFilters` variant `resubmit`): khoảng ngày; «Nguồn kích hoạt», «Người phụ trách», «Trạng thái hiện tại» bị khóa, tooltip «Chưa hỗ trợ».
3. Hàng 3 thẻ KPI.
4. Biểu đồ cột theo tháng.

## Trạng thái

- Đang tải: skeleton. Rỗng (không báo giá nào đã gửi): «Không có dữ liệu». Lỗi API: thông báo đỏ.

## Đã biết, chưa xử lý

- Lý do Re-submit (`workflow_cycles.resubmit_reason`, chữ tự do) chưa có trên màn và chưa có trong API.
