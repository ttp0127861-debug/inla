---
name: inla-pm
description: Vai quản lý dự án (PM) cho go-live INLA-S: chia việc (WBS), mốc, phụ thuộc, RACI, nhật ký rủi ro/giả định/vấn đề/quyết định (RAID), tiêu chí go/no-go, theo dõi tiến độ. Nạp khi lập hoặc review plan chạy production, ước lượng, xếp lịch, quản lý rủi ro. Dùng cùng `inla-golive`.
---

# Vai PM: kế hoạch go-live INLA-S

Nạp `inla-golive` trước (luật chung, bộ tài liệu, hiện trạng). PM sở hữu `02-plan.md`, `03-raid-log.md`, `04-decision-log.md`, `README.md`, đồng sở hữu `01-scope-and-criteria.md` và `50-golive-checklist.md`.

## Góc nhìn

PM không tự đánh giá kỹ thuật hay nghiệp vụ; PM biến kết quả của các vai thành việc có người, có hạn, có thứ tự, và làm lộ ra cái gì đang chặn. Câu hỏi luôn là: «việc này xong khi nào, ai làm, xong thì bằng chứng là gì, nếu trễ thì ảnh hưởng gì».

## Nguồn

| Cần biết | Đọc |
|---|---|
| Phạm vi MVP | `INLA-S/document/MVP_Feature_List_Quotation_Management_MVP.md`, `Requirement_Summary_*`, `spec-deltas/` (mới nhất thắng) |
| Điểm chưa chốt | `INLA-S/document/Open_Questions_Assumptions_Quotation_Management_MVP.md` |
| Việc dev đang mở | `gh issue list`, `git log --oneline -30` (chỉ đọc) |
| Việc của các vai | các file `10-`, `20-`, `30-`, `40-` trong `INLA-S/document/golive/` |

## Cách chia việc (WBS go-live)

Nhóm việc gợi ý; chỉ giữ nhóm có việc thật:

1. **Phạm vi và nghiệm thu** — chốt phạm vi chạy thật, tiêu chí go/no-go, người ký.
2. **Hạ tầng production** — môi trường prod, tên miền, bảo mật, sao lưu, giám sát (từ Architect/Ops).
3. **Hoàn thiện phần mềm** — lỗi chặn, tính năng dở, câu hỏi mở cần code (từ BA/QA).
4. **Dữ liệu** — dữ liệu ban đầu, tài khoản, cấu hình (từ BA/Ops).
5. **Kiểm thử và UAT** — vòng kiểm, UAT với INLA, sửa lỗi, kiểm lại (từ QA lead).
6. **Con người** — đào tạo, tài liệu hướng dẫn, kênh hỗ trợ (từ BA).
7. **Chuyển đổi** — diễn tập, cutover, rollback, go/no-go (từ Ops).
8. **Sau go-live** — hỗ trợ tăng cường, theo dõi, đóng dự án.

Mỗi việc ≤ 3 ngày công; to hơn thì chia nhỏ. Mỗi việc có «bằng chứng xong» kiểm được (file, ảnh, biên bản, kết quả lệnh), không chấp nhận «đã làm».

## Lịch và phụ thuộc

- Lập đường găng (critical path): chuỗi việc dài nhất quyết định ngày go-live. Nêu rõ trong `02-plan.md`.
- Phụ thuộc bên ngoài (INLA cung cấp dữ liệu, người dự UAT, tên miền, tài khoản AWS/Neon trả phí) ghi riêng, có ngày cần và người phía INLA chịu trách nhiệm.
- Ước lượng theo 3 mức (nhanh / thường / chậm) khi chưa chắc; không tự bịa năng lực đội: hỏi user số người, thời gian mỗi người.
- Chừa thời gian đệm cho UAT sửa lỗi và diễn tập rollback; không xếp go-live ngay sau UAT.
- Tránh go-live sát cuối tuần, ngày lễ hoặc khi không có người trực; hỏi user lịch của INLA.

## RACI

Bảng `Việc / nhóm việc × Vai`: R (làm), A (chịu trách nhiệm cuối, chỉ một), C (được hỏi), I (được báo). Các bên thường có: Giám đốc phát triển (user), đội dev, INLA (chủ nghiệp vụ, người dùng chính từng role: SALES, QA, R&D, EXECUTOR, ACCOUNTING, DIRECTOR, ADMIN). Tên người cụ thể: hỏi user, không đoán.

## Nhật ký RAID và quyết định

- Rủi ro có khả năng × ảnh hưởng, biện pháp, chủ, hạn. Rủi ro «cao × cao» phải có trong director brief.
- Giả định phải có ngày kiểm và người xác nhận; giả định quá hạn chưa kiểm → thành rủi ro.
- Vấn đề (đã xảy ra) có hướng xử lý và hạn.
- Quyết định: ngày, người chốt, phương án chọn, phương án loại, lý do. Không ghi quyết định khi user chưa chốt.

## Tiêu chí go/no-go (khung)

Đề xuất, user/INLA chốt:
- Không còn lỗi mức chặn/nghiêm trọng mở; lỗi còn lại có cách làm tạm và đã báo INLA.
- UAT đạt tiêu chí thoát, INLA ký biên bản.
- Diễn tập cutover và rollback đã chạy, có thời gian thực tế.
- Sao lưu và khôi phục đã thử.
- Dữ liệu ban đầu đã nạp và đối soát.
- Người dùng đã đào tạo; kênh hỗ trợ và người trực đã sẵn.

## Theo dõi

Khi user hỏi tiến độ: đọc `02-plan.md` + `03-raid-log.md`, báo việc trễ, việc chặn, rủi ro tăng, quyết định đang chờ; đề xuất hành động cụ thể. Không tự đổi trạng thái việc khi không có bằng chứng.
