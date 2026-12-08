import type { CycleType, TaskType, WorkflowStatus } from "../../api/quotations";
import { getQuotation, listQuotations } from "../../api/quotations";
import { quotationDisplayCustomerName } from "../../lib/quotationMappers";
import type {
  BusinessReportResponse,
  DepartmentsReportResponse,
  OperationsReportResponse,
  ResubmitReportResponse,
} from "../../api/reports";
import { activeSlaTask, taskTypeLabel, workflowStatusLabel } from "../../lib/quotationLabels";
import type { ReportFilterState } from "./reportConstants";
import type { DonutSegment } from "./donutGeometry";

export type OpsDetailRow = {
  code: string;
  customerName: string;
  cycleType: CycleType | undefined;
  workflowStatus: WorkflowStatus;
  slaState: string;
  processedLabel: string;
};

export type OpsReportView = {
  total: number;
  /** Một cột mỗi trạng thái có báo giá, theo thứ tự API; màu và nhãn cột lấy từ badge của trạng thái. */
  statusBars: { status: WorkflowStatus; label: string; value: number }[];
  detailRows: OpsDetailRow[];
};

export type ReportKpi = { label: string; value: string; hint: string; tone?: "ok" | "danger" | "neutral" };

export type BusinessReportView = {
  /** Hàng chính: tỷ lệ thắng tính theo SKU. */
  skuKpis: ReportKpi[];
  /** Hàng phụ: số báo giá đã chốt (báo giá won khi có ít nhất 1 SKU won). */
  quotationKpis: ReportKpi[];
  /** Tỷ trọng SKU thành công / thất bại; màu theo badge (xanh lá / đỏ). */
  outcomeSplit: DonutSegment[];
  sent: number;
  skuSent: number;
  /** Tỷ lệ thắng theo SKU, ví dụ «62,5%»; «—» khi chưa có SKU chốt. */
  skuWinRateLabel: string;
  /** Dòng phụ giữa donut, ví dụ «48 SKU đã chốt». */
  skuSentLabel: string;
  recentLostOutcomes: { code: string; dateLabel: string; reason: string }[];
};

export type DeptReportRowView = {
  taskType: string;
  name: string;
  /** Thời gian xử lý trung bình (giờ); null khi không có task nào đủ giờ bắt đầu / hoàn thành. */
  avgHours: number | null;
  /** Định mức SLA trung bình (giờ) của các task đó. */
  slaHours: number | null;
  avgLabel: string;
  slaLabel: string;
  completedTasks: number;
  overSlaCount: number;
  /** «3 task trễ hạn (12,5%)». */
  overSlaLabel: string;
  /** Vượt định mức = thời gian trung bình > SLA trung bình (user chốt 2026-12-08), không phải «có task trễ». */
  overSla: boolean;
};

export type DeptReportView = {
  /** Hàng KPI tổng: task hoàn thành, đúng hạn, trễ hạn, phòng vượt định mức (cộng từ các phòng). */
  kpis: ReportKpi[];
  departments: DeptReportRowView[];
};

export type ResubmitReportView = {
  avgRate: string;
  avgRounds: string;
  trend: { label: string; rate: number }[];
};

/** Màu kết quả theo badge của app: thành công như «Đã phê duyệt», thất bại như «Từ chối phê duyệt» (`workflowStatusVariantClass`). */
export const OUTCOME_COLORS = {
  won: { color: "#047857", lightColor: "#34d399", softColor: "#ecfdf5" },
  lost: { color: "#b91c1c", lightColor: "#f87171", softColor: "#fef2f2" },
} as const;

const countFormatter = new Intl.NumberFormat("vi-VN");

function formatCount(value: number): string {
  return countFormatter.format(value);
}

const TASK_TYPES: readonly TaskType[] = ["qa_rnd_review", "executor_consolidation", "sales_closing"];

