# Spec delta — Bỏ bước Giám đốc, xóa dữ liệu Kế toán

| | |
|--|--|
| **Ngày** | 2026-12-08 |
| **Phạm vi** | Workflow, dữ liệu Giám đốc / Kế toán (migration `055`), quyền DIRECTOR / ACCOUNTING, tệp đính kèm, báo cáo, SLA, màn QUO-10, SHR-04, SHR-05 |
| **Thay** | Câu «Báo giá đã ở `director_review` trước thay đổi này vẫn do Giám đốc quyết định» và mục «Chưa bàn: dọn dữ liệu Kế toán» của [2026-12-08-executor-consolidation](2026-12-08-executor-consolidation.md); mọi câu còn nhắc bước Giám đốc, form Phê duyệt hoặc dữ liệu Kế toán |

## 1. Workflow

```text
draft → qa_rnd_review → executor_consolidation → approved / rejected
```

- Không còn trạng thái và task `director_review`. Luật bước Tổng hợp: xem [2026-12-08-executor-consolidation](2026-12-08-executor-consolidation.md).
- Báo giá đang ở `director_review` (hoặc còn sót `accounting_review`) được đưa về `executor_consolidation` (migration `055`). Task Executor của chu kỳ hiện tại mở lại `in_progress`, SLA tính lại từ lúc migrate.

## 2. Dữ liệu bị xóa (migration `055`)

| Loại | Nội dung |
|--|--|
| Bảng | `quotation_line_director`, `quotation_accounting_data` |
| Enum | `director_decision_enum`; giá trị `director_review`, `accounting_review` (`workflow_status_enum`, `task_type_enum`); giá trị `accounting` (`attachment_section_enum`) |
| Lịch sử | Task, workflow event, audit row và tệp đính kèm của bước Giám đốc / Kế toán |

Báo giá `approved` / `rejected` cũ mất trail quyết định của Giám đốc.

## 3. API và màn hình

- Bỏ `POST /quotations/{code}/director/decision`.
- Bỏ tab «Phê duyệt» QUO-10 (`/quotations/:code/approval`). Route catalog vẫn giữ pattern này để pattern xem báo giá không mở nó.
- Bỏ màn mock SHR-04 `/shared/approve` và SHR-05 `/shared/reject`.

## 4. Quyền

- DIRECTOR và ACCOUNTING chỉ **đọc** báo giá: xem mọi tab, không sửa form, không có task, không upload / xóa tệp.
- Presign S3 put / delete cấm ADMIN, DIRECTOR, ACCOUNTING.
- Task inbox của DIRECTOR rỗng.
- Quyền xem báo cáo giữ nguyên.
- Dashboard Giám đốc (`/dashboard/director`) vẫn còn, tiêu đề «Tổng quan công việc».

## 5. Báo cáo và SLA

- Báo cáo bỏ phòng ban / nhãn «Phê duyệt» và «Kế toán». Phòng ban còn «QA / R&D», «Tổng hợp». Số liệu approved / won giữ nguyên.
- Bộ lọc mock: bỏ option «Chờ phê duyệt»; công đoạn «Phê duyệt» đổi thành «Tổng hợp».
- Không còn SLA bước Giám đốc / Kế toán. Dòng mock «Phê duyệt báo giá» ở màn Admin SLA bị xóa.

## 6. Nhãn giữ nguyên

`approved` «Đã phê duyệt», `rejected` «Từ chối phê duyệt».

## Ghi chú vận hành

Sau migration `055`, phiên DB được pool (Neon pooler, Lambda) có thể báo «cache lookup failed for type …» khi đổi trạng thái báo giá, vì hàm `assert_quotation_submitted_rules` còn bản biên dịch với type enum cũ. Migration `056` tạo lại hàm (thân không đổi) để mọi phiên biên dịch lại. Chạy `055` thì chạy luôn `056`.
