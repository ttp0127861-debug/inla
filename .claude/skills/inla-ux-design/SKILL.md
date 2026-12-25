---
name: inla-ux-design
description: Thiết kế giao diện và UX cho màn hình INLA-S, gồm bố cục, token, component, trực quan hóa số liệu (dashboard, báo cáo, biểu đồ), mockup bằng artifact Design và cách tự kiểm bằng ảnh chụp. Nạp khi làm look and feel, thiết kế lại một màn, dashboard hoặc báo cáo (luôn nạp cùng `inla-reports` khi làm báo cáo).
---

# Thiết kế và UX cho INLA-S

Người dùng là nhân viên văn phòng INLA, không rành kỹ thuật, dùng máy tính để bàn trước, điện thoại sau. Mọi chữ trên giao diện là tiếng Việt. Mục tiêu: đọc đúng số liệu nhanh, ít bước, giao diện đồng bộ với phần còn lại của app.

## Đọc trước khi thiết kế

1. Đặc tả màn trong `INLA-S/document/ui/{MODULE}/{NN}/` (tra route → màn ở `INLA-S/frontend/docs/screen-map.md`). Đặc tả thắng mọi mục dưới đây.
2. `INLA-S/frontend/src/styles/tokens.css` và `components/ui/` (token, Tailwind, component). Tiêu chí UX: soát theo mục «Tự kiểm bằng mắt» bên dưới, tính đủ 7 role.
3. Màn gần nhất đã có (ví dụ `pages/admin/SlaConfigPage.tsx`, `pages/dashboard/`) để bám khoảng cách, cỡ chữ, cách đặt nút.

## Nguồn thiết kế

- Repo không có Figma. Mẫu hình ảnh là các màn hiện có và `INLA-S/frontend/src/components/ui/`. Không bịa thông số giao diện: thiếu mẫu phù hợp thì đưa phương án cho user chọn.
- **Đổi giao diện đáng kể** (màn mới, bố cục mới, kiểu biểu đồ mới): làm mockup trước, code sau.
  - Gọi `mcp__claude-artifacts__guide` với `intent: "design"`, rồi tạo artifact theo hướng dẫn trả về (`create_from_type` với loại Design của tài khoản). Artifact mới chỉ user xem được; user tự chia sẻ nếu muốn.
  - Dùng màu, font, bo góc lấy từ `tokens.css` để mockup giống app thật. Số liệu mẫu phải hợp lý và đúng kiểu với `openapi.yaml`.
  - Đưa 2–3 phương án khác nhau thật sự (bố cục, loại biểu đồ), mỗi phương án ghi ưu và nhược. Đọc comment của user trên artifact, chốt rồi mới sửa code.
- Sửa nhỏ trong khuôn mẫu sẵn có (căn lề, nhãn, trạng thái rỗng): làm thẳng trong code, không cần mockup.

## Token và component

