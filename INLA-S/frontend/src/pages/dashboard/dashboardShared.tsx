import { type ReactNode } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../../auth/AuthContext";
import { type WorkflowStatus } from "../../api/quotations";
import { viewerIsSales } from "../../lib/quotationAccess";
import { workflowStatusLabel, workflowStatusVariantClass } from "../../lib/quotationLabels";
import { SlaIndicatorBadge } from "../../components/ui/SlaIndicatorBadge";
import { WorkflowStatusBadge } from "../../components/ui/WorkflowStatusBadge";
import { badgeToneClass, type BadgeToneKey } from "../../components/ui/badgeTone";
import { DataTable, PageTitle, Stat } from "../../components/ui/DataTable";
import { SkeletonBar } from "../../components/ui/Skeleton";
import { type TaskInboxRow } from "../../lib/taskInbox";
import { quotationListLinkTo } from "../../lib/quotationAccess";
import { useDashboardWorkList } from "./dashboardData";
import { InfiniteListFooter } from "./InfiniteListFooter";

/** undefined: đang tải; null: tải lỗi. */
export type TaskInboxCounts = {
  pending: number | null | undefined;
  warning: number | null | undefined;
  overdue: number | null | undefined;
};

export const DASHBOARD_DATA_LOAD_ERROR = "Không tải được dữ liệu. Vui lòng thử lại sau.";

export function DashboardSectionError({ message = DASHBOARD_DATA_LOAD_ERROR }: { message?: string }) {
  return (
    <p className="mb-4 rounded-[var(--radius-sm)] bg-[#fef2f2] p-3 text-sm text-[#b91c1c]" role="alert">
      {message}
    </p>
  );
}

export function DashboardLayout({
  title,
  kicker,
  aside,
  loading,
  progressive,
  error,
  children,
}: {
  title: string;
  kicker?: string;
  aside?: ReactNode;
  /** @deprecated Dùng chỉ khi vẫn chặn children bằng shell; Sales dashboard đặt `progressive`. */
  loading?: boolean;
  /** Luôn render children; shimmer do từng subsection tự xử lý. */
  progressive?: boolean;
  error?: string | null;
  children: ReactNode;
}) {
  return (
    <>
      <PageTitle kicker={kicker} title={title} aside={aside} />
      {error ? (
        <p className="mb-4 rounded-[var(--radius-sm)] bg-[#fef2f2] p-3 text-sm text-[#b91c1c]">{error}</p>
      ) : null}
      {loading && !progressive ? <DashboardLoadingShell /> : children}
    </>
  );
}

function DashboardLoadingShell() {
  return (
    <div className="space-y-8" aria-busy="true">
      <div className="grid gap-4 md:grid-cols-3">
        {[0, 1, 2].map((key) => (
          <div key={key} className="h-[108px] animate-pulse rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[#f9fafb]" />
        ))}
      </div>
      <div className="h-64 animate-pulse rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[#f9fafb]" />
    </div>
  );
}

export function TaskStatsRow({
  counts,
  labels,
  kpiBadges,
}: {
  counts: TaskInboxCounts;
  labels?: { pending?: string; warning?: string; overdue?: string };
  /** KPI ô màu giống Tổng quan Sales (`SalesKpiRow`). */
  kpiBadges?: boolean;
}) {
  // Nhãn ô hiện ngay; chỉ shimmer số đang chờ API (giống Tổng quan Sales).
  if (kpiBadges) {
    return (
      <div className="mb-8 grid gap-4 grid-cols-[repeat(auto-fit,minmax(10rem,1fr))]">
        <DashboardKpiTile
          label={labels?.pending ?? "Việc chờ xử lý"}
          value={String(counts.pending ?? "—")}
          badgeTone="info"
          loading={counts.pending === undefined}
        />
        <DashboardKpiTile
          label={labels?.warning ?? "Gần đến hạn (WARNING)"}
          value={String(counts.warning ?? "—")}
          badgeTone="warning"
          loading={counts.warning === undefined}
        />
        <DashboardKpiTile
          label={labels?.overdue ?? "Quá hạn (OVERDUE)"}
          value={String(counts.overdue ?? "—")}
          badgeTone="danger"
          loading={counts.overdue === undefined}
        />
      </div>
    );
  }
  return (
    <div className="mb-8 grid gap-4 md:grid-cols-3">
      <Stat label={labels?.pending ?? "Việc chờ xử lý"} value={String(counts.pending ?? "—")} loading={counts.pending === undefined} />
      <Stat label={labels?.warning ?? "Gần đến hạn (WARNING)"} value={String(counts.warning ?? "—")} loading={counts.warning === undefined} />
      <Stat label={labels?.overdue ?? "Quá hạn (OVERDUE)"} value={String(counts.overdue ?? "—")} loading={counts.overdue === undefined} />
    </div>
  );
}

