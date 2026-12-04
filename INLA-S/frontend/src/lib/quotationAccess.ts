import type { AuthUser } from "../auth/cognito";
import { canEditForm, type QuotationForm } from "../auth/routeAccess";
import type { Quotation, QuotationDetailResponse, QuotationTask, TaskType, WorkflowStatus } from "../api/quotations";
import { quoteHref } from "../pages/quotation/quotationContext";

function viewerSalesOwnerKeys(user: AuthUser | null | undefined): string[] {
  if (!user) return [];
  const keys: string[] = [];
  const email = user.email.trim().toLowerCase();
  if (email) keys.push(email);
  const username = user.username.trim();
  if (username.includes("@")) {
    const asEmail = username.toLowerCase();
    if (!keys.includes(asEmail)) keys.push(asEmail);
  }
  return keys;
}

export function quotationOwnerMatches(
  quotation: Pick<Quotation, "salesOwnerUsername">,
  user: AuthUser | null | undefined,
): boolean {
  const owner = quotation.salesOwnerUsername.trim().toLowerCase();
  if (!owner) return false;
  return viewerSalesOwnerKeys(user).some((key) => key === owner);
}

export function viewerIsSales(user: AuthUser | null | undefined): boolean {
  return Boolean(user?.groups.includes("SALES"));
}

export function viewerIsAdmin(user: AuthUser | null | undefined): boolean {
  return Boolean(user?.groups.includes("ADMIN"));
}

/** Groups that may open another sales user's non-draft quotation. */
const groupsThatViewOthers = ["QA", "R&D", "EXECUTOR", "ACCOUNTING", "DIRECTOR", "ADMIN"] as const;

/**
 * Page guard for the quotation detail shell (`/quotations/:code` and its tabs).
 * Draft: SALES owner only (read-only view; T19 14/17). Other groups, ADMIN included, do not see a draft.
 * Non-draft: SALES owner, or any group in `groupsThatViewOthers` (group union).
 */
export function canViewQuotationDetail(
  quotation: Pick<Quotation, "workflowStatus" | "salesOwnerUsername">,
  user: AuthUser | null | undefined,
): boolean {
  if (!user) return false;
  const ownerSales = viewerIsSales(user) && quotationOwnerMatches(quotation, user);
  if (quotation.workflowStatus === "draft") return ownerSales;
  if (ownerSales) return true;
  return groupsThatViewOthers.some((group) => user.groups.includes(group));
}

export function viewerHasRole(user: AuthUser | null | undefined, role: string): boolean {
  if (!user) return false;
  return user.groups.includes(role) || user.role === role;
}

export function taskIsOpen(task: QuotationTask | undefined): boolean {
  if (!task) return false;
  return task.taskStatus === "pending" || task.taskStatus === "in_progress";
}

export function findTask(tasks: QuotationTask[], taskType: TaskType): QuotationTask | undefined {
  return tasks.find((t) => t.taskType === taskType);
}

export function quotationListLinkTo(
  code: string,
  quotation: Pick<Quotation, "workflowStatus" | "salesOwnerUsername">,
  user: AuthUser | null | undefined,
): string {
  if (viewerIsSales(user) && quotation.workflowStatus === "draft" && quotationOwnerMatches(quotation, user)) {
    return quoteHref(code, "edit");
  }
  return quotationDetailLinkForViewer(code, quotation, user);
}

/** Tab chi tiết phù hợp workflow + vai trò (dashboard, deep link, mặc định). */
export function quotationDetailLinkForViewer(
  code: string,
  quotation: Pick<Quotation, "workflowStatus" | "salesOwnerUsername">,
  user: AuthUser | null | undefined,
): string {
  if (!user) return quoteHref(code);

  if (quotation.workflowStatus === "qa_rnd_review" && (viewerHasRole(user, "QA") || viewerHasRole(user, "R&D"))) {
    return quoteHref(code, "qa");
  }
  if (quotation.workflowStatus === "executor_consolidation" && viewerHasRole(user, "EXECUTOR")) {
    return quoteHref(code, "consolidation");
  }
  if (quotation.workflowStatus === "director_review" && viewerHasRole(user, "DIRECTOR")) {
    return quoteHref(code, "approval");
  }
  if (viewerIsSales(user) && quotation.workflowStatus === "draft" && quotationOwnerMatches(quotation, user)) {
    return quoteHref(code, "edit");
  }
  return quoteHref(code);
}

export function canDeleteQuotationDraft(
  quotation: Pick<Quotation, "workflowStatus" | "salesOwnerUsername">,
  user: AuthUser | null | undefined,
): boolean {
  return viewerIsSales(user) && quotation.workflowStatus === "draft" && quotationOwnerMatches(quotation, user);
}

/** List row clone icon: SALES or ADMIN, and the quotation is no longer a draft. */
export function canCloneQuotationFromList(
  quotation: Pick<Quotation, "workflowStatus">,
  user: AuthUser | null | undefined,
): boolean {
  if (!user || quotation.workflowStatus === "draft") return false;
  return viewerIsSales(user) || viewerIsAdmin(user);
}

/** Có nhóm SALES — tạo, sửa, lưu nháp, submit draft của mình. */
export function canSalesEditDraft(user: AuthUser | null | undefined): boolean {
  return Boolean(user && canEditForm(user.groups, "salesDraft"));
}

export function canSalesSaveQuotationDraft(user: AuthUser | null | undefined): boolean {
  return canSalesEditDraft(user);
}

export function canAdminCancelQuotation(workflowStatus: WorkflowStatus): boolean {
  return workflowStatus !== "cancelled";
}

/** Role part of a form, declared in `routeAccess`. ADMIN reads only. */
function groupMayEdit(user: AuthUser | null | undefined, form: QuotationForm): boolean {
  return Boolean(user && !viewerIsAdmin(user) && canEditForm(user.groups, form));
}

export function canAddQaPaperStructure(user: AuthUser | null | undefined): boolean {
  return groupMayEdit(user, "qa");
}

export function canUploadRndFiles(user: AuthUser | null | undefined): boolean {
  return groupMayEdit(user, "rnd");
}

export function canEditQaRndForm(detail: QuotationDetailResponse, user: AuthUser | null | undefined, role: "QA" | "R&D"): boolean {
  if (!groupMayEdit(user, role === "QA" ? "qa" : "rnd")) return false;
  if (detail.quotation.workflowStatus !== "qa_rnd_review") return false;
  const taskType: TaskType = role === "QA" ? "qa_review" : "rnd_review";
  const task = findTask(detail.tasks, taskType);
  if (!task) return true;
  return taskIsOpen(task);
}

export function canEditConsolidationForm(detail: QuotationDetailResponse, user: AuthUser | null | undefined): boolean {
  if (!groupMayEdit(user, "consolidation")) return false;
  if (detail.quotation.workflowStatus !== "executor_consolidation") return false;
  const task = findTask(detail.tasks, "executor_consolidation");
  if (!task) return true;
  return taskIsOpen(task);
}

export function canDirectorDecide(detail: QuotationDetailResponse, user: AuthUser | null | undefined): boolean {
  if (!groupMayEdit(user, "approval")) return false;
  if (detail.quotation.workflowStatus !== "director_review") return false;
  return taskIsOpen(findTask(detail.tasks, "director_review"));
}