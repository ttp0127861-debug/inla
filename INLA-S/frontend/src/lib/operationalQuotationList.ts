import { QuotationsApiError, type QuotationTableRow } from "../api/quotations";
import { quotationDisplayCustomerName } from "./quotationMappers";
import { cycleTypeLabel, workflowStatusLabel } from "./quotationLabels";
import type { AuthUser } from "../auth/cognito";
import { quotationDetailLinkForViewer } from "./quotationAccess";
import type { TaskInboxRow } from "./taskInbox";
import { workflowPhaseLabel } from "./taskInbox";

export function isQuotationListForbidden(error: unknown): boolean {
  return error instanceof QuotationsApiError && error.status === 403;
}

export function mapQuotationTableRowToWorkRow(q: QuotationTableRow, user?: AuthUser | null): TaskInboxRow {
  const cyclePart = q.currentCycleType ? cycleTypeLabel(q.currentCycleType) : "—";
  return {
    quotationCode: q.code,
    customerName: quotationDisplayCustomerName(q),
    cycleLabel: `${workflowPhaseLabel(q.workflowStatus)} · ${cyclePart}`,
    workflowStatus: q.workflowStatus,
    stepLabel: workflowStatusLabel(q.workflowStatus),
    deadlineLabel: "—",
    slaBadge: "—",
    slaState: "normal",
    // GET `/quotations` không trả SLA — không được khẳng định «Trong hạn».
    hasSla: false,
    actionHref: quotationDetailLinkForViewer(q.code, q, user),
  };
}