# apply-theme-css: context của INLA-S

- Màu tập trung ở `INLA-S/frontend/src/styles/tokens.css` (`--color-*`). Style khác: `src/index.css`, `src/styles/forms.css`, `src/App.css`, class Tailwind trong `.tsx`.
- Theme hiện tại: nâu nhạt hơn logo, có độ bóng (`--gradient-action`, `--shadow-action`, `--gradient-table-head`), user duyệt 2026-12-25.
- Giữ nghĩa màu: đỏ (`--color-semantic-error*`) chỉ cho lỗi/xấu; `--color-chart-*` là tông cam khách đã gửi mẫu, chỉ đổi khi user nói.
- Logo La Print là ảnh, không đổi màu.
- Kiểm tra: trong `INLA-S/frontend` chạy `npm test`, `npm run lint`, `npm run build`.
- Màn đăng nhập mới chụp được ở local; màn sau đăng nhập cần user chụp hoặc `npm run ux` trong `INLA-S/sit` (user chạy). Không giả phiên đăng nhập.