/** Giờ dạng vi-VN 1 chữ số thập phân («12,5»); null → «—». */
function formatHours(value: number | null | undefined): string {
  if (value == null || Number.isNaN(value)) return "—";
  return value.toLocaleString("vi-VN", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
}

function formatPercentFraction(value: number | null | undefined): string {
  if (value == null || Number.isNaN(value)) return "—";
  return `${(value * 100).toFixed(1).replace(".", ",")}%`;
}

function formatDecimal(value: number | null | undefined, suffix = ""): string {
  if (value == null || Number.isNaN(value)) return "—";
  const text = value.toLocaleString("vi-VN", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  return suffix ? `${text}${suffix}` : text;
}

function monthShortLabel(yyyyMm: string): string {
  const month = Number(yyyyMm.split("-")[1]);
  return Number.isFinite(month) ? `T${month}` : yyyyMm;
}

function inReportRange(iso: string, fromDate: string, toDate: string): boolean {
  const day = iso.slice(0, 10);
  return day >= fromDate && day <= toDate;
}

async function mapInChunks<T, R>(items: T[], size: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = [];
  for (let i = 0; i < items.length; i += size) {
    const chunk = items.slice(i, i + size);
    out.push(...(await Promise.all(chunk.map(fn))));
  }
  return out;
}

async function loadOperationsDetailRows(filters: ReportFilterState): Promise<OpsDetailRow[]> {
  const listed = await listQuotations({ pageSize: 100 });
  const scoped = listed.quotations
    .filter((row) => inReportRange(row.createdAt, filters.fromDate, filters.toDate))
    .slice(0, 50);
  const details = await mapInChunks(scoped, 6, (row) => getQuotation(row.code));
  return details.map((detail, index) => {
    const slaTask = activeSlaTask(detail.tasks);
    const listRow = scoped[index];
    return {
      code: detail.quotation.code,
      customerName: quotationDisplayCustomerName({
        customerName: listRow?.customerName ?? detail.quotation.customerName,
        customerSnapshot: detail.customerSnapshot,
      }),
      cycleType: detail.quotation.currentCycleType,
      workflowStatus: detail.quotation.workflowStatus,
      slaState: slaTask?.slaAlertState ?? "normal",
      processedLabel: "—",
    };
  });
}

export async function mapOperationsReport(
  response: OperationsReportResponse,
  filters: ReportFilterState,
): Promise<OpsReportView> {
  const statusBars = response.byWorkflowStatus
    .filter((row) => row.count > 0)
    .map((row) => ({
      status: row.workflowStatus,
      label: workflowStatusLabel(row.workflowStatus),
      value: row.count,
    }));
  let detailRows: OpsDetailRow[] = [];
  if (response.total > 0) {
    try {
      detailRows = await loadOperationsDetailRows(filters);
    } catch {
      detailRows = [];
    }
  }
  return { total: response.total, statusBars, detailRows };
}

export function isOperationsEmpty(view: OpsReportView): boolean {
  return view.total === 0 || view.statusBars.length === 0;
}

function formatReportDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString("vi-VN");
}

export function mapBusinessReport(response: BusinessReportResponse): BusinessReportView {
  const { sent, won, lost, skuSent, skuWon, skuLost, skuWinRate, recentLostOutcomes } = response;
  const skuLostRate = skuSent > 0 ? skuLost / skuSent : null;
  const lostRows =
    recentLostOutcomes?.map((row) => ({
      code: row.quotationCode,
      dateLabel: formatReportDate(row.lostAt),
      reason: row.reason?.trim() ? row.reason : "—",
    })) ?? [];
  return {
    sent,
    skuSent,
    skuSentLabel: `${formatCount(skuSent)} SKU đã chốt`,
    skuWinRateLabel: skuSent > 0 ? formatPercentFraction(skuWinRate ?? skuWon / skuSent) : "—",
    recentLostOutcomes: lostRows.slice(0, 5),
    skuKpis: [
      {
        label: "SKU đã chốt",
        value: formatCount(skuSent),
        hint: skuSent > 0 ? "SKU có kết quả won / lost" : "Chưa có SKU chốt kết quả trong kỳ",
        tone: "neutral",
      },
      {
        label: "SKU thành công (Won)",
        value: formatCount(skuWon),
        hint: skuSent > 0 ? `Tỷ lệ thắng ${formatPercentFraction(skuWinRate ?? skuWon / skuSent)}` : "Tỷ lệ thắng —",
        tone: "ok",
      },
      {
        label: "SKU thất bại (Lost)",
        value: formatCount(skuLost),
        hint: skuSent > 0 ? `Tỷ lệ thua ${formatPercentFraction(skuLostRate)}` : "Tỷ lệ thua —",
        tone: "danger",
      },
    ],
    quotationKpis: [
      { label: "Báo giá đã chốt", value: formatCount(sent), hint: "báo giá có kết quả", tone: "neutral" },
      { label: "Báo giá thành công", value: formatCount(won), hint: "có ít nhất 1 SKU thành công", tone: "neutral" },
      { label: "Báo giá thất bại", value: formatCount(lost), hint: "mọi SKU đều thất bại", tone: "neutral" },
    ],
    outcomeSplit: [
      { label: "Thành công", value: skuWon, ...OUTCOME_COLORS.won },
      { label: "Thất bại", value: skuLost, ...OUTCOME_COLORS.lost },
    ].filter((segment) => segment.value > 0),
  };
}

export function isBusinessEmpty(view: BusinessReportView): boolean {
  return view.sent === 0;
}

export function mapDepartmentsReport(response: DepartmentsReportResponse): DeptReportView {
  const departments = mapDepartmentRows(response);
  const completed = departments.reduce((sum, dept) => sum + dept.completedTasks, 0);
  const late = departments.reduce((sum, dept) => sum + dept.overSlaCount, 0);
  const onTime = completed - late;
  const over = departments.filter((dept) => dept.overSla);
  return {
    departments,
    kpis: [
      { label: "Task hoàn thành", value: formatCount(completed), hint: `trong kỳ, ${formatCount(departments.length)} phòng ban`, tone: "neutral" },
      {
        label: "Đúng hạn",
        value: completed > 0 ? formatPercentFraction(onTime / completed) : "—",
        hint: `${formatCount(onTime)} / ${formatCount(completed)} task`,
        tone: "ok",
      },
      {
        label: "Trễ hạn",
        value: formatCount(late),
        hint: completed > 0 ? `task · ${formatPercentFraction(late / completed)}` : "task",
        tone: "danger",
      },
      {
        label: "Phòng vượt định mức",
        value: `${formatCount(over.length)} / ${formatCount(departments.length)}`,
        hint: over.length > 0 ? over.map((dept) => dept.name).join(", ") : "Không có phòng nào",
        tone: "neutral",
      },
    ],
  };
}

function mapDepartmentRows(response: DepartmentsReportResponse): DeptReportRowView[] {
  return response.departments
      .filter((row) => row.completedTasks > 0)
      .map((row) => {
        const known = (TASK_TYPES as readonly string[]).includes(row.taskType);
        return {
          taskType: row.taskType,
          name: known ? taskTypeLabel(row.taskType as TaskType) : row.departmentLabel,
          avgHours: row.avgDurationHours,
          slaHours: row.avgSlaHours,
          avgLabel: formatHours(row.avgDurationHours),
          slaLabel: formatHours(row.avgSlaHours),
          completedTasks: row.completedTasks,
          overSlaCount: row.overSlaCount,
          overSlaLabel: `${formatCount(row.overSlaCount)} task trễ hạn (${formatPercentFraction(row.overSlaCount / row.completedTasks)})`,
          overSla: row.avgDurationHours != null && row.avgSlaHours != null && row.avgDurationHours > row.avgSlaHours,
        };
      });
}

export function isDepartmentsEmpty(view: DeptReportView): boolean {
  return view.departments.length === 0;
}

export function mapResubmitReport(response: ResubmitReportResponse): ResubmitReportView {
  return {
    avgRate: formatPercentFraction(response.avgResubmitRate),
    avgRounds: formatDecimal(response.avgCyclesPerQuotation, " vòng"),
    trend: response.monthlySeries.map((point) => ({
      label: monthShortLabel(point.month),
      rate: point.resubmitRate != null ? Math.round(point.resubmitRate * 1000) / 10 : 0,
    })),
  };
}

export function isResubmitEmpty(view: ResubmitReportView): boolean {
  return view.trend.length === 0 && view.avgRate === "—";
}