function taskRowStepCell(row: TaskInboxRow, salesTaskSteps: boolean) {
  if (salesTaskSteps || !row.workflowStatus) {
    return row.stepLabel;
  }
  return <WorkflowStatusBadge key={`${row.quotationCode}-wf`} status={row.workflowStatus} />;
}

export function TaskPriorityTable({
  rows,
  loading,
  limit,
  emptyHint = "Không có công việc phù hợp.",
  errorMessage,
  salesTaskSteps = false,
}: {
  rows: TaskInboxRow[];
  loading?: boolean;
  limit?: number;
  emptyHint?: string;
  errorMessage?: string | null;
  /** Task inbox (Sales / fallback): cột công đoạn là tên task; operational: badge trạng thái workflow. */
  salesTaskSteps?: boolean;
}) {
  const visible = limit != null ? rows.slice(0, limit) : rows;
  return (
    <DataTable
      loading={loading}
      errorMessage={errorMessage}
      emptyHint={emptyHint}
      skeletonCells={["link", "barWide", "pill", "barNarrow", "pill"]}
      columns={["Mã BG", "Khách hàng", "Công đoạn xử lý", "Hạn xử lý", "Cảnh báo SLA"]}
      rows={visible.map((row) => [
        <Link key={row.quotationCode} to={row.actionHref} className="font-semibold text-[var(--color-action-primary)]">
          {row.quotationCode}
        </Link>,
        row.customerName,
        taskRowStepCell(row, salesTaskSteps),
        row.deadlineLabel,
        row.hasSla === false ? "—" : <SlaIndicatorBadge key={`${row.quotationCode}-sla`} state={row.slaState} />,
      ])}
    />
  );
}

export function TaskInboxSection({
  sectionTitle,
}: {
  sectionTitle?: string;
}) {
  const { user } = useAuth();
  const salesOnly = viewerIsSales(user);
  const list = useDashboardWorkList();
  const defaultTitle = salesOnly ? "Danh sách ưu tiên SLA" : "Danh sách báo giá";
  return (
    <>
      <h2 className="mb-3 text-base leading-6 font-semibold text-[var(--color-text-strong)]">
        {sectionTitle ?? defaultTitle}
      </h2>
      {list.notice ? (
        <p className="mb-4 rounded-[var(--radius-sm)] bg-[#fef2f2] p-3 text-sm text-[#b91c1c]">{list.notice}</p>
      ) : null}
      <TaskStatsRow
        counts={list.counts}
        kpiBadges={!salesOnly}
        labels={
          salesOnly
            ? undefined
            : {
                pending: "Báo giá (trừ nháp)",
                warning: "Gần đến hạn (task)",
                overdue: "Quá hạn (task)",
              }
        }
      />
      <TaskPriorityTable
        rows={list.rows}
        loading={list.initialLoading}
        errorMessage={list.error}
        salesTaskSteps={salesOnly}
      />
      <InfiniteListFooter
        sentinelRef={list.sentinelRef}
        hasMore={list.hasMore}
        loadingMore={list.loadingMore}
        moreError={list.moreError}
        onRetry={list.loadNext}
        testId="dashboard-work-list-more"
      />
    </>
  );
}

export function SalesQuotationLink({
  quotation,
}: {
  quotation: { code: string; workflowStatus: WorkflowStatus; salesOwnerUsername: string };
}) {
  const { user } = useAuth();
  const to = quotationListLinkTo(quotation.code, quotation, user);
  return (
    <Link to={to} className="font-semibold text-[var(--color-action-primary)]">
      {quotation.code}
    </Link>
  );
}

export type SalesOverviewScope = "organization" | "self";

const WORKFLOW_STATUS_ORDER: WorkflowStatus[] = [
  "draft",
  "qa_rnd_review",
  "executor_consolidation",
  "approved",
  "rejected",
  "closed",
  "cancelled",
];

function DashboardKpiTile({
  label,
  value,
  hint,
  workflowStatus,
  badgeTone,
  loading,
}: {
  label: string;
  value: string;
  hint?: string;
  workflowStatus?: WorkflowStatus;
  badgeTone?: BadgeToneKey;
  loading?: boolean;
}) {
  const colored = Boolean(workflowStatus || badgeTone);
  const toneClass = workflowStatus
    ? workflowStatusVariantClass(workflowStatus)
    : badgeTone
      ? badgeToneClass(badgeTone)
      : "border border-[var(--color-border)] bg-white text-[var(--color-text-strong)]";

  return (
    <article
      className={`flex h-full min-h-[7.75rem] flex-col rounded-[var(--radius-md)] p-5 shadow-[var(--shadow-card)] ${toneClass}`}
      aria-busy={loading || undefined}
    >
      <p
        className={`text-sm leading-5 whitespace-normal break-words ${colored ? "font-semibold" : "text-[var(--color-text-muted)]"}`}
      >
        {label}
      </p>
      {loading ? (
        <SkeletonBar preset="barWide" className="mt-2 h-8 w-14 max-w-[4rem]" />
      ) : (
        <p
          className={`mt-2 font-[family-name:var(--font-serif)] text-[32px] leading-none font-bold ${
            colored ? "" : "text-[var(--color-text-strong)]"
          }`}
        >
          {value}
        </p>
      )}
      <p className={`mt-auto pt-2 text-sm leading-5 ${colored ? "opacity-90" : "text-[var(--color-text-body)]"}`}>
        {hint ?? "\u00a0"}
      </p>
    </article>
  );
}

