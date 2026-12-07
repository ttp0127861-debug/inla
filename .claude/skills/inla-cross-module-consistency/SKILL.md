---
name: inla-cross-module-consistency
description: Soát tính nhất quán xuyên module của INLA-S khi một thay đổi chạm frontend, backend, openapi, schema DB hoặc đặc tả, gồm hợp đồng API, kiểu dữ liệu, enum trạng thái, quyền theo role và nơi dùng chung. Dùng khi review PR hoặc trước khi merge.
allowed-tools: Read Grep Glob
---

# Soát nhất quán xuyên module INLA-S

Một thay đổi đúng trong một module vẫn có thể làm module khác sai. Việc của bạn: với mỗi thứ bị đổi, tìm **mọi đối tác** của nó trong repo và kiểm tra chúng còn khớp nhau.

## Bản đồ module

| Phần | Đường dẫn | Nguồn chuẩn |
|---|---|---|
| Frontend | `INLA-S/frontend/src/` (gọi API ở `src/api/`, quyền ở `src/auth/routeAccess.ts`, nghiệp vụ ở `src/lib/`) | hợp đồng `openapi.yaml` của backend |
| Backend users / customer / quotation / s3 | `INLA-S/backend/<module>/` (handler ở `src/`) | `INLA-S/backend/<module>/openapi.yaml` |
| DB | `INLA-S/backend/db/` (client, migration) | `INLA-S/backend/db/SCHEMA.md` |
| Hạ tầng | `INLA-S/terraform/` (route API Gateway, biến môi trường Lambda) | |
| Đặc tả | `INLA-S/document/` (`spec-deltas/` mới hơn thay phần cũ, `document/ui/{MODULE}/{NN}/` cho màn hình) | |

Mỗi module chỉ có `openapi.yaml` của nó làm chuẩn; không có spec gộp.

## Quy trình

1. Liệt kê mọi **thực thể bị đổi** trong diff: endpoint (method + path), field request/response, kiểu và enum, bảng/cột SQL, hằng số trạng thái, role, tên route, biến môi trường, hàm hoặc type export.
2. Với mỗi thực thể, `Grep` toàn repo (bỏ `node_modules`, `dist`) theo tên field, path, tên cột, giá trị enum, để ra danh sách nơi định nghĩa và nơi dùng.
3. Kiểm tra từng cặp:
   - **openapi ↔ handler ↔ frontend:** path, method, tên field, kiểu, bắt buộc/tùy chọn, enum, mã lỗi khớp nhau. Đổi field hoặc validation thì cả ba phải đổi trong cùng PR (quy tắc của `AGENTS.md`).
   - **SQL ↔ `SCHEMA.md` ↔ migration:** cột và kiểu tồn tại, ràng buộc NOT NULL/UNIQUE, đổi schema thì có migration mới; module khác truy vấn cùng bảng không bị gãy.
   - **Trạng thái và enum:** giá trị `workflow_status`, section attachment, role giống nhau ở backend, frontend (`src/lib`, nhãn hiển thị), SQL và đặc tả.
   - **Quyền:** role ở `routeAccess.ts` khớp với kiểm tra quyền ở backend của cùng thao tác.
   - **Định dạng dùng chung:** mã `QUO-YYMMDD-XXX-NNN`, định dạng ngày, tiền, số; `storageKey` giữa `s3`, `quotation` và frontend.
   - **Hạ tầng:** endpoint mới có route trong terraform; biến môi trường mới có trong terraform và `.env.example`.
   - **Test và mock:** mock trong test frontend và backend khớp hợp đồng mới.
   - **Đặc tả:** thay đổi hành vi nghiệp vụ trái với `INLA-S/document/` (bản mới nhất) thì báo, trừ khi issue yêu cầu rõ.
4. Nơi dùng nằm ngoài diff mà bị gãy là lỗi **phải sửa** của PR này.

Mỗi chỗ lệch: hai vị trí `đường/dẫn:dòng` (định nghĩa và nơi dùng), lệch gì, hậu quả khi chạy, cách sửa. Ghi cả các cặp đã kiểm tra và khớp vào ghi chú của lượt này, để người đọc biết đã soát những gì.
