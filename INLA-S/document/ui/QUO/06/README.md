# QUO-06 — Chi tiết — QA (+ QUO-07 R&D cùng tab)

| Screen ID | Route | Entry |
|-----------|-------|--------|
| QUO-06 | `/quotations/:code/qa` | [validations.md](validations.md) |
| QUO-07 | cùng route (không tab riêng) | [validations.md](validations.md) |

## Tài liệu trong thư mục

| File | Nội dung |
|------|----------|
| [validations.md](validations.md) | Sửa / lưu / hoàn thành QA và R&D; field, luật lưu và ⓘ của form QA (QUO-06, `052`) và form R&D (QUO-07, `053`) |

Route chung: [QUO/_shared/access-and-routing.md](../_shared/access-and-routing.md). Nút in form (PDF): [print-form.md](../_shared/print-form.md).

## Bố cục tab

Tab có **một bảng SKU chung** cho QA và R&D (các cột tóm tắt giống nhau; `tech-form-block`, hàng SKU `qa-line-{n}`). Ô header đầu tiên của bảng chứa **nút in** (`print-form-menu`): bấm sổ menu (vẽ qua portal, `position: fixed` dưới nút để không bị bảng cuộn cắt) hai mục «Quy định tiêu chuẩn kỹ thuật» (`print-form-qa`) và «Quy định phương án sản xuất chuẩn» (`print-form-rnd`); chọn mục nào in form đó.

Mở một dòng hiện **hai form riêng** của SKU đó, mỗi form có tiêu đề nhỏ:

- **Form QA** (`qa-form-block`): Phân tích QA. **Không có tiêu đề chữ «Form QA»** trong khối (đã bỏ theo yêu cầu user, không thêm lại).
- **Form R&D** (`rnd-form-block`): Phân tích R&D (Sóng, In ấn, Thành phẩm, tệp). **Không có tiêu đề chữ «Form R&D»** trong khối (đã bỏ theo yêu cầu user, không thêm lại).

Mở dòng tải Sales + QA + R&D của SKU đó (lười, một lần). Ai sửa được gì, Lưu / Hoàn thành không đổi. Menu in hiện khi `executor_consolidation`, `approved`, `rejected`, `closed`; ẩn ở `draft`, `qa_rnd_review`, `cancelled`. Form QA in ngang («QUY ĐỊNH TIÊU CHUẨN KỸ THUẬT», `FORM-QA`), form R&D in đứng («QUY ĐỊNH PHƯƠNG ÁN SẢN XUẤT CHUẨN», `BM03-QT02-LTM`). Không còn cột «In» theo SKU.

## Tóm tắt QUO-06 (QA)

- QA chỉ **Lưu** khi báo giá ở `qa_rnd_review`; không Hoàn thành, không Submit, không upload, không xem file. Một lần Lưu gửi **mọi dòng** trong một `PUT /quotations/{code}/qa` (dòng đã sửa gửi đủ dữ liệu, dòng khác `includesQaDetail: false`), atomic: một dòng sai thì không dòng nào được ghi.
- Field: Bục ★, Nén ★, Trọng lượng, Nén cạnh, Góc trượt, Chống thấm ★ (+ TC chống thấm ★ khi có chống thấm), Ghi chú, Kết cấu giấy 1..5 ★ (đúng N lớp của dòng Sales).
- Lưu chỉ bật khi form khác bản đã lưu và hợp lệ. Chi tiết: [validations.md](validations.md).

## Tóm tắt QUO-07 (R&D)

- R&D **Lưu** và **Hoàn thành** khi báo giá ở `qa_rnd_review`. Một lần Lưu gửi **mọi dòng** trong một `PUT /quotations/{code}/rnd` (như QA: dòng đã sửa `includesRndDetail: true`, dòng khác `false`; dòng chưa mở được tự tải trước khi kiểm luật), atomic.
- Dữ liệu theo SKU: chi phí bản in / khuôn bế ★, phương án sản xuất ★, pallet ★, Sóng, In ấn P1–P7, Thành phẩm, tối đa 10 tệp R&D. Không có biên bản phát triển.
- Hoàn thành: backend kiểm QA mọi dòng, R&D mọi dòng và mỗi SKU ≥ 1 tệp R&D; ghi snapshot tệp R&D của chu kỳ. Chi tiết: [validations.md](validations.md).
