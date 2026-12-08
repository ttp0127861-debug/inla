import { useEffect, useRef, useState } from "react";
import { useAuth } from "../../auth/AuthContext";
import { listQuotations, listTaskInbox, quotationsErrorMessage } from "../../api/quotations";
import { viewerIsSales } from "../../lib/quotationAccess";
import { isQuotationListForbidden, mapQuotationTableRowToWorkRow } from "../../lib/operationalQuotationList";
import { QUOTATION_LIST_FORBIDDEN_HINT } from "../../lib/taskInbox";
import { mapTaskInboxItem, type SlaFilter, type TaskInboxRow } from "../../lib/taskInbox";
import type { TaskInboxCounts } from "./dashboardShared";
import { useInfinitePages, type FetchedPage, type InfinitePages } from "./useInfinitePages";

type WorkListSource = "quotations" | "tasks";

export type DashboardWorkList = InfinitePages<TaskInboxRow> & {
  counts: TaskInboxCounts;
  countsLoading: boolean;
  /** Lỗi đếm SLA, hoặc gợi ý khi GET `/quotations` bị chặn và đã chuyển sang `/tasks`. */
  notice: string | null;
};

function taskRowKey(row: TaskInboxRow): string {
  return `${row.quotationCode}|${row.stepLabel}`;
}

export type WorkListPages = InfinitePages<TaskInboxRow> & {
  /** GET `/quotations` trả 403 ở trang 1 → đang phân trang `/tasks` thay thế. */
  quotationListForbidden: boolean;
};

/**
 * Danh sách công việc phân trang (Tổng quan và màn Công việc), giữ nguyên thứ tự API trả về.
 * - SALES: GET `/tasks` (lọc SLA nếu có).
 * - Role khác: GET `/quotations` (backend đã bỏ nháp); 403 ở trang 1 → chuyển hẳn sang `/tasks`.
 * - Mở màn chỉ gọi trang 1 (`pageSize=20`); cuộn tới đáy mới gọi trang kế.
 */
export function useWorkListPages({
  slaFilter = "all",
  resetOnReload = false,
}: { slaFilter?: SlaFilter; resetOnReload?: boolean } = {}): WorkListPages {
  const { user } = useAuth();
  const salesOnly = viewerIsSales(user);
  const sourceRef = useRef<WorkListSource>(salesOnly ? "tasks" : "quotations");
  const [forbidden, setForbidden] = useState(false);
  const slaAlertState = slaFilter === "all" ? undefined : slaFilter;

  const fetchTasks = (page: number, pageSize: number): Promise<FetchedPage<TaskInboxRow>> =>
    listTaskInbox({ page, pageSize, slaAlertState }).then((inbox) => ({
      items: inbox.tasks.map(mapTaskInboxItem),
      page: inbox.page,
      pageSize: inbox.pageSize,
      total: inbox.total,
    }));

  const fetchPage = async (page: number, pageSize: number): Promise<FetchedPage<TaskInboxRow>> => {
    if (page === 1) sourceRef.current = salesOnly ? "tasks" : "quotations";
    if (sourceRef.current === "tasks") return fetchTasks(page, pageSize);
    try {
      const listed = await listQuotations({ page, pageSize }, { redirectOnForbidden: false });
      if (page === 1) setForbidden(false);
      return {
        items: listed.quotations.map((q) => mapQuotationTableRowToWorkRow(q, user)),
        page: listed.page,
        pageSize: listed.pageSize,
        total: listed.total,
      };
    } catch (loadError) {
      if (page !== 1 || !isQuotationListForbidden(loadError)) throw loadError;
      sourceRef.current = "tasks";
      setForbidden(true);
      return fetchTasks(page, pageSize);
    }
  };

  const list = useInfinitePages<TaskInboxRow>({
    fetchPage,
    getKey: taskRowKey,
    toErrorMessage: quotationsErrorMessage,
    reloadKey: `${salesOnly}|${slaAlertState ?? "all"}`,
    resetOnReload,
  });

  return { ...list, quotationListForbidden: forbidden };
}

/**
 * Tổng quan (EXECUTOR, QA, R&D, DIRECTOR, ACCOUNTING; Sales dùng task inbox).
 * - Mở màn: một trang 20 dòng + hai lệnh đếm SLA (`pageSize=1`). Không tải toàn bộ báo giá.
 * - Ô «Báo giá (trừ nháp)» lấy `total` của trang 1.
 */
export function useDashboardWorkList(): DashboardWorkList {
  const { user } = useAuth();
  const salesOnly = viewerIsSales(user);
  const { quotationListForbidden, ...list } = useWorkListPages();

  const [slaCounts, setSlaCounts] = useState({ warning: 0, overdue: 0 });
  const [countsError, setCountsError] = useState<string | null>(null);
  const [countsLoadedFor, setCountsLoadedFor] = useState<boolean | null>(null);

  useEffect(() => {
    let active = true;
    Promise.all([
      listTaskInbox({ slaAlertState: "warning", page: 1, pageSize: 1 }),
      listTaskInbox({ slaAlertState: "overdue", page: 1, pageSize: 1 }),
    ])
      .then(([warning, overdue]) => {
        if (!active) return;
        setSlaCounts({ warning: warning.total, overdue: overdue.total });
        setCountsError(null);
      })
      .catch((loadError: unknown) => {
        if (!active) return;
        setCountsError(quotationsErrorMessage(loadError));
      })
      .finally(() => {
        if (active) setCountsLoadedFor(salesOnly);
      });
    return () => {
      active = false;
    };
  }, [salesOnly]);

  const countsLoading = countsLoadedFor !== salesOnly || list.initialLoading;

  return {
    ...list,
    counts: { pending: list.total, warning: slaCounts.warning, overdue: slaCounts.overdue },
    countsLoading,
    notice: countsError ?? (quotationListForbidden ? QUOTATION_LIST_FORBIDDEN_HINT : null),
  };
}
