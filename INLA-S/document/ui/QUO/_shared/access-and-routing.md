# QUO — Access and routing

Rules runtime dùng chung cho các màn trong `QuotePages.tsx`. Guard riêng từng export nằm ở `validations.md` của màn.

Sales create/edit/view: module [`sales-module.md`](sales-module.md) (`SaleQuoteForm`, `SaleViewForm`).

Nguồn: `App.tsx` (`RequireAuth`, `RequirePath`), `src/auth/routeAccess.ts` (`mapPermittedURLs`, `canAccessPath`; re-export từ `cognito.ts`), và các lib mà page gọi. Logic chi tiết BM02 / QA / R&D nằm ở lib, không định nghĩa lại trong page.

## Lớp route

`RequirePath` gọi `canAccessPath(mapPermittedURLs(user.groups), pathname)`.

- `mapPermittedURLs` hợp pattern của mọi group user có. Không group, hoặc group lạ: chỉ `/shared/forbidden` và `/shared/not-found`.
- `canAccessPath(permittedURLs, path)` chọn pattern cụ thể nhất trong catalog. Pattern tĩnh thắng splat `/quotations/:code/*`, nên splat xem không mở `/edit`. Splat mở mọi tab còn lại. `/accounting`, `/send` và `/approval` (bước Giám đốc, migration `055`) đã bỏ; catalog giữ ba pattern này để splat không mở chúng.

| Việc | Group được vào |
|------|----------------|
| Xem `/quotations/:code/*` (gồm `/quotations/:code`, `qa`, `consolidation`, `closing`, `files`, `history`, `revisions`, `sla`, `snapshot`) | ADMIN, DIRECTOR, EXECUTOR, SALES, QA, R&D, ACCOUNTING |
| List `/quotations` | ADMIN, DIRECTOR, EXECUTOR, SALES, QA, R&D, ACCOUNTING |
| `/quotations/new`, `/resubmit`, `similar-product`, `similar-customer` | SALES |
| `/quotations/clone` | SALES (clone nháp của mình), ADMIN (clone báo giá không phải draft, chọn bước) |
| `/quotations/:code/edit` | SALES |

Sidebar mục **Báo giá** (trỏ `/quotations`) chỉ role ADMIN. Các group khác mở list bằng URL, không thấy mục menu.

## Quyền sửa form

Ai mở được báo giá thì thấy mọi tab (`quoteTabs`). Group được sửa form khai báo ở `formEditGroups` trong `routeAccess.ts`, hỏi qua `canEditForm`:

| Form | Group |
|------|-------|
| `salesDraft` | SALES |
| `qa` | QA |
| `rnd` | R&D |
| `consolidation` | EXECUTOR |

Tab «Kết quả» (`closing`, QUO-13) không qua `formEditGroups`: chỉ `canCloseQuotation` (SALES, chủ báo giá, `approved` / `rejected`).

Link mã báo giá ở Danh sách báo giá, Tổng quan, tab Báo giá của khách hàng, bảng chi tiết Báo cáo vận hành và danh sách báo giá tương tự (`quotationListLinkTo` → `quotationDetailLinkForViewer`) mở cùng tab với màn Công việc (`taskTabHref`): QA / R&D + `qa_rnd_review` → `qa`; EXECUTOR + `executor_consolidation` → `consolidation`; Sales chủ + `draft` → `/edit`; Sales chủ + `approved` / `rejected` → `closing`; còn lại → trang xem. Mở `/edit` của báo giá không còn là nháp cũng chuyển theo luật này (không về trang xem cố định).

Page thêm điều kiện bản ghi (trạng thái, task mở, owner) qua `quotationAccess.ts`. Không đủ điều kiện: form chỉ đọc. ADMIN, DIRECTOR, ACCOUNTING chỉ đọc khi đứng riêng. Người thuộc nhiều nhóm có quyền là hợp các nhóm (ví dụ ADMIN + EXECUTOR vào tab Tổng hợp và sửa được form Tổng hợp); tab mặc định và quyền sửa dùng cùng luật này (`groupMayEdit` trong `quotationAccess.ts`).

## Guard xem chi tiết (page)

`QuotationLayout` (`quotationContext.tsx`), sau khi `getQuotation` xong, gọi `canViewQuotationDetail`:

- `draft`: chỉ SALES là owner, xem chỉ đọc (xem BM02, tải file). SALES khác, ADMIN và mọi group khác không vào. Sửa nháp vẫn ở `/edit`.
- Không `draft`: SALES là owner, hoặc user có QA, R&D, EXECUTOR, ACCOUNTING, DIRECTOR, ADMIN. Nhiều group thì hợp quyền.
- Không thỏa → `/shared/forbidden`, không render nội dung tab.

Shell này bọc QUO-05, QUO-06, QUO-08, QUO-11, QUO-12, HIS-02, và snapshot. QUO-03 (`/edit`) không đi qua shell; `SaleQuoteForm` tự chặn khi không còn draft hoặc không phải owner.

Page còn guard sửa form. Xem:

| Màn | Route | Guard riêng |
|-----|-------|-------------|
| [QUO-01](../01/validations.md) | `/quotations` | List: nút, link, xóa nháp. Route: mọi group đã biết. Sidebar chỉ ADMIN |
| [QUO-02](../02/validations.md) | `/quotations/new` | Route chỉ SALES; form Sales |
| [QUO-03](../03/validations.md) | `/quotations/:code/edit` | Draft + owner |
| [QUO-05](../05/validations.md) | `/quotations/:code` | View BM02 + `canViewQuotationDetail` |
| [QUO-06](../06/validations.md) | `/quotations/:code/qa` | Mọi người xem; sửa: QA / R&D (QUO-07 cùng tab) |
| [QUO-08](../08/validations.md) | `/quotations/:code/consolidation` | Mọi người xem; sửa: EXECUTOR, `executor_consolidation` |
| [QUO-13](../13/validations.md) | `/quotations/:code/closing` | Mọi người xem; chốt kết quả: Sales chủ, `approved` / `rejected` |
| [QUO-11](../11/validations.md) | `/quotations/:code/files` | File đính kèm |
| [QUO-12](../12/validations.md) | `/quotations/:code/history` | Lịch sử (đọc) |
| [HIS-02](../../HIS/02/validations.md) | `/quotations/:code/revisions` | Revision (đọc) |

Clone, resubmit, similar, snapshot **không** nằm trong `QuotePages.tsx` (`QuoteFlows.tsx`).

## Helper cục bộ trong `QuotePages.tsx`

Tab «File đính kèm» (QUO-11) chỉ xem / tải xuống, không có upload. Quyền thêm kết cấu giấy QA và upload R&D: `canAddQaPaperStructure`, `canUploadRndFiles` trong `quotationAccess.ts`.

Không nhân bản logic role đã có trong `quotationAccess.ts`; page chỉ **gọi** helper đó.

## Phụ thuộc

Các file dưới đây không định nghĩa trong `QuotePages.tsx`, nhưng rule của chúng điều khiển màn.

| File/lib | Rule ảnh hưởng màn |
|----------|-------------------|
| `quotationAccess.ts` | `canViewQuotationDetail`, canEdit, list link (page chỉ **gọi**) |
| `routeAccess.ts` | Allow-list `permittedByGroup`, `mapPermittedURLs`, `canAccessPath`; group sửa form `canEditForm` |
| `bm02LineItems.ts` | Validation BM02 trên Sales form |
| `qaRndLineData.ts` | QA/RND validate + persist capability |
| `quotationContext.tsx` | Layout, fetch detail, tab shell, cancel admin (`canAdminCancelQuotation`) |
| `QuoteFlows.tsx` | Clone / resubmit / similar — không nằm trong `QuotePages.tsx` |

## Tóm tắt theo workflow

```mermaid
flowchart LR
  subgraph sales [Sales-only trong QuotePages]
    A[Create/Edit draft] --> B[validate BM02 + contact]
    B --> C[Save dirty / Submit]
  end
  subgraph wf [Theo workflowStatus + task]
    D[qa_rnd_review] --> QA[QA/R&D tabs]
    E[executor_consolidation] --> EX[EXECUTOR]
    EX -->|Hoàn thành| AR[approved / rejected]
    AR -->|Sales chủ chốt kết quả QUO-13| CL[closed]
  end
  C --> D
```
