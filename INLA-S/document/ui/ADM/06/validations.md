# ADM-06..08 — Kiểm dữ liệu và hành vi

## ADM-07 — Modal «Sửa cấu hình SLA — {công đoạn}»

Mở từ «Sửa» với `?taskType=qa_rnd_review | executor_consolidation`. `taskType` khác → modal báo «Không tìm thấy công đoạn cần sửa.».

Ghi chú đầu modal: «Cấu hình mới chỉ áp dụng cho công việc được tạo sau thời điểm hiệu lực; công việc đang chạy giữ thời hạn cũ.»

| Field | Bắt buộc | Mặc định | Luật | Thông báo |
|-------|----------|----------|------|-----------|
| Thời gian luồng Mới (giờ) | Có | Giá trị đang hiệu lực | Số > 0, nhận `,` hoặc `.` thập phân, tối đa 2 chữ số thập phân, ≤ 8760 | Trống: «Vui lòng nhập thời lượng SLA.»; ≤ 0: «Thời lượng SLA phải lớn hơn 0 giờ.»; sai định dạng: «Thời lượng SLA là số giờ, tối đa 2 chữ số thập phân.»; > 8760: «Thời lượng SLA tối đa 8760 giờ.» |
| Thời gian luồng Re-submit (giờ) | Có | Giá trị đang hiệu lực | Như trên | Như trên |
| Thời điểm hiệu lực | Có | «Áp dụng ngay khi lưu» | Radio: «Áp dụng ngay khi lưu» / «Từ thời điểm» | — |
| Hiệu lực từ (khi chọn «Từ thời điểm») | Có | Trống | `datetime-local` theo giờ máy, phải sau hiện tại, tối đa 1 năm | Trống: «Vui lòng chọn thời điểm hiệu lực.»; quá khứ: «Thời điểm hiệu lực phải ở tương lai.»; quá xa: «Thời điểm hiệu lực tối đa 1 năm kể từ hôm nay.» |

- **Lưu:** kiểm cả form trước, lỗi hiện dưới từng field, không gọi API. Hợp lệ → `POST /sla-configurations` `{ taskType, newHours, resubmitHours, effectiveFrom }` (`effectiveFrom` = ISO có múi giờ, hoặc `null` khi áp dụng ngay). Thành công → tải lại bảng, đóng modal về `/admin/sla`. Lỗi API → thông báo đỏ trong modal, modal vẫn mở, giữ dữ liệu đã nhập.
- **Hủy / ×:** về `/admin/sla`, không lưu.
- Backend kiểm lại cùng luật (400 `VALIDATION_ERROR`); hiệu lực trễ hơn hiện tại ≤ 5 phút (lệch đồng hồ) được coi là «ngay».

## ADM-08 — Modal «Lịch sử cấu hình SLA»

- `GET /sla-configurations/history` (tối đa 200 phiên bản, mới lưu trước).
- Cột: Thời điểm lưu | Người lưu | Công đoạn | Trước | Sau | Hiệu lực từ | Trạng thái.
- «Trước» / «Sau»: «Mới {x} giờ, Re-submit {y} giờ»; phiên bản đầu tiên của công đoạn: «Trước» = «—».
- Trạng thái: «Đang áp dụng» (`active`), «Đã lên lịch» (`scheduled`), «Đã thay thế» (`superseded`).
- Người lưu của giá trị khởi tạo: `system:migration-057`.
- Đang tải: skeleton; lỗi: thông báo lỗi; rỗng: «Chưa có thay đổi cấu hình.».
