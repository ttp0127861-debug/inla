import type { QuotationPrintForm, WorkflowStatus } from "../../api/quotations";

/** Trạng thái báo giá cho phép in từng form (QUO-02/03/06). Quyền theo role do route guard và backend lo. */
const PRINTABLE_STATUSES: Record<QuotationPrintForm, readonly WorkflowStatus[]> = {
  sales: ["qa_rnd_review", "executor_consolidation", "approved", "rejected", "closed"],
  qa: ["executor_consolidation", "approved", "rejected", "closed"],
  rnd: ["executor_consolidation", "approved", "rejected", "closed"],
};

export function canPrintForm(form: QuotationPrintForm, workflowStatus: WorkflowStatus | undefined | null): boolean {
  if (!workflowStatus) return false;
  return PRINTABLE_STATUSES[form].includes(workflowStatus);
}
