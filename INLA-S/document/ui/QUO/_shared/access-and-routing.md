# QUO — Access and routing

Rules runtime dùng chung cho các màn trong `QuotePages.tsx`. Guard riêng từng export nằm ở `validations.md` của màn.

Sales create/edit/view: module [`sales-module.md`](sales-module.md) (`SaleQuoteForm`, `SaleViewForm`).

Nguồn: `App.tsx` (`RequireAuth`, `RequirePath`), `src/auth/routeAccess.ts` (`mapPermittedURLs`, `canAccessPath`; re-export từ `cognito.ts`), và các lib mà page gọi. Logic chi tiết BM02 / QA / R&D nằm ở lib, không định nghĩa lại trong page.

## Lớp route

`RequirePath` gọi `canAccessPath(mapPermittedURLs(user.groups), pathname)`.

- `mapPermittedURLs` hợp pattern của mọi group user có. Không group, hoặc group lạ: chỉ `/shared/forbidden` và `/shared/not-found`.
- `canAccessPath(permittedURLs, path)` chọn pattern cụ thể nhất trong catalog. Pattern tĩnh thắng splat `/quotations/:code/*`, nên splat xem không mở `/qa`, `/rnd`, `/edit`, `/send`, `/consolidation`, `/approval`, `/accounting`.

| Việc | Group được vào |
|------|----------------|
| Xem `/quotations/:code/*` (gồm `/quotations/:code`, `files`, `history`, `revisions`, `sla`, `snapshot`) | ADMIN, DIRECTOR, EXECUTOR, SALES, QA, R&D, ACCOUNTING |
| List `/quotations` | ADMIN, DIRECTOR, EXECUTOR, SALES, QA, R&D, ACCOUNTING |
| `/quotations/new`, `/resubmit`, `similar-product`, `similar-customer` | SALES |
| `/quotations/clone` | SALES, ADMIN |
| `/quotations/:code/edit`, `/send` | SALES |
| `/quotations/:code/qa`, `/rnd` | QA, R&D |
| `/quotations/:code/consolidation` | EXECUTOR |
| `/quotations/:code/approval` | DIRECTOR |
| `/quotations/:code/accounting` | Không group nào. Route vẫn khai báo trong `App.tsx`. |

Sidebar mục **Báo giá** (trỏ `/quotations`) chỉ role ADMIN. Các group khác mở list bằng URL, không thấy mục menu.

## Guard xem chi tiết (page)

`QuotationLayout` (`quotationContext.tsx`), sau khi `getQuotation` xong, gọi `canViewQuotationDetail`:

- `draft`: không ai. Route view không render shell.
- Không `draft`: SALES là owner, hoặc user có QA, R&D, EXECUTOR, ACCOUNTING, DIRECTOR, ADMIN. Nhiều group thì hợp quyền.
- Không thỏa → `/shared/forbidden`, không render nội dung tab.

Shell này bọc QUO-05, QUO-06, QUO-08, QUO-09, QUO-10, QUO-11, QUO-12, HIS-02, snapshot và send. QUO-03 (`/edit`) không đi qua shell; `SaleQuoteForm` tự chặn khi không còn draft hoặc không phải owner.

Page còn guard sửa form. Xem:

| Màn | Route | Guard riêng |
|-----|-------|-------------|
| [QUO-01](../01/validations.md) | `/quotations` | List: nút, link, xóa nháp. Route: mọi group đã biết. Sidebar chỉ ADMIN |
| [QUO-02](../02/validations.md) | `/quotations/new` | `canSalesEditDraft` + form Sales |
| [QUO-03](../03/validations.md) | `/quotations/:code/edit` | Draft + owner |
| [QUO-05](../05/validations.md) | `/quotations/:code` | View BM02 + `canViewQuotationDetail` |
| [QUO-06](../06/validations.md) | `/quotations/:code/qa` | QA / R&D (QUO-07 cùng tab) |
| [QUO-08](../08/validations.md) | `/quotations/:code/consolidation` | EXECUTOR, `executor_consolidation` |
| [QUO-09](../09/validations.md) | `/quotations/:code/accounting` | Allow-list chặn trước khi page render |
| [QUO-10](../10/validations.md) | `/quotations/:code/approval` | DIRECTOR, `director_review` |
| [QUO-11](../11/validations.md) | `/quotations/:code/files` | Đính kèm |
| [QUO-12](../12/validations.md) | `/quotations/:code/history` | Lịch sử (đọc) |
| [HIS-02](../../HIS/02/validations.md) | `/quotations/:code/revisions` | Revision (đọc) |

Clone, resubmit, similar, snapshot **không** nằm trong `QuotePages.tsx` (`QuoteFlows.tsx`).

## Helper cục bộ trong `QuotePages.tsx`

`isAdmin` / `hasRole` dùng cục bộ (thêm kết cấu giấy QA, upload R&D) — **khác** `quotationAccess.viewerHasRole` (có cả `user.role`).

Không nhân bản logic role đã có trong `quotationAccess.ts`; page chỉ **gọi** helper đó.

## Phụ thuộc

Các file dưới đây không định nghĩa trong `QuotePages.tsx`, nhưng rule của chúng điều khiển màn.

| File/lib | Rule ảnh hưởng màn |
|----------|-------------------|
| `quotationAccess.ts` | `canViewQuotationDetail`, canEdit / canDecide, list link (page chỉ **gọi**) |
| `routeAccess.ts` | Allow-list `permittedByGroup`, `mapPermittedURLs`, `canAccessPath` |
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
    F[accounting_review] --> ACC[ACCOUNTING]
    G[director_review] --> DIR[DIRECTOR]
  end
  C --> D
```
