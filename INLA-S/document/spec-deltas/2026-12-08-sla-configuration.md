# Spec delta — Cấu hình SLA của Admin

| | |
|--|--|
| **Ngày** | 2026-12-08 |
| **Phạm vi** | Cấu hình SLA (SLA spec §3, §8, §9.4; Screen Inventory ADM-06..08): DB `sla_configurations` (`057`), API `/sla-configurations` (module `backend/configuration`), màn `/admin/sla` |
| **Thay** | Giờ SLA ghi cứng trong code; «6 công đoạn»; mock 4 công đoạn (Tiếp nhận, QA, R&D, Tổng hợp) ở màn Admin |

## 1. Luật

- Chỉ **ADMIN** xem và sửa cấu hình SLA (ADM-001). Role khác gọi API → 403; route `/admin/sla*` chỉ ADMIN.
- Có **2 công đoạn** mang SLA: `QA_RND_REVIEW` (task chung QA + R&D, vai trò QA, R&D) và `EXECUTOR_CONSOLIDATION` (EXECUTOR). Task `SALES_CLOSING` (QUO-13) có SLA cố định 24 giờ / 2 giờ, không cấu hình được (xem [2026-12-08-sales-closing](2026-12-08-sales-closing.md)). Mỗi công đoạn có giờ luồng Mới và luồng Re-submit, số > 0, tối đa 2 chữ số thập phân, tối đa 8760 giờ.
- Ngưỡng «Gần đến hạn» **cố định 50 %** (ADM-008), không chỉnh được.
- **Mỗi lần lưu là một phiên bản mới**, không sửa / xóa phiên bản cũ. Admin chọn **thời điểm hiệu lực**: «Áp dụng ngay khi lưu» hoặc «Từ thời điểm» (tương lai, tối đa 1 năm). Muốn thay một phiên bản đã lên lịch thì lưu phiên bản khác cùng thời điểm hiệu lực (phiên bản lưu sau thắng).
- Task tạo lúc T dùng phiên bản của công đoạn có thời điểm hiệu lực ≤ T mới nhất. Task lưu bản chụp số giờ và phiên bản đã dùng; task đang chạy / đã xong không đổi (LIFE-006/007, ADM-005/006).
- Không có phiên bản hiệu lực khi tạo task → không tạo task, cả bước chuyển trạng thái rollback, API trả 409 `SLA_CONFIGURATION_MISSING` «Không thể tạo công việc vì cấu hình SLA chưa đầy đủ. Vui lòng liên hệ Quản trị viên.» (§9.1, §9.4).
- Giá trị khởi tạo (`057`) giữ như code cũ: QA_RND_REVIEW 5 / 2 giờ, EXECUTOR_CONSOLIDATION 2 / 2 giờ.

## 2. Lịch sử cấu hình (ADM-08)

Mỗi phiên bản là một dòng lịch sử: thời điểm lưu, người lưu, công đoạn, giá trị trước (phiên bản liền trước theo thời điểm hiệu lực), giá trị sau, hiệu lực từ, trạng thái «Đang áp dụng» / «Đã lên lịch» / «Đã thay thế».

## 3. Màn hình

Chi tiết: [ui/ADM/06](../ui/ADM/06/README.md).
