import type { CycleType, TaskType, WorkflowStatus } from "./quotations";
import { apiJsonRequest, HttpRequestError } from "./http";

export type ReportDepartment = TaskType;

export type ReportPeriodMeta = {
  fromDate: string;
  toDate: string;
  /** Mốc kỳ (user chốt 2026-12-08): RPT-01 ngày tạo; RPT-02 ngày Sales chốt; RPT-03 ngày hoàn thành task; RPT-04 ngày gửi vòng. */
  periodAnchor: "quotationCreatedAt" | "quotationClosedAt" | "taskCompletedAt" | "cycleSubmittedAt";
};

export type OperationsReportDetail = {
  code: string;
  customerName: string;
  cycleType?: CycleType | null;
  workflowStatus: WorkflowStatus;
  salesOwnerUsername: string;
  slaAlertState: "normal" | "warning" | "overdue";
};

export type OperationsReportResponse = ReportPeriodMeta & {
  total: number;
  /** Tối đa 50 báo giá mới nhất trong kỳ (cùng bộ lọc với `total`). */
  details: OperationsReportDetail[];
  byWorkflowStatus: { workflowStatus: WorkflowStatus; count: number }[];
};

export type RecentLostOutcome = {
  quotationCode: string;
  lineNumber: number;
  lostAt: string;
  reason: string;
};

export type BusinessReportResponse = ReportPeriodMeta & {
  sent: number;
  won: number;
  lost: number;
  winRate: number | null;
  /** SKU đã chốt (won + lost) của các báo giá trên; không gồm SKU bị EXECUTOR từ chối và báo giá chốt trước `059`. */
  skuSent: number;
  skuWon: number;
  skuLost: number;
  /** skuWon / skuSent; null khi skuSent = 0. Tỷ lệ thắng chính (OQ-RPT-05, user chốt 2026-12-08). */
  skuWinRate: number | null;
  /** Tối đa 5 SKU thất bại, ngày chốt mới nhất trước. */
  recentLostOutcomes: RecentLostOutcome[];
};

export type DepartmentReportRow = {
  taskType: string;
  departmentLabel: string;
  avgDurationHours: number | null;
  avgSlaHours: number | null;
  completedTasks: number;
  overSlaCount: number;
};

export type DepartmentsReportResponse = ReportPeriodMeta & {
  departments: DepartmentReportRow[];
};

export type ResubmitMonthlyPoint = {
  month: string;
  submittedQuotations: number;
  quotationsWithResubmit: number;
  resubmitRate: number | null;
};

export type ResubmitReportResponse = ReportPeriodMeta & {
  avgResubmitRate: number | null;
  avgCyclesPerQuotation: number | null;
  submittedQuotations?: number;
  quotationsWithResubmit?: number;
  monthlySeries: ResubmitMonthlyPoint[];
};

export type ReportQueryInput = {
  fromDate: string;
  toDate: string;
  department?: string;
};

export function buildReportQuery(input: ReportQueryInput): string {
  const search = new URLSearchParams();
  if (input.fromDate) search.set("fromDate", input.fromDate);
  if (input.toDate) search.set("toDate", input.toDate);
  if (input.department && input.department !== "all") search.set("department", input.department);
  const qs = search.toString();
  return qs ? `?${qs}` : "";
}

function reportQueryFromFilters(filters: ReportQueryInput & { department: string }): string {
  return buildReportQuery({
    fromDate: filters.fromDate,
    toDate: filters.toDate,
    department: filters.department,
  });
}

async function reportRequest<T>(path: string): Promise<T> {
  try {
    return await apiJsonRequest<T>(path);
  } catch (error) {
    if (error instanceof HttpRequestError) {
      throw new ReportsApiError(error.status, error.code, error.message);
    }
    throw error;
  }
}

export class ReportsApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = "ReportsApiError";
    this.status = status;
    this.code = code;
  }
}

const REPORT_ERROR_MESSAGES: Record<string, string> = {
  NETWORK: "Không kết nối được máy chủ báo cáo.",
  VALIDATION_ERROR: "Bộ lọc báo cáo không hợp lệ. Vui lòng kiểm tra lại khoảng thời gian.",
  UNAUTHORIZED: "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.",
  FORBIDDEN: "Bạn không có quyền xem báo cáo này.",
  INTERNAL_ERROR: "Máy chủ báo cáo gặp lỗi. Vui lòng thử lại sau.",
};

/** Chọn thông báo theo `code`; không hiện `message` tiếng Anh của backend. */
export function reportsErrorMessage(error: unknown): string {
  const code = error instanceof ReportsApiError || error instanceof HttpRequestError ? error.code : "";
  return REPORT_ERROR_MESSAGES[code] ?? "Không tải được báo cáo.";
}

export function fetchOperationsReport(filters: ReportQueryInput & { department: string }): Promise<OperationsReportResponse> {
  return reportRequest(`/reports/operations${reportQueryFromFilters(filters)}`);
}

export function fetchBusinessReport(filters: ReportQueryInput): Promise<BusinessReportResponse> {
  return reportRequest(`/reports/business${buildReportQuery(filters)}`);
}

export function fetchDepartmentsReport(filters: ReportQueryInput & { department: string }): Promise<DepartmentsReportResponse> {
  return reportRequest(`/reports/departments${reportQueryFromFilters(filters)}`);
}

export function fetchResubmitReport(filters: ReportQueryInput): Promise<ResubmitReportResponse> {
  return reportRequest(`/reports/resubmit${buildReportQuery(filters)}`);
}
