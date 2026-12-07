# QUO-06 — Chi tiết — QA (+ QUO-07 R&D cùng tab)

| Screen ID | Route | Entry |
|-----------|-------|--------|
| QUO-06 | `/quotations/:code/qa` | [validations.md](validations.md) |
| QUO-07 | cùng route (không tab riêng) | [validations.md](validations.md) |

## Tài liệu trong thư mục

| File | Nội dung |
|------|----------|
| [validations.md](validations.md) | Sửa / lưu / hoàn thành QA và R&D; field, luật lưu và ⓘ của form QA (QUO-06, `052`) |

Route chung: [QUO/_shared/access-and-routing.md](../_shared/access-and-routing.md).

## Tóm tắt QUO-06 (QA)

- QA chỉ **Lưu** theo dòng khi báo giá ở `qa_rnd_review`; không Hoàn thành, không Submit, không upload, không xem file.
- Field: Bục ★, Nén ★, Trọng lượng, Nén cạnh, Góc trượt, Chống thấm ★ (+ TC chống thấm ★ khi có chống thấm), Ghi chú, Kết cấu giấy 1..5 ★ (đúng N lớp của dòng Sales).
- Lưu chỉ bật khi form khác bản đã lưu và hợp lệ. Chi tiết: [validations.md](validations.md).