- Dùng biến trong `INLA-S/frontend/src/styles/tokens.css`:
  - nền `--color-surface-background` (#f6f3ef) và `--color-surface-base` (trắng);
  - thương hiệu `--color-brand-title` (nâu);
  - hành động `--color-action-primary` (nâu #8c5530, nền nhạt `--color-action-soft`);
  - chữ `--color-text-strong`, `--color-text-body`, `--color-text-muted`;
  - viền `--color-border`; lỗi `--color-semantic-error*`;
  - bo góc `--radius-sm|md|lg`; bóng `--shadow-card`; font `--font-sans` (Inter) và `--font-serif`.
- Code mới không viết mã hex. Chưa có token màu cho biểu đồ: nếu cần một bảng màu biểu đồ, đề xuất thêm `--color-chart-*` vào `tokens.css` (nêu giá trị và độ tương phản) và chờ user duyệt.
- Dùng lại component trong `components/ui/`: `DataTable`, `tableShell`, `DataTableSkeleton`, `Skeleton`, `TableEmptyState`, `ListPanelState`, `Badge`, `WorkflowStatusBadge`, `CycleTypeBadge`, `SlaIndicatorBadge`, `Tabs`, `Modal`, `Button`, `Field`, `Combobox`, `HoverTooltip`, toast. Riêng báo cáo đã có `KpiCard`, `ReportSection` và các biểu đồ trong `pages/reports/ReportShared.tsx`. Sửa hoặc mở rộng chúng, không tạo bản thứ hai.

## Trực quan hóa số liệu

- **Chọn biểu đồ theo câu hỏi:**
  - con số chính của kỳ → thẻ KPI (số lớn, nhãn, kỳ báo cáo);
  - so sánh giữa các nhóm → cột hoặc thanh ngang (nhãn dài thì dùng thanh ngang);
  - tỷ trọng ≤ 5 phần → donut, nhiều hơn thì dùng thanh;
  - xu hướng theo tháng → đường;
  - so với định mức (SLA) → thanh có vạch định mức.
- **Không trang trí:** không 3D, không dùng hai trục. Gradient chỉ được dùng nhẹ trong cùng tông màu badge (sáng → đậm của một màu, kèm bóng mềm), như donut RPT-02 (user duyệt 2026-12-08); không gradient nhiều màu hay nền loang. Giao diện dùng độ bóng tông nâu (user duyệt 2026-12-25): `--gradient-action` và `--shadow-action` cho nút chính, menu đang chọn; `--gradient-table-head` cho đầu bảng; không thêm bóng hay nền nâu cho tile, thẻ số liệu (tile trạng thái «đang xử lý», «đã gửi» dùng `--color-tile-info-*`), ô bảng và ô nhập. Trục giá trị bắt đầu từ 0. Ghi số ngay trên cột hoặc lát; chú giải đặt gần dữ liệu.
- **Màu:** một màu chính cho chuỗi đơn; nhiều chuỗi thì dùng bảng màu đã duyệt. Đỏ chỉ dành cho xấu (quá hạn, thua). Không mã hóa chỉ bằng màu: kèm nhãn hoặc icon. Chữ có độ tương phản ≥ 4.5:1.
- **Định dạng (vi-VN):**
  - số dùng `Intl.NumberFormat("vi-VN")` (`1.234,5`);
  - API trả tỷ lệ 0..1, hiển thị `%` với tối đa 1 chữ số thập phân;
  - tiền VND không có số lẻ;
  - giờ dùng 1–2 chữ số thập phân;
  - ngày `dd/mm/yyyy`;
  - giá trị null hiện «—», kèm lý do khi người đọc dễ hiểu nhầm (ví dụ «Chưa có báo giá chốt trong kỳ» khi tỷ lệ thắng là null).
- **Truy cập:** `<svg role="img" aria-label="…">` mô tả kết luận chính; số liệu của biểu đồ phải đọc được ở dạng chữ hoặc bảng bên cạnh. Tooltip không phải nơi duy nhất chứa số liệu.
- **Kích thước:** thiết kế cho desktop 1440×900 trước. Ở mobile 390×844 các khối xếp thành một cột; biểu đồ rộng thì cuộn ngang trong khung (`min-w` + `overflow-x-auto`), không làm vỡ trang.

## Trạng thái và bộ lọc

- Mọi khối số liệu có đủ: đang tải (skeleton đúng hình khối), rỗng (câu nói rõ vì sao và cách đổi bộ lọc), lỗi (thông điệp cụ thể, có cách thử lại), không có quyền (403).
- Hiện rõ kỳ đang xem («01/11/2026 – 30/11/2026») và bộ lọc đang áp dụng. Chỉ hiện những bộ lọc mà API thực sự hỗ trợ.
- Nút và nhãn dùng đúng thuật ngữ của app (`quotationLabels.ts`, `taskTypeLabel`, `workflowStatusLabel`), không tự đặt tên mới.

## Tự kiểm bằng mắt

- **Mockup và HTML tĩnh:** chụp được ở local mà không cần đăng nhập, rồi mở PNG bằng Read để xem:
  ```bash
  cd INLA-S/sit && npx playwright screenshot --viewport-size=1440,900 "file:///C:/.../mockup.html" "C:/.../mockup.png"
  ```
  Đặt file trong scratchpad của session. Máy local không cài font Inter (chữ rơi về font khác); muốn xem đúng font thì nhúng Inter vào trang.
- **Trang thật của app** cần đăng nhập Cognito:
  - local không có `SIT_USER_PWD`;
  - không giả phiên đăng nhập hay token để vượt route guard (đã bị chặn, không tìm cách lách);
  - cách đúng: nhờ user chụp, hoặc user chạy `npm run ux` trong `INLA-S/sit` (ra `ux-shots/`), hoặc workflow `claude-ux-scan.yml`. Workflow này tự tạo tới 20 issue GitHub, nên phải hỏi user trước khi chạy; ảnh nằm ở artifact `ux-shots` (giữ 3 ngày), tải bằng `gh run download`.
- Khi xem ảnh, soát: canh lề và khoảng cách đều, phân cấp chữ rõ, số liệu có định dạng đúng, không tràn chữ, không còn khoảng trống thừa, đủ các trạng thái, mobile không vỡ.
- Test DOM (vitest + Testing Library) dùng cho logic và nội dung (định dạng số, nhãn, trạng thái rỗng), không thay được việc xem ảnh.

## Báo xong

- Nêu phương án đã chọn và lý do, file đã sửa, file tài liệu `document/ui/...` đã viết hoặc cập nhật.
- Nêu kết quả `npm test`, `npm run lint`, `npm run build`.
- Nói rõ đã xem ảnh nào; phần nào chưa xem được bằng mắt (ví dụ trang thật cần đăng nhập) thì nói thẳng.
