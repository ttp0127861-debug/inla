import {
  type QuotationTask,
  type TaskInboxItem,
  type TaskType,
  type WorkflowStatus,
} from "../api/quotations";
import { quotationDisplayCustomerName } from "./quotationMappers";
import { cycleTypeLabel, slaAlertLabel, taskTypeLabel } from "./quotationLabels";
import { quoteHref } from "../pages/quotation/quotationContext";

export type SlaFilter = "all" | "overdue" | "warning" | "normal";

export type TaskInboxRow = {
  quotationCode: string;
  customerName: string;
  cycleLabel: string;
  workflowStatus?: WorkflowStatus;
  stepLabel: string;
  deadlineLabel: string;
  slaBadge: string;
  slaState: string;
  actionHref: string;
  /** false: task không có SLA (`sales_draft`) hoặc không có task — cột Cảnh báo SLA hiện «—». */
  hasSla?: boolean;
};

export function workflowPhaseLabel(status: WorkflowStatus): string {
  const map: Record<WorkflowStatus, string> = {
    draft: "Bản nháp",
    cancelled: "Đã hủy",
    qa_rnd_review: "Vòng QA / R&D",
    executor_consolidation: "Tổng hợp báo giá",
    approved: "Đã phê duyệt",
    rejected: "Từ chối",
    closed: "Đã kết thúc",
  };
  return map[status] ?? status;
}

export function taskTabHref(code: string, taskType: TaskType): string {
  const segment: Partial<Record<TaskType, string>> = {
    qa_rnd_review: "qa",
    executor_consolidation: "consolidation",
    sales_closing: "closing",
    sales_draft: "edit",
  };
  const path = segment[taskType];
  return path ? quoteHref(code, path) : quoteHref(code);
}

export function formatDeadline(iso: string | null | undefined): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date
    .toLocaleString("vi-VN", {
      hour: "2-digit",
      minute: "2-digit",
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour12: false,
    })
    .replace(",", " -");
}

export function slaBadgeText(task: QuotationTask): string {
  const state = task.slaAlertState ?? "normal";
  return slaAlertLabel(state) ?? "Trong hạn";
}

export function mapTaskInboxItem(item: TaskInboxItem): TaskInboxRow {
  const { quotation, task } = item;
  // ACCOUNTING, DIRECTOR, ADMIN: báo giá chưa có task trong vòng hiện tại.
  if (!task) {
    return {
      quotationCode: quotation.code,
      customerName: quotationDisplayCustomerName(quotation),
      cycleLabel: `${workflowPhaseLabel(quotation.workflowStatus)} · ${cycleTypeLabel(quotation.currentCycleType)}`,
      workflowStatus: quotation.workflowStatus,
      stepLabel: "—",
      deadlineLabel: "—",
      slaBadge: "—",
      slaState: "normal",
      actionHref: quoteHref(quotation.code),
      hasSla: false,
    };
  }
  const slaState = task.slaAlertState ?? "normal";
  return {
    quotationCode: quotation.code,
    customerName: quotationDisplayCustomerName(quotation),
    cycleLabel: `${workflowPhaseLabel(quotation.workflowStatus)} · ${cycleTypeLabel(quotation.currentCycleType)}`,
    workflowStatus: quotation.workflowStatus,
    stepLabel: taskTypeLabel(task.taskType),
    deadlineLabel: formatDeadline(task.slaDeadlineAt),
    slaBadge: slaBadgeText(task),
    slaState,
    actionHref: taskTabHref(quotation.code, task.taskType),
    hasSla: task.taskType !== "sales_draft",
  };
}

export const QUOTATION_LIST_FORBIDDEN_HINT =
  "Bạn chưa có quyền xem toàn bộ báo giá — đang hiển thị các công việc được giao cho bạn.";

