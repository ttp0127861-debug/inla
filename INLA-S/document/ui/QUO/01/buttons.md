# QUO-01 — Buttons & actions

Code: `QuotePages.tsx` (`QuoteListPage`), `quotationListUi.tsx`, `lib/quotationAccess.ts`.

## Header (PageTitle aside)

| Nút | Variant | Điều kiện hiển thị | Đích |
|-----|---------|---------------------|------|
| + Tạo báo giá mới | primary `Button` + `to` | `viewerIsSales(user)` — group chứa `SALES` | `/quotations/new` |

Không còn nút «Sao chép (Clone)» ở header (2026-12-17): clone chỉ qua icon ở hàng bảng. Không có group SALES thì không có aside.

## Filter bar

| Nút | Variant | Hành vi |
|-----|---------|---------|
| Lọc | default | `setApplied({ ...draft })` → trigger `useEffect` → `listQuotations` |
| Đặt lại | `text` | Reset `emptyFilters` cho draft + applied → refetch không filter |

Không submit khi Enter trong ô tìm kiếm.

## Hàng bảng

| Control | Label a11y / UI | Điều kiện | Đích / API |
|---------|-----------------|-----------|------------|
| `QuotationCodeLink` | Mã BG | Luôn | `quotationListLinkTo(code, row, user)` |
| `IconAction` copy | Sao chép | `canCloneQuotationFromList`: hàng `draft` thì chỉ SALES chủ báo giá; hàng không phải `draft` thì chỉ ADMIN. SALES ở hàng non-draft, ADMIN ở hàng draft và các group khác: không có icon. Cùng cột cuối | `/quotations/clone?source={code}` — popup sao chép (bên dưới) |
| `IconAction` thùng rác | Xóa nháp | `canDeleteQuotationDraft` (SALES owner + `draft`). Cột header rỗng, ngoài cùng bên phải | Mở modal |

### `quotationListLinkTo` (tóm tắt)

- SALES owner + `draft` → `/quotations/{code}/edit`
- QA/R&D + `qa_rnd_review` → tab `qa`
- EXECUTOR + `executor_consolidation` → `consolidation`
- Mọi trường hợp còn lại → `/quotations/{code}`

## Modal xóa nháp (`QuotationDeleteDraftDialog`)

| Nút | Variant | Hành vi |
|-----|---------|---------|
| Hủy | `text` | Đóng modal |
| Xóa | `error`, loading khi pending | `DELETE /quotations/{code}`; success → remove row local |

Tiêu đề modal: «Xác nhận xóa nháp» — copy cảnh báo không hoàn tác.

## Popup sao chép (`/quotations/clone?source={code}`)

Quy tắc nghiệp vụ: Business Rules mục 7 (CLN-001…012). Popup mở trên nền danh sách (`QuoteClonePage` trong `QuoteFlows.tsx`).

| Người dùng | Nguồn | Nội dung popup | Sau khi bấm «Sao chép» |
|------------|-------|----------------|------------------------|
| SALES | Nháp của chính mình | Xác nhận: mã nguồn + khách hàng; không chọn bước | `POST /quotations/{code}/clone` không body → tạo nháp → `/quotations/{mới}/edit` |
| ADMIN | Báo giá không phải `draft` | Mã nguồn + khách hàng + nhóm radio «Sao chép đến bước» lấy từ `GET /quotations/{code}/clone-options` (mỗi bước kèm trạng thái bản sao); phải chọn một bước mới bấm được | `POST` với `copyThroughStep` → chuyển tới bản sao (nháp thì mở `/edit`, ngược lại mở chi tiết) |

- Nút «Sao chép» khóa khi đang gọi API, đang tải nguồn, tải nguồn lỗi, hoặc ADMIN chưa chọn bước.
- Sales mở nguồn không phải draft, hoặc ADMIN mở nguồn draft: popup báo lỗi quy tắc, không cho sao chép.
- Bản sao thuộc Sales chủ nguồn; file đính kèm đi theo bước đã chọn (Sales clone nháp: file Sales; ADMIN: file của các section thuộc bước, cộng dồn) và popup không có chỗ chọn file. Copy file lỗi thì popup báo lỗi chung và không tạo bản sao. Mô tả trong popup: ADMIN «…với dữ liệu và tệp đính kèm từ đầu đến hết bước bạn chọn»; Sales «…Thông tin khách hàng, quy cách và tệp đính kèm của Sales được sao chép».
