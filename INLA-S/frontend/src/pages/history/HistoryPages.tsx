import { useState } from "react";
import { useAuth } from "../../auth/AuthContext";
import { DataTable, PageTitle } from "../../components/ui/DataTable";
import { TaskPriorityTable } from "../dashboard/dashboardShared";
import { viewerIsSales } from "../../lib/quotationAccess";
import { type SlaFilter } from "../../lib/taskInbox";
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
                      ? "border-[var(--color-action-primary)] bg-[#eff6ff] font-semibold text-[var(--color-action-primary)]"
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

/** Route `/quotations/:code/sla` đã bọc `QuotationDetailRoute` (đầu trang + tab): trang này không bọc thêm. */
export function SlaHistoryPage() {
  return (
    <>
      <PageTitle title="Lịch sử SLA theo Task" />
      <p className="mb-4 text-sm text-[var(--color-text-muted)]">
        So sánh thời gian xử lý thực tế giữa các vòng báo giá. Tab này vẫn dùng mock — dữ liệu task đầy đủ có trong{" "}
        <code className="text-xs">GET /quotations/{"{code}"}</code> (mảng <code className="text-xs">tasks</code>), chưa có API lịch sử SLA riêng.
      </p>
      <DataTable
        columns={["Vòng", "Tên Task / Công đoạn", "Người xử lý", "Bắt đầu", "Deadline", "Hoàn thành thực tế", "Thời lượng thực tế", "Trạng thái SLA"]}
        rows={[
          ["Vòng 2", "Tiếp nhận và phân loại yêu cầu", "Lê Hoàng Nam", "27/01/2026 · 09:10", "27/01/2026 · 11:10", "27/01/2026 · 10:40", "1,5 giờ", "Trong hạn"],
          ["Vòng 2", "Đánh giá chất lượng", "Trần Thị B", "27/01/2026 · 10:45", "27/01/2026 · 14:45", "28/01/2026 · 11:25", "3,6 giờ", "Trong hạn"],
          ["Vòng 1", "Tổng hợp báo giá", "Phạm Văn D", "20/01/2026 · 09:00", "20/01/2026 · 11:00", "20/01/2026 · 15:40", "6,6 giờ", "Quá hạn"],
        ]}
      />
    </>
  );
}
