# redesign-web-ui: context của INLA-S

**Nạp thêm `inla-ux-design`** (và `inla-reports` nếu là màn Báo cáo). Hai skill đó và `CLAUDE.md` thắng skill chung.

- Người dùng: nhân viên văn phòng INLA, không rành kỹ thuật; desktop trước, điện thoại sau. Giao diện tiếng Việt, 7 role.
- Nhận diện: logo La Print (`components/ui/Logo.tsx`), nâu thương hiệu, nút hành động xanh. Màu, font, bo góc khai báo ở `INLA-S/frontend/src/styles/tokens.css`; React 19, Tailwind v4.
- Thành phần chung: `INLA-S/frontend/src/components/ui/`.
- Màn hình và đặc tả: `INLA-S/frontend/docs/screen-map.md`, `INLA-S/document/ui/`. Đặc tả thắng.
- Mockup bằng artifact Design, user chọn rồi mới code. Ảnh chụp trang thật cần đăng nhập: xem `inla-ux-design`.
- Không có web cũ phải so (không dùng `compare-old-new-ui`).
