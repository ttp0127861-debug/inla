# Spec delta — Bước Tổng hợp (EXECUTOR)

| | |
|--|--|
| **Ngày** | 2026-12-08 |
| **Phạm vi** | Workflow sau `qa_rnd_review`, form Tổng hợp (QUO-08), API EXECUTOR, SLA, báo cáo kinh doanh |
| **Thay** | Mục 2 của [2026-12-01](2026-12-01-remove-accounting-and-tab-access.md) (giá trị báo giá cuối) và mọi câu đưa báo giá từ `executor_consolidation` sang `director_review` |

## 1. Workflow

```text
draft → qa_rnd_review → executor_consolidation → approved / rejected
```

- R&D hoàn thành task chung → `executor_consolidation`; task tổng hợp tạo `in_progress`, SLA 2 giờ (mới và re-submit).
- EXECUTOR Hoàn thành kết thúc chu kỳ: ≥ 1 SKU có đơn giá → `approved` (`business_outcome = not_updated`); mọi SKU bị từ chối → `rejected`.
- Không tạo task Giám đốc. Báo giá đã ở `director_review` trước thay đổi này vẫn do Giám đốc quyết định.

## 2. Duyệt giá theo SKU

- Quyền duyệt giá thuộc EXECUTOR. Nhập đơn giá là duyệt SKU.
- Mỗi SKU có nút «Từ chối»; từ chối bắt buộc lý do (nhiều dòng, tối đa 4000 ký tự), SKU bị từ chối không có đơn giá. «Bỏ từ chối» đưa SKU về nhập giá.
- Không còn «Giá trị báo giá cuối» (UI, API, DB). Báo giá chỉ có đơn giá theo từng SKU.

## 3. Lưu và Hoàn thành

| | Lưu | Hoàn thành |
|--|--|--|
| Bật khi | Form khác bản đã lưu | Task `in_progress` và form hợp lệ |
| Luật | Chỉ kiểu dữ liệu, độ dài | Mỗi SKU: đơn giá > 0, hoặc từ chối kèm lý do; VAT 0–100 |
| Tệp | — | Không yêu cầu |

Phần chung giữ: Thuế VAT (mặc định 10), Điều khoản thanh toán (≤ 500), Điều kiện giao hàng (≤ 500), Ghi chú tổng hợp (≤ 4000).

## 4. API

- `GET /quotations/{code}/line-items/{lineNumber}/executor`: dữ liệu EXECUTOR một SKU + chi phí bản in/khuôn của R&D (chỉ đọc).
- `PUT /quotations/{code}/executor/consolidation`: phần chung + mọi SKU trong một lần (`includesExecutorDetail`), cùng khuôn QA / R&D.
- `PUT /quotations/{code}/executor/intake` bị bỏ.
- Báo cáo kinh doanh bỏ `totalWonValue` và thẻ «Tổng giá trị Won».

## 5. Chưa bàn

Re-submit (đơn giá lưu theo dòng, không theo chu kỳ), hiển thị SKU bị từ chối ở các tab khác, dọn dữ liệu Kế toán.
