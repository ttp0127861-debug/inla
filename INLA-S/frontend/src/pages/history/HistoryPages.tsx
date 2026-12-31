import { useState } from "react";
import { useAuth } from "../../auth/AuthContext";
import { DataTable, PageTitle } from "../../components/ui/DataTable";
import { TaskPriorityTable } from "../dashboard/dashboardShared";
import { viewerIsSales } from "../../lib/quotationAccess";
import { type SlaFilter } from "../../lib/taskInbox";
import { SlaIndicatorBadge } from "../../components/ui/SlaIndicatorBadge";
import { formatDeadline } from "../../lib/taskInbox";
import { taskTypeLabel } from "../../lib/quotationLabels";
import { useQuotationDetailWhenReady } from "../quotation/quotationContext";
import { useWorkListPages } from "../dashboard/dashboardData";
import { InfiniteListFooter } from "../dashboard/InfiniteListFooter";

const SLA_FILTERS: { id: SlaFilter; label: string }[] = [
  { id: "all", label: "Tất cả" },
  { id: "overdue", label: "Quá hạn" },
  { id: "warning", label: "Gần đến hạn" },
  { id: "normal", label: "Trong hạn" },
];

export function TaskListPage() {
  const { user } = useAuth();
  const salesOnly = viewerIsSales(user);
  const [filter, setFilter] = useState<SlaFilter>("all");
  // SALES, QA, R&D, EXECUTOR: GET `/tasks`, mỗi lần một trang 20 dòng, giữ nguyên thứ tự API; cuộn tới đáy mới gọi trang kế.
  // ADMIN, ACCOUNTING, DIRECTOR không có menu/route này (`sectionsFor`, `routeAccess`).
  const list = useWorkListPages({ slaFilter: salesOnly ? filter : "all", resetOnReload: true, source: "tasks" });

  return (
    <>
      <PageTitle
        title={salesOnly ? "Danh sách ưu tiên SLA" : "Công việc"}
        aside={
          salesOnly ? (
            <div className="flex flex-wrap gap-2 text-sm">
              {SLA_FILTERS.map(({ id, label }) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={filter === id}
                  onClick={() => setFilter(id)}
                  className={`rounded-[var(--radius-md)] border px-3 py-2 transition-colors ${
                    filter === id
                      ? "border-[var(--color-action-primary)] bg-[var(--color-action-soft)] font-semibold text-[var(--color-action-primary)]"
                      : "border-[var(--color-border)] bg-white hover:bg-[#f9fafb]"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          ) : undefined
        }
      />
      <TaskPriorityTable
        rows={list.rows}
        loading={list.initialLoading}
        errorMessage={list.error}
        salesTaskSteps={salesOnly}
        emptyHint="Không có công việc đang mở phù hợp vai trò của bạn."
      />
      <InfiniteListFooter
        sentinelRef={list.sentinelRef}
        hasMore={list.hasMore}
        loadingMore={list.loadingMore}
        moreError={list.moreError}
        onRetry={list.loadNext}
        testId="task-list-more"
      />
    </>
  );
}

function formatSlaHours(hours: number | null | undefined): string {
  if (hours == null || Number.isNaN(hours)) return "—";
  return `${hours.toLocaleString("vi-VN", { maximumFractionDigits: 1 })} giờ`;
}

/** Route `/quotations/:code/sla` đã bọc `QuotationDetailRoute` (đầu trang + tab): trang này không bọc thêm. */
export function SlaHistoryPage() {
  const detail = useQuotationDetailWhenReady();
  const loading = detail == null;
  const cycle = detail?.currentCycle ?? null;
  // Response không có `taskHistory` (backend bản cũ) → chỉ có task vòng hiện tại.
  const tasks =
    detail?.taskHistory ??
    (detail?.tasks ?? []).map((task) => ({
      ...task,
      cycleNumber: cycle && task.cycleId === cycle.id ? cycle.cycleNumber : null,
    }));
  const rows = tasks.map((task) => [
    task.cycleNumber != null ? `Vòng ${task.cycleNumber}` : "—",
    taskTypeLabel(task.taskType),
    formatDeadline(task.slaStartedAt ?? task.startedAt),
    formatDeadline(task.slaDeadlineAt),
    formatDeadline(task.slaCompletedAt ?? task.completedAt),
    formatSlaHours(task.slaDurationHours),
    <SlaIndicatorBadge key={task.id} state={task.slaAlertState} />,
  ]);

  return (
    <>
      <PageTitle title="Lịch sử SLA theo Task" />
      <p className="mb-4 text-sm text-[var(--color-text-muted)]">
        Thời gian xử lý thực tế và hạn SLA của từng task trong báo giá này.
      </p>
      <DataTable
        columns={["Vòng", "Tên Task / Công đoạn", "Bắt đầu", "Deadline", "Hoàn thành thực tế", "Thời lượng thực tế", "Trạng thái SLA"]}
        rows={rows}
        loading={loading}
        emptyMessage="Chưa có task"
      />
    </>
  );
}
