import { listQuotations, QuotationsApiError, type QuotationTableRow } from "../api/quotations";
import { quotationDisplayCustomerName } from "./quotationMappers";
import { cycleTypeLabel, workflowStatusLabel } from "./quotationLabels";
import type { AuthUser } from "../auth/cognito";
import { quotationDetailLinkForViewer } from "./quotationAccess";
import { DEFAULT_PAGE_SIZE } from "./pagination";
import type { TaskInboxRow } from "./taskInbox";
import { workflowPhaseLabel } from "./taskInbox";

/** Tất cả báo giá đã gửi (không draft) — phân trang GET `/quotations`, giữ thứ tự API trả về. */
export async function fetchAllQuotationsExcludingDraft(): Promise<QuotationTableRow[]> {
  const pageSize = DEFAULT_PAGE_SIZE;
  let page = 1;
  const out: QuotationTableRow[] = [];

  for (;;) {
    const batch = await listQuotations({ page, pageSize }, { redirectOnForbidden: false });
    out.push(...batch.quotations.filter((q) => q.workflowStatus !== "draft"));
    if (page * pageSize >= batch.total) break;
    page += 1;
  }

  return out;
}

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
    actionHref: quotationDetailLinkForViewer(q.code, q, user),
    valueLabel: "—",
    sortKey: new Date(q.createdAt).getTime(),
  };
}