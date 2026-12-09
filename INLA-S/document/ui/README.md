# Per-screen UI specifications (`document/ui/`)

Mô tả chi tiết từng màn — bổ sung `Screen_Inventory_Quotation_Management_MVP.md` và spec domain.

**Agents:** skill `frontend-screen-ui-spec` khi user yêu cầu mô tả/cập nhật màn hình.

## Cấu trúc thư mục (bắt buộc)

Một **Screen ID** = một **thư mục**; có thể nhiều file markdown theo chủ đề:

```text
document/ui/
  shared/
    AppShell/
      layout.md      # Sidebar, header, main — đọc trước mọi Page trong AppShell
  _shared/           # (legacy) redirect → shared/AppShell/layout.md
  {MODULE}/          # AUTH, DASH, QUO, CUS, TASK, HIS, RPT, ADM, SHR
    {NN}/            # số 2 chữ số từ Screen ID (QUO-01 → QUO/01/)
      README.md      # tùy chọn — index màn + link file con
      layout.md      # tùy chọn — bố cục trong main (chrome → shared/AppShell)
      screens.md     # entry chính: fields, bảng, trạng thái, API tóm tắt
      buttons.md     # nút, link, hành động, modal actions
      validations.md # client/API, enum, phân quyền, business rules trên UI
      …              # mở rộng sau: fields.md, modals.md, tables.md, …
```

### Ánh xạ Screen ID → path

| Screen ID | Path ui/ |
|-----------|----------|
| `QUO-01` | `QUO/01/` |
| `CUS-09` | `CUS/09/` |
| `AUTH-01` | `AUTH/01/` |

Parse: tách `{MODULE}-{NN}` → `document/ui/{MODULE}/{NN}/`.

### File entry

1. Đọc [`shared/AppShell/layout.md`](shared/AppShell/layout.md) khi mô tả chrome; thêm `layout.md` trong thư mục màn nếu cần bố cục `main`.
2. Đọc **`screens.md`** trong thư mục màn — **chỉ** phần riêng màn; **không** copy lại sidebar/header đầy đủ.
3. Các file con: `buttons.md`, `validations.md`, …

H1 trong `screens.md`:

```markdown
# QUO-01 — Tên màn hình (màn hình)
```

## Thứ tự ưu tiên nguồn

1. Code (`frontend/`, API) — ground truth.
2. `document/ui/{MODULE}/{NN}/*.md`
3. `spec-deltas/`
4. Screen Inventory + domain spec.

## Index màn (cập nhật khi thêm màn)

| Screen ID | Path | Route | Ghi chú |
|-----------|------|-------|---------|
| QUO-01 | [QUO/01/](QUO/01/) | `/quotations` | Danh sách báo giá |
| QUO-02 | [QUO/02/](QUO/02/) | `/quotations/new` | Tạo báo giá mới (`QuoteForm`) |
| QUO-03 | [QUO/03/](QUO/03/) | `/quotations/:code/edit` | Sửa nháp; form → QUO-02 |
| QUO-05 | [QUO/05/](QUO/05/) | `/quotations/:code` | Tab yêu cầu / view BM02 |
| QUO-06 | [QUO/06/](QUO/06/) | `/quotations/:code/qa` | QA; QUO-07 R&D cùng tab |
| QUO-08 | [QUO/08/](QUO/08/) | `/quotations/:code/consolidation` | EXECUTOR tổng hợp |
| QUO-09 | [QUO/09/](QUO/09/) | — | Kế toán — đã bỏ khỏi quy trình (2026-12-01) |
| QUO-10 | [QUO/10/](QUO/10/) | — | Phê duyệt — đã bỏ khỏi quy trình (2026-12-08) |
| QUO-11 | [QUO/11/](QUO/11/) | `/quotations/:code/files` | File đính kèm |
| QUO-12 | [QUO/12/](QUO/12/) | `/quotations/:code/history` | Lịch sử |
| HIS-02 | [HIS/02/](HIS/02/) | `/quotations/:code/revisions` | Danh sách revision |
| ADM-06..08 | [ADM/06/](ADM/06/) | `/admin/sla`, `/admin/sla/edit`, `/admin/sla/history` | Cấu hình SLA, sửa, lịch sử |
| RPT-01 | [RPT/01/](RPT/01/) | `/reports` | Báo cáo vận hành |
| RPT-02 | [RPT/02/](RPT/02/) | `/reports/business` | Báo cáo kết quả kinh doanh |
| RPT-03 | [RPT/03/](RPT/03/) | `/reports/departments` | Báo cáo hiệu suất phòng ban |
| RPT-04 | [RPT/04/](RPT/04/) | `/reports/resubmit` | Báo cáo tỷ lệ Re-submit |

## Liên kết

- [QUO/_shared/access-and-routing.md](QUO/_shared/access-and-routing.md) — route guard, phụ thuộc lib, workflow báo giá
- [QUO/_shared/print-form.md](QUO/_shared/print-form.md) — nút in form Sales / QA / R&D (PDF từ backend)
- [Screen_Inventory_Quotation_Management_MVP.md](../Screen_Inventory_Quotation_Management_MVP.md)
- [frontend/docs/screens.md](../../frontend/docs/screens.md)