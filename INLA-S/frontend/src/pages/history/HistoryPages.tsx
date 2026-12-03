import { useEffect, useState } from "react";
import { useAuth } from "../../auth/AuthContext";
import { DataTable, PageTitle } from "../../components/ui/DataTable";
import { TaskPriorityTable } from "../dashboard/dashboardShared";
import { quotationsErrorMessage } from "../../api/quotations";
import { viewerIsSales } from "../../lib/quotationAccess";
import { loadTaskInbox, type SlaFilter, type TaskInboxRow } from "../../lib/taskInbox";
import { QuoteChrome } from "../quotation/QuotePages";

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
  const [rows, setRows] = useState<TaskInboxRow[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Tham số tải đổi → bật lại loading ngay trong render, không set trong effect.
  const loadParams = { user, filter, salesOnly };
  const [loadingFor, setLoadingFor] = useState(loadParams);
  if (
    loadingFor.user !== user ||
    loadingFor.filter !== filter ||
    loadingFor.salesOnly !== salesOnly
  ) {
    setLoadingFor(loadParams);
    if (user) {
      setLoading(true);
      setError(null);
    }
  }

  useEffect(() => {
    if (!user) return;
    let active = true;
    loadTaskInbox(user, salesOnly ? filter : "all")
      .then((result) => {
        if (!active) return;
        setRows(result.rows);
        if (result.quotationListForbidden) {
          setError("API chưa cấp quyền liệt kê toàn bộ báo giá — đang hiển thị task inbox.");
        }
        setLoading(false);
      })
      .catch((loadError: unknown) => {
        if (!active) return;
        setError(quotationsErrorMessage(loadError));
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [user, filter, salesOnly]);

  return (
    <>
      <PageTitle
        title={salesOnly ? "Danh sách ưu tiên SLA" : "Danh sách báo giá"}
        aside={
          salesOnly ? (
            <div className="flex flex-wrap gap-2 text-sm">
              {SLA_FILTERS.map(({ id, label }) => (
                <button
                  key={id}
                  type="button"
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
      {error ? <p className="mb-4 rounded-[var(--radius-sm)] bg-[#fef2f2] p-3 text-sm text-[#b91c1c]">{error}</p> : null}
      <TaskPriorityTable
        rows={rows ?? []}
        loading={loading}
        salesTaskSteps={salesOnly}
        emptyHint={salesOnly ? "Không có task đang mở phù hợp vai trò của bạn." : "Không có báo giá (trừ nháp)."}
      />
    </>
  );
}

export function SlaHistoryPage() {
  return (
    <QuoteChrome>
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
          ["Vòng 1", "Phê duyệt báo giá", "Phạm Văn D", "20/01/2026 · 09:00", "20/01/2026 · 11:00", "20/01/2026 · 15:40", "6,6 giờ", "Quá hạn"],
        ]}
      />
    </QuoteChrome>
  );
}
