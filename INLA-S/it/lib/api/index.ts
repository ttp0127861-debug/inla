/**
 * Type của response API, sinh từ `backend/<module>/openapi.yaml` (hợp đồng API duy nhất) bằng `npm run gen:api`.
 * `npm run typecheck` sinh lại trước khi kiểm, nên assertion dùng field không có trong hợp đồng sẽ lỗi typecheck.
 * Không sửa tay `quotation.ts` / `customer.ts` / `configuration.ts`.
 */
import type { components as Q, operations as QO } from "./quotation.ts";
import type { components as C } from "./customer.ts";
import type { components as G } from "./configuration.ts";

type QS = Q["schemas"];
type CS = C["schemas"];
type GS = G["schemas"];

export type Quotation = QS["Quotation"];
/** `GET /quotations/{code}`: header + dòng tóm tắt (không có currentCycle, tasks, customerSnapshot). */
export type QuotationLanding = QS["QuotationLandingResponse"];
export type CloneOptionsResponse = QS["CloneOptionsResponse"];
/** Dòng `GET /quotations` (có `currentCycleType`). */
export type QuotationTableRow = QS["QuotationTableRow"];
export type QuotationTableListResponse = QS["QuotationTableListResponse"];
export type QuotationLineItemSales = QS["QuotationLineItemSales"];
export type QuotationTask = QS["QuotationTask"];
/** Cấu hình SLA (`/sla-configurations`, ADMIN; module `backend/configuration`). */
export type SlaConfigurationVersion = GS["SlaConfigurationVersion"];
export type SlaConfigurationListResponse = GS["SlaConfigurationListResponse"];
export type SlaConfigurationHistoryResponse = GS["SlaConfigurationHistoryResponse"];
export type TaskInboxResponse = QS["TaskInboxResponse"];
export type WorkflowCycle = QS["WorkflowCycle"];
export type Revision = QS["Revision"];
export type RevisionSnapshot = QS["RevisionSnapshot"];
export type RevisionDetailResponse = QO["getRevision"]["responses"][200]["content"]["application/json"];
export type WorkflowEvent = QS["WorkflowEvent"];
export type HistoryResponse = QS["HistoryResponse"];
export type AuditEvent = QS["AuditEvent"];
/** `GET …/line-items/{n}/qa` và từng phần tử response của `PUT /quotations/{code}/qa`. */
export type QuotationLineItemQa = QS["QuotationLineItemQa"];
export type QaSaveRequest = QS["QaSaveRequest"];
/**
 * Một dòng của `QaSaveRequest`. openapi-typescript sinh `includesQaDetail` thành bắt buộc vì có `default: true`;
 * theo hợp đồng cờ này không bắt buộc (vắng = true), nên dựng lại từ `QaLineItemData` với cờ tùy chọn.
 */
export type QaLineItemInput = QS["QaLineItemData"] & { includesQaDetail?: boolean };
export type QaSaveResponse = QS["QaSaveResponse"];
/** `GET …/line-items/{n}/rnd` và từng phần tử response của `PUT /quotations/{code}/rnd`. */
export type QuotationLineItemRnd = QS["QuotationLineItemRnd"];
export type RndPrintPlate = QS["RndPrintPlate"];
/** Một dòng của `RndSaveRequest`; `includesRndDetail` tùy chọn (vắng = true), như `QaLineItemInput`. */
export type RndLineItemInput = QS["RndLineItemData"] & { includesRndDetail?: boolean };
export type RndSaveResponse = QS["RndSaveResponse"];
export type Attachment = QS["Attachment"];

export type Customer = CS["Customer"];
export type Contact = CS["Contact"];
export type CustomerListResponse = CS["CustomerListResponse"];
export type ContactListResponse = CS["ContactListResponse"];
export type CustomerResponse = CS["CustomerResponse"];
export type ContactResponse = CS["ContactResponse"];
/** `GET …/line-items/{n}/executor` và từng phần tử `lineItems` của response `PUT …/executor/consolidation` (QUO-08). */
export type QuotationLineItemExecutor = QS["QuotationLineItemExecutor"];
/** Một dòng của `ExecutorSaveRequest`; `includesExecutorDetail` (vắng = true) và `rejected` (vắng = false) tùy chọn. */
export type ExecutorLineItemInput = Omit<QS["ExecutorLineItemInput"], "includesExecutorDetail" | "rejected"> & {
  includesExecutorDetail?: boolean;
  rejected?: boolean;
};
export type ExecutorSaveRequest = Omit<QS["ExecutorSaveRequest"], "lineItems"> & { lineItems: ExecutorLineItemInput[] };
export type ExecutorSaveResponse = QS["ExecutorSaveResponse"];
export type ExecutorConsolidationData = QS["ExecutorConsolidationData"];