const PIPELINE_WORKFLOW_STATUSES: WorkflowStatus[] = ["qa_rnd_review", "executor_consolidation"];

const PIPELINE_TILE_LABEL = "Đang xử lý";

const KPI_TILE_GRID = "mb-6 grid gap-4 grid-cols-[repeat(auto-fit,minmax(10rem,1fr))]";

function pipelineWorkflowTotal(byWorkflowStatus: { workflowStatus: WorkflowStatus; count: number }[]): number {
  const countByStatus = new Map(byWorkflowStatus.map((row) => [row.workflowStatus, row.count]));
  return PIPELINE_WORKFLOW_STATUSES.reduce((sum, status) => sum + (countByStatus.get(status) ?? 0), 0);
}

export function OperationsWorkflowKpiRow({
  total,
  byWorkflowStatus,
  loading,
  error,
}: {
  total: number;
  byWorkflowStatus: { workflowStatus: WorkflowStatus; count: number }[];
  loading?: boolean;
  error?: string | null;
}) {
  if (error) {
    return <DashboardSectionError message={error} />;
  }

  const countByStatus = new Map(byWorkflowStatus.map((row) => [row.workflowStatus, row.count]));
  const pipelineTotal = pipelineWorkflowTotal(byWorkflowStatus);
  const pipelineSet = new Set<WorkflowStatus>(PIPELINE_WORKFLOW_STATUSES);
  const tiles = WORKFLOW_STATUS_ORDER.filter(
    (status) => !pipelineSet.has(status) && (countByStatus.get(status) ?? 0) > 0,
  ).map((status) => ({
    status,
    label: workflowStatusLabel(status),
    value: countByStatus.get(status) ?? 0,
  }));

  const showPipelineTile = loading || total > 0;

  if (!loading && total === 0) {
    return (
      <div className={KPI_TILE_GRID}>
        <DashboardKpiTile label="Tổng báo giá" value="0" hint="Trong kỳ 30 ngày" />
      </div>
    );
  }

  return (
    <div className={KPI_TILE_GRID}>
      <DashboardKpiTile label="Tổng báo giá" value={String(total)} hint="Trong kỳ 30 ngày" loading={loading} />
      {showPipelineTile ? (
        <DashboardKpiTile
          label={PIPELINE_TILE_LABEL}
          value={String(pipelineTotal)}
          workflowStatus="qa_rnd_review"
          loading={loading}
        />
      ) : null}
      {!loading
        ? tiles.map((tile) => (
            <DashboardKpiTile key={tile.status} label={tile.label} value={String(tile.value)} workflowStatus={tile.status} />
          ))
        : null}
    </div>
  );
}

export function SalesKpiRow({
  inProgress,
  sent,
  won,
  lost,
  winRate,
  loading,
  error,
  inProgressLoading,
}: {
  /** null: báo cáo vận hành lỗi. */
  inProgress: number | null;
  inProgressLoading?: boolean;
  sent: number;
  won: number;
  lost: number;
  winRate: number | null;
  loading?: boolean;
  /** Lỗi báo cáo kinh doanh: ba ô của báo cáo này hiện «—». */
  error?: string | null;
}) {
  const unavailable = loading || Boolean(error);
  const businessValue = (value: number) => (error ? "—" : String(value));

  const wonHint = unavailable
    ? "Tỷ lệ Won: —"
    : sent > 0
      ? `Tỷ lệ Won: ${((winRate ?? won / sent) * 100).toFixed(0).replace(".", ",")}%`
      : "Tỷ lệ Won: —";
  const lostHint = unavailable
    ? "Tỷ lệ Lost: —"
    : sent > 0
      ? `Tỷ lệ Lost: ${((lost / sent) * 100).toFixed(0).replace(".", ",")}%`
      : "Tỷ lệ Lost: —";

  return (
    <>
      {error ? <DashboardSectionError message={error} /> : null}
      <div className="mb-2 grid gap-4 grid-cols-[repeat(auto-fit,minmax(10rem,1fr))]">
        <DashboardKpiTile label="Báo giá đang xử lý" value={String(inProgress ?? "—")} badgeTone="warning" loading={inProgressLoading} />
        <DashboardKpiTile label="Đã gửi khách hàng" value={businessValue(sent)} badgeTone="info" loading={loading} />
        <DashboardKpiTile label="Thành công (Won)" value={businessValue(won)} hint={wonHint} badgeTone="ok" loading={loading} />
        <DashboardKpiTile label="Thất bại (Lost)" value={businessValue(lost)} hint={lostHint} badgeTone="danger" loading={loading} />
      </div>
    </>
  );
}
