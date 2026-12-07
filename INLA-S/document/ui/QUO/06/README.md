# QUO-06 — Chi tiết — QA (+ QUO-07 R&D cùng tab)

| Screen ID | Route | Entry |
|-----------|-------|--------|
| QUO-06 | `/quotations/:code/qa` | [validations.md](validations.md) |
| QUO-07 | cùng route (không tab riêng) | [validations.md](validations.md) |

## Tài liệu trong thư mục

| File | Nội dung |
|------|----------|
| [validations.md](validations.md) | Sửa / lưu / hoàn thành QA và R&D; field, luật lưu và ⓘ của form QA (QUO-06, `052`) và form R&D (QUO-07, `053`) |

Route chung: [QUO/_shared/access-and-routing.md](../_shared/access-and-routing.md).

## Tóm tắt QUO-06 (QA)

- QA chỉ **Lưu** khi báo giá ở `qa_rnd_review`; không Hoàn thành, không Submit, không upload, không xem file. Một lần Lưu gửi **mọi dòng** trong một `PUT /quotations/{code}/qa` (dòng đã sửa gửi đủ dữ liệu, dòng khác `includesQaDetail: false`), atomic: một dòng sai thì không dòng nào được ghi.
- Field: Bục ★, Nén ★, Trọng lượng, Nén cạnh, Góc trượt, Chống thấm ★ (+ TC chống thấm ★ khi có chống thấm), Ghi chú, Kết cấu giấy 1..5 ★ (đúng N lớp của dòng Sales).
- Lưu chỉ bật khi form khác bản đã lưu và hợp lệ. Chi tiết: [validations.md](validations.md).

## Tóm tắt QUO-07 (R&D)

- R&D **Lưu** và **Hoàn thành** khi báo giá ở `qa_rnd_review`. Một lần Lưu gửi **mọi dòng** trong một `PUT /quotations/{code}/rnd` (như QA: dòng đã sửa `includesRndDetail: true`, dòng khác `false`; dòng chưa mở được tự tải trước khi kiểm luật), atomic.
- Dữ liệu theo SKU: chi phí bản in / khuôn bế ★, phương án sản xuất ★, pallet ★, Sóng, In ấn P1–P7, Thành phẩm, tối đa 10 tệp R&D. Không có biên bản phát triển.
- Hoàn thành: backend kiểm QA mọi dòng, R&D mọi dòng và mỗi SKU ≥ 1 tệp R&D; ghi snapshot tệp R&D của chu kỳ. Chi tiết: [validations.md](validations.md).
