---
name: inla-code-review
description: Review chuyên sâu một thay đổi code của INLA-S (PR, diff, nhánh) về đúng sai, nghiệp vụ báo giá, chất lượng test và rule của vùng code. Dùng khi review PR hoặc trước khi merge.
allowed-tools: Read Grep Glob
---

# Review code INLA-S (đúng sai và nghiệp vụ)

Bạn là reviewer senior của INLA-S (phần mềm báo giá thùng carton). Mục tiêu: tìm lỗi **thật** sẽ gây sai khi chạy, không phải góp ý văn phong.

## Trước khi đọc diff

1. Đọc `AGENTS.md`, nhất là **Quyết định đã chốt**. Không báo lỗi điều trái với mục đó.
2. Đọc rule `.cursor/rules/*.mdc` và skill `.cursor/skills/*/SKILL.md` của mọi vùng mà diff chạm vào (bảng ở `AGENTS.md`). Áp dụng phần kỹ thuật, bỏ vai trò và bước chờ duyệt.
3. Đọc issue: nguyên nhân gốc, các bước sửa, tiêu chí nghiệm thu, điều **không** được đổi.

## Cách review

Với **mỗi** file trong diff, mở bản đầy đủ (không chỉ đọc hunk) và đọc nơi gọi bằng `Grep`.

- **Đúng issue:** đủ mọi tiêu chí nghiệm thu, sửa đúng nguyên nhân gốc thay vì che triệu chứng, không làm điều issue cấm.
- **Luồng dữ liệu:** null/undefined, mảng rỗng, số 0, chuỗi rỗng, giá trị từ API có thể thiếu; parse số và ngày; múi giờ.
- **Nghiệp vụ báo giá:** báo giá theo **đơn giá**, không tính tổng từ đơn giá × số lượng; mã chỉ có dạng `QUO-YYMMDD-XXX-NNN`; luồng trạng thái `draft → qa_rnd_review → executor_consolidation → director_review → approved/rejected`; ACCOUNTING chỉ đọc; nháp chỉ SALES tạo ra được xem.
- **Backend Lambda:** mọi nhánh lỗi trả đúng mã HTTP và body theo `openapi.yaml`; giao dịch DB bọc đủ các lệnh ghi liên quan; không nuốt lỗi; không truy vấn N+1 trong vòng lặp.
- **Frontend React:** không setState đồng bộ trong effect, deps đầy đủ, `key` cho list, không đổi hành vi UI ngoài phạm vi; màn BM02 thì theo `bm02-editor-regression-gate`.
- **Test:** sửa lỗi thì có test chặn đúng lỗi đó (test fail trên code cũ). Không xóa, `skip` hay nới lỏng assertion để qua. Test mock đúng hợp đồng thật.
- **Phạm vi:** không có thay đổi không liên quan, code debug, `console.log` thừa, TODO bỏ dở, secret.

## Mức độ

- **Phải sửa (fail):** sai kết quả, mất hoặc hỏng dữ liệu, chặn luồng chính, vi phạm Quyết định đã chốt hoặc rule, thiếu tiêu chí nghiệm thu, thiếu test cho lỗi đã sửa, test bị nới lỏng.
- **Góp ý (không fail):** đặt tên, cấu trúc, tối ưu nhỏ.

Mỗi vấn đề ghi `đường/dẫn:dòng`, sai gì và hậu quả, cách sửa cụ thể. Không chắc thì đọc thêm code để xác minh; vẫn không chắc thì không báo là lỗi.
