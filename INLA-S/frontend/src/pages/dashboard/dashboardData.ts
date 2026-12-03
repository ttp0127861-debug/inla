import { useEffect, useEffectEvent, useState } from "react";
import { useAuth } from "../../auth/AuthContext";
import { listTaskInbox, quotationsErrorMessage } from "../../api/quotations";
import { viewerIsSales } from "../../lib/quotationAccess";
import { fetchAllQuotationsExcludingDraft, isQuotationListForbidden, mapQuotationTableRowToWorkRow } from "../../lib/operationalQuotationList";
import { QUOTATION_LIST_FORBIDDEN_HINT } from "../../lib/taskInbox";
import { mapTaskInboxItem, type TaskInboxRow } from "../../lib/taskInbox";
import type { TaskInboxCounts } from "./dashboardShared";

/** Preview rows (page 1) plus SLA breakdown totals from lightweight count queries. */
export function useTaskInboxPreview(previewSize = 10): {
  rows: TaskInboxRow[];
  counts: TaskInboxCounts;
  loading: boolean;
  error: string | null;
} {
  const { user } = useAuth();
  const salesOnly = viewerIsSales(user);
  const [rows, setRows] = useState<TaskInboxRow[]>([]);
  const [counts, setCounts] = useState<TaskInboxCounts>({ pending: 0, warning: 0, overdue: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // Tham số tải đổi → bật lại loading ngay trong render, không set trong effect.
  const loadKey = `${previewSize}|${salesOnly}`;
  const [loadingFor, setLoadingFor] = useState(loadKey);
  if (loadingFor !== loadKey) {
    setLoadingFor(loadKey);
    setLoading(true);
    setError(null);
  }
  // Đọc user mới nhất khi map dòng, không tải lại khi user đổi (giữ deps cũ).
  const mapQuotationRow = useEffectEvent((q: Parameters<typeof mapQuotationTableRowToWorkRow>[0]) =>
    mapQuotationTableRowToWorkRow(q, user),
  );

  useEffect(() => {
    let active = true;

    if (salesOnly) {
      Promise.all([
        listTaskInbox({ page: 1, pageSize: previewSize }),
        listTaskInbox({ page: 1, pageSize: 1 }),
        listTaskInbox({ slaAlertState: "warning", page: 1, pageSize: 1 }),
        listTaskInbox({ slaAlertState: "overdue", page: 1, pageSize: 1 }),
      ])
        .then(([preview, allCount, warningCount, overdueCount]) => {
          if (!active) return;
          setRows(preview.tasks.map(mapTaskInboxItem));
          setCounts({
            pending: allCount.total,
            warning: warningCount.total,
            overdue: overdueCount.total,
          });
          setLoading(false);
        })
        .catch((loadError: unknown) => {
          if (!active) return;
          setError(quotationsErrorMessage(loadError));
          setLoading(false);
        });
    } else {
      const loadNonSales = async (): Promise<void> => {
        const [warningCount, overdueCount] = await Promise.all([
          listTaskInbox({ slaAlertState: "warning", page: 1, pageSize: 1 }),
          listTaskInbox({ slaAlertState: "overdue", page: 1, pageSize: 1 }),
        ]);
        try {
          const quotations = await fetchAllQuotationsExcludingDraft();
          if (!active) return;
          const mapped = quotations.map((q) => mapQuotationRow(q));
          setRows(mapped.slice(0, previewSize));
          setCounts({
            pending: quotations.length,
            warning: warningCount.total,
            overdue: overdueCount.total,
          });
          setError(null);
          setLoading(false);
        } catch (loadError: unknown) {
          if (!active) return;
          if (!isQuotationListForbidden(loadError)) {
            setError(quotationsErrorMessage(loadError));
            setLoading(false);
            return;
          }
          const [preview, allCount] = await Promise.all([
            listTaskInbox({ page: 1, pageSize: previewSize }),
            listTaskInbox({ page: 1, pageSize: 1 }),
          ]);
          if (!active) return;
          setRows(preview.tasks.map(mapTaskInboxItem));
          setCounts({
            pending: allCount.total,
            warning: warningCount.total,
            overdue: overdueCount.total,
          });
          setError(QUOTATION_LIST_FORBIDDEN_HINT);
          setLoading(false);
        }
      };
      void loadNonSales().catch((loadError: unknown) => {
        if (!active) return;
        setError(quotationsErrorMessage(loadError));
        setLoading(false);
      });
    }

    return () => {
      active = false;
    };
  }, [previewSize, salesOnly]);

  return { rows, counts, loading, error };
}

export function formatListQuotationValue(finalQuotationValue: number | null | undefined): string {
  if (finalQuotationValue == null) return "—";
  return `${finalQuotationValue.toLocaleString("vi-VN")} VNĐ`;
}
