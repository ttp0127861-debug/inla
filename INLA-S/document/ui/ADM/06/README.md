# ADM-06..08 — Cấu hình SLA

| Screen ID | Route | Nội dung |
|-----------|-------|----------|
| ADM-06 | `/admin/sla` | Bảng cấu hình theo công đoạn |
| ADM-07 | `/admin/sla/edit?taskType={taskType}` | Modal sửa cấu hình một công đoạn |
| ADM-08 | `/admin/sla/history` | Modal lịch sử cấu hình |

Chỉ ADMIN (route guard `routeAccess`, API 403 với role khác). API: `backend/configuration/openapi.yaml` (module configuration) — `GET /sla-configurations`, `POST /sla-configurations`, `GET /sla-configurations/history`. Nghiệp vụ: [spec-delta 2026-12-08-sla-configuration](../../../spec-deltas/2026-12-08-sla-configuration.md).

## Tài liệu trong thư mục

| File | Nội dung |
|------|----------|
| [validations.md](validations.md) | Bảng, modal Sửa (kiểm dữ liệu, thông báo), modal Lịch sử |

## ADM-06 — Bảng cấu hình

- Dòng ghi chú: «Ngưỡng cảnh báo Gần đến hạn cố định ở mức 50% thời gian định mức. SLA tính 24/7.» (50 lấy từ `warningThresholdPercent`).
- Nút «Lịch sử cấu hình» → ADM-08.
- Cột: Tên công đoạn | Vai trò phụ trách | Luồng Mới (giờ) | Luồng Re-submit (giờ) | Hiệu lực từ | Thay đổi đã lên lịch | Thao tác («Sửa» → ADM-07).
- 2 dòng, theo thứ tự: «QA / R&D đánh giá» (QA, R&D), «Tổng hợp báo giá» (EXECUTOR).
- Giờ hiển thị kiểu Việt Nam, 1–2 chữ số thập phân (`5,0`, `2,5`). Thời điểm `dd/mm/yyyy hh:mm` theo giờ máy.
- «Thay đổi đã lên lịch»: mỗi phiên bản chưa tới hiệu lực một dòng «Từ {thời điểm}: Mới {x} giờ, Re-submit {y} giờ»; không có thì «—».
- Công đoạn chưa có phiên bản hiệu lực: giờ hiện «Chưa cấu hình».
- Đang tải: skeleton bảng. Lỗi tải: thông báo lỗi thay cho bảng (403 → «Chỉ Quản trị viên được xem và sửa cấu hình SLA.»).
