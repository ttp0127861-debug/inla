---
name: inla-test-coverage
description: Đo test coverage của INLA-S, gồm UT (% code của frontend và các Lambda, chạy test cục bộ) và IT (độ phủ API theo endpoint, mã trạng thái, role so với openapi.yaml). Chỉ đo và báo cáo, không viết hay sửa test. Dùng khi user nói "đo coverage", "coverage bao nhiêu", "độ phủ test", "chỗ nào chưa có test".
---

# Đo test coverage INLA-S

Chỉ đo và báo cáo. **Không** viết, sửa hay xóa test, không thêm chú thích ignore, không gọi môi trường dev, không commit kết quả đo. Muốn bù test thì user yêu cầu riêng (skill `unit-test-core` / `integration-test-api`).

## Chạy

Ở gốc repo (mỗi module cần `npm ci` trước):

```sh
node .claude/skills/inla-test-coverage/scripts/coverage.mjs all          # UT + IT
node .claude/skills/inla-test-coverage/scripts/coverage.mjs ut --module frontend,quotation
node .claude/skills/inla-test-coverage/scripts/coverage.mjs it
```

`--json <file>` ghi số liệu đầy đủ (đặt file ở thư mục tạm, không đặt trong repo). Exit 1 = có module không đo được hoặc test UT fail. Exit 0 không có nghĩa là đạt ngưỡng.

User hỏi riêng một feature hoặc module thì chỉ báo phần đó.

## UT: % code

- Frontend: Vitest + v8, mọi file `src/**/*.{ts,tsx}`, kể cả file chưa test nào import.
- Backend: `node:test`, `src/**`. Chỉ file được nạp mới nằm trong %; file ở cột «chưa được nạp» coi là 0% và phải nêu riêng.
- Ngưỡng của project: lines, statements, functions 100%; branches ≥ 90%. Phần bị loại bằng `@covered-by` không tính vào %.
- Không cộng % của các module thành một con số chung.

## IT: độ phủ API

IT gọi Lambda dev đã deploy nên **không có % code**. Không được gọi số này là «code coverage».

1. **Endpoint** (script): mỗi operation trong `openapi.yaml` là `test` (file trong `it/tests/` gọi), `helper` (chỉ `it/lib/` gọi, có thể chỉ để dựng dữ liệu) hoặc `THIẾU`. Đây là đọc tĩnh: `test` chỉ nói có lời gọi, chưa nói có assert.
2. **Mã trạng thái và role** (đọc tay): script không suy được. Chỉ làm cho module hoặc endpoint user quan tâm:
   - Đọc các file test script liệt kê, cả helper chúng dùng (`putQa`, …) và bảng case (`ENDPOINTS`, vòng lặp role).
   - Lập bảng endpoint × role (`sales`, `sales2`, `qa`, `rnd`, `executor`, `accounting`, `director`, `admin`, không token) × mã trạng thái được assert, kèm `file:dòng`.
   - Quyền mong đợi lấy từ `openapi.yaml`. Ô chưa đọc ghi «chưa kiểm», không đoán.
3. Đọc mục «không xác định được đường dẫn» và «không khớp endpoint» trước khi kết luận `THIẾU`. Đường dẫn ghép hậu tố (`${suffix}`) nằm ở đó. Lời gọi không khớp cũng có thể là case cố ý gọi route đã bỏ.
4. Mã 400 thiếu ở IT thường là đúng chủ ý: validation làm ở UT (`CLAUDE.md`, «Chiến lược test»). 500/503 không tính là thiếu.

## Báo cáo

Trả lời bằng tiếng Việt, ngắn:

- Bảng UT theo module (số thật, không làm tròn lên) và test pass/fail.
- Bảng IT theo module, rồi các endpoint `THIẾU` và `helper`.
- Chỗ nên bù trước, ưu tiên quyền/dữ liệu (IT) và file nhiều dòng chưa phủ (UT).
- Phần không đo được và lý do. Nói rõ IT chỉ đọc tĩnh, không chạy.
