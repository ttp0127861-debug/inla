import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useDraftSavedListener } from "../../lib/draftSaveQueue";
import { useAuth, useSignOutAction } from "../../auth/AuthContext";
import { homeFor } from "../../auth/cognito";
import {
  listQuotations,
  quotationsErrorMessage,
  type QuotationTableListResponse,
  type QuotationTableRow,
} from "../../api/quotations";
import { quotationDisplayCustomerName } from "../../lib/quotationMappers";
import { listCustomers, customersErrorMessage } from "../../api/customers";
import { listUsers, usersErrorMessage } from "../../api/users";
import { fetchBusinessReport, fetchOperationsReport } from "../../api/reports";
import { Button } from "../../components/ui/Button";
import { DataTable, Stat } from "../../components/ui/DataTable";
import { Drawer } from "../../components/ui/Modal";
import { ViewOnlyField } from "../../components/ui/ViewOnlyField";
import { WorkflowStatusBadge } from "../../components/ui/WorkflowStatusBadge";
import { roleDisplayLabel } from "../../lib/roleLabels";
import { defaultReportDateRange } from "../reports/reportConstants";
import type { WorkflowStatus } from "../../api/quotations";
import { QuotationCodeLink, QuotationDeleteDraftDialog, QuotationDraftDeleteCell } from "../quotation/quotationListUi";
import { businessOutcomeListCell } from "../quotation/quotationListHelpers";
import { levelLabel } from "../admin/levelLabel";
import {
  DASHBOARD_DATA_LOAD_ERROR,
  DashboardLayout,
  TaskInboxSection,
  OperationsWorkflowKpiRow,
  SalesKpiRow,
} from "./dashboardShared";

const ACTIVE_WORKFLOW: WorkflowStatus[] = [
  "qa_rnd_review",
  "executor_consolidation",
  "director_review",
];

/** OpenAPI `PageSize` default. Sales dashboard list sends this on every page. */
const SALES_QUOTE_PAGE_SIZE = 20;

function appendQuotationRows(prev: QuotationTableRow[], next: QuotationTableRow[]): QuotationTableRow[] {
  if (next.length === 0) return prev;
  const seen = new Set(prev.map((row) => row.code));
  const extra = next.filter((row) => !seen.has(row.code));
  return extra.length === 0 ? prev : [...prev, ...extra];
}

function pageHasMore(listed: QuotationTableListResponse): boolean {
  return listed.page * listed.pageSize < listed.total;
}

function countInProgress(byWorkflowStatus: { workflowStatus: WorkflowStatus; count: number }[]): number {
  return byWorkflowStatus
    .filter((row) => ACTIVE_WORKFLOW.includes(row.workflowStatus))
    .reduce((sum, row) => sum + row.count, 0);
}

export function DashSalesPage() {
  const [operationsLoading, setOperationsLoading] = useState(true);
  const [operationsError, setOperationsError] = useState<string | null>(null);
  const [operationsTotal, setOperationsTotal] = useState(0);
  const [byWorkflowStatus, setByWorkflowStatus] = useState<{ workflowStatus: WorkflowStatus; count: number }[]>([]);
  const [businessLoading, setBusinessLoading] = useState(true);
  const [businessError, setBusinessError] = useState<string | null>(null);
  const [inProgress, setInProgress] = useState(0);
  const [sent, setSent] = useState(0);
  const [won, setWon] = useState(0);
  const [lost, setLost] = useState(0);
  const [winRate, setWinRate] = useState<number | null>(null);

  const [reloadTick, setReloadTick] = useState(0);
  useDraftSavedListener(() => setReloadTick((n) => n + 1));

  useEffect(() => {
    let active = true;
    const range = defaultReportDateRange();

    fetchOperationsReport({ ...range, department: "all" })
      .then((operations) => {
        if (!active) return;
        setOperationsTotal(operations.total);
        setByWorkflowStatus(operations.byWorkflowStatus);
        setInProgress(countInProgress(operations.byWorkflowStatus));
        setOperationsError(null);
      })
      .catch(() => {
        if (!active) return;
        setOperationsError(DASHBOARD_DATA_LOAD_ERROR);
      })
      .finally(() => {
        if (active) setOperationsLoading(false);
      });

    fetchBusinessReport(range)
      .then((business) => {
        if (!active) return;
        setSent(business.sent);
        setWon(business.won);
        setLost(business.lost);
        setWinRate(business.winRate);
        setBusinessError(null);
      })
      .catch(() => {
        if (!active) return;
        setBusinessError(DASHBOARD_DATA_LOAD_ERROR);
      })
      .finally(() => {
        if (active) setBusinessLoading(false);
      });

    return () => {
      active = false;
    };
  }, [reloadTick]);

  return (
    <DashboardLayout
      title=""
      progressive
      aside={
        <div className="flex gap-2">
          <Button to="/quotations/new">Tạo báo giá</Button>
          <Button to="/customers/new" variant="secondary">
            Tạo khách hàng
          </Button>
        </div>
      }
    >
      <section className="mb-10">
        <h2 className="mb-1 text-base font-semibold text-[var(--color-text-strong)]">Tổng quan báo giá</h2>
        <p className="mb-3 text-sm text-[var(--color-text-muted)]">Thống kê toàn bộ công ty (báo cáo 30 ngày)</p>
        <OperationsWorkflowKpiRow
          loading={operationsLoading}
          error={operationsError}
          total={operationsTotal}
          byWorkflowStatus={byWorkflowStatus}
        />
      </section>

      <section>
        <h2 className="mb-1 text-base font-semibold text-[var(--color-text-strong)]">Thống kê của bạn</h2>
        <p className="mb-3 text-sm text-[var(--color-text-muted)]">Dữ liệu cá nhân · lọc theo Sales phụ trách trên trang danh sách</p>
        <SalesKpiRow
          loading={businessLoading}
          error={businessError}
          inProgress={inProgress}
          sent={sent}
          won={won}
          lost={lost}
          winRate={winRate}
        />
        <SalesQuotationTable />
      </section>
    </DashboardLayout>
  );
}

function SalesQuotationTable() {
  const { user } = useAuth();
  const [rows, setRows] = useState<QuotationTableRow[]>([]);
  const [initialLoading, setInitialLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [moreError, setMoreError] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<{ code: string } | null>(null);
  const sentinelRef = useRef<HTMLDivElement>(null);
  const pageRef = useRef(0);
  const hasMoreRef = useRef(false);
  const inFlightRef = useRef(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const [reloadTick, setReloadTick] = useState(0);
  useDraftSavedListener(() => setReloadTick((n) => n + 1));

  useEffect(() => {
    let active = true;
    listQuotations({ page: 1, pageSize: SALES_QUOTE_PAGE_SIZE })
      .then((listed) => {
        if (!active) return;
        setRows(listed.quotations);
        pageRef.current = listed.page;
        const more = pageHasMore(listed);
        hasMoreRef.current = more;
        setHasMore(more);
        setError(null);
      })
      .catch(() => {
        if (!active) return;
        setError(DASHBOARD_DATA_LOAD_ERROR);
      })
      .finally(() => {
        if (active) setInitialLoading(false);
      });
    return () => {
      active = false;
    };
  }, [reloadTick]);

  const loadNext = useCallback(() => {
    if (inFlightRef.current || !hasMoreRef.current) return;
    const nextPage = pageRef.current + 1;
    inFlightRef.current = true;
    setLoadingMore(true);
    listQuotations({ page: nextPage, pageSize: SALES_QUOTE_PAGE_SIZE })
      .then((listed) => {
        if (!mountedRef.current) return;
        setRows((prev) => appendQuotationRows(prev, listed.quotations));
        pageRef.current = listed.page;
        const more = pageHasMore(listed);
        hasMoreRef.current = more;
        setHasMore(more);
        setMoreError(null);
      })
      .catch(() => {
        if (!mountedRef.current) return;
        setMoreError(DASHBOARD_DATA_LOAD_ERROR);
      })
      .finally(() => {
        inFlightRef.current = false;
        if (mountedRef.current) setLoadingMore(false);
      });
  }, []);

  useEffect(() => {
    const node = sentinelRef.current;
    if (!node || !hasMore || initialLoading) return;
    const root = node.closest("main");
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        loadNext();
      },
      { root: root instanceof HTMLElement ? root : null },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [hasMore, initialLoading, loadNext]);

  return (
    <>
      <h3 className="mb-1 text-sm font-semibold text-[var(--color-text-strong)]">Danh sách báo giá</h3>
      <p className="mb-3 text-sm text-[var(--color-text-muted)]">Báo giá của bạn</p>
      <DataTable
        loading={initialLoading}
        errorMessage={error}
        skeletonCells={["link", "barWide", "pill", "barNarrow", "barNarrow"]}
        emptyHint="Không có báo giá."
        columns={["Mã BG", "Khách hàng", "Trạng thái", "Kết quả KD", ""]}
        rows={rows.map((row) => [
          <QuotationCodeLink key={`self-${row.code}`} quotation={row} user={user} />,
          quotationDisplayCustomerName(row),
          <WorkflowStatusBadge key={`${row.code}-wf-self`} status={row.workflowStatus} />,
          <span key={`${row.code}-bo-self`}>{businessOutcomeListCell(row)}</span>,
          <QuotationDraftDeleteCell
            key={`${row.code}-del-self`}
            quotation={row}
            user={user}
            onRequestDelete={(code) => setDeleteTarget({ code })}
          />,
        ])}
      />
      {hasMore || moreError ? (
        <div
          ref={sentinelRef}
          data-testid="sales-quote-list-more"
          className="flex min-h-8 items-center justify-center text-sm text-[var(--color-text-muted)] [overflow-anchor:none]"
        >
          {loadingMore ? (
            <span role="status">Đang tải thêm</span>
          ) : moreError ? (
            <span role="alert" className="inline-flex items-center gap-3 text-[#b91c1c]">
              {moreError}
              <button type="button" className="font-semibold text-[var(--color-action-primary)]" onClick={loadNext}>
                Thử lại
              </button>
            </span>
          ) : null}
        </div>
      ) : null}
      <QuotationDeleteDraftDialog
        target={deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onDeleted={(code) => setRows((prev) => prev.filter((row) => row.code !== code))}
      />
    </>
  );
}

export function DashExecutorPage() {
  return (
    <DashboardLayout title="Tổng quan công việc">
      <TaskInboxSection />
    </DashboardLayout>
  );
}

export function DashQaPage() {
  return (
    <DashboardLayout title="Tổng quan công việc">
      <TaskInboxSection />
    </DashboardLayout>
  );
}

export function DashRndPage() {
  return (
    <DashboardLayout title="Tổng quan công việc">
      <TaskInboxSection />
    </DashboardLayout>
  );
}

export function DashDirectorPage() {
  return (
    <DashboardLayout title="Tổng quan phê duyệt">
      <TaskInboxSection />
    </DashboardLayout>
  );
}

export function DashAdminPage() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [enabledUsers, setEnabledUsers] = useState(0);
  const [quotationTotal, setQuotationTotal] = useState(0);
  const [customerTotal, setCustomerTotal] = useState(0);

  useEffect(() => {
    let active = true;

    Promise.all([
      listUsers({ enabled: true, page: 1, pageSize: 1 }),
      listCustomers({ page: 1, pageSize: 1 }),
      listQuotations({ page: 1, pageSize: 1 }),
    ])
      .then(([usersRes, customersRes, quotationsRes]) => {
        if (!active) return;
        setEnabledUsers(usersRes.total);
        setCustomerTotal(customersRes.total);
        setQuotationTotal(quotationsRes.total);
        setLoading(false);
      })
      .catch((loadError: unknown) => {
        if (!active) return;
        setError(usersErrorMessage(loadError) || customersErrorMessage(loadError) || quotationsErrorMessage(loadError));
        setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  return (
    <DashboardLayout
      kicker="Chế độ xem toàn cục (Read-Only)"
      title="Tổng quan hệ thống"
      error={error}
    >
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <Link to="/admin">
          <Stat label="Tài khoản đang hoạt động" value={String(enabledUsers)} hint="người dùng" loading={loading} />
        </Link>
        <Stat label="Trạng thái hệ thống & SLA" value="Ổn định" hint="Đang vận hành ổn định" />
        <Link to="/quotations">
          <Stat label="Tổng số báo giá trên hệ thống" value={String(quotationTotal)} hint="báo giá" loading={loading} />
        </Link>
        <Link to="/customers">
          <Stat label="Tổng số khách hàng" value={String(customerTotal)} hint="khách hàng" loading={loading} />
        </Link>
      </div>
      <div className="mt-6 flex flex-wrap gap-3">
        <Button to="/admin">Quản lý người dùng</Button>
        <Button to="/admin/sla" variant="secondary">
          Mở cấu hình SLA
        </Button>
        <Button to="/quotations" variant="secondary">
          Danh sách báo giá
        </Button>
        <Button to="/customers" variant="secondary">
          Danh sách khách hàng
        </Button>
      </div>
    </DashboardLayout>
  );
}

export function ProfilePage() {
  const { user } = useAuth();
  const signOut = useSignOutAction();
  const home = homeFor(user?.groups ?? []);
  const role = [roleDisplayLabel(user?.role), user?.level ? levelLabel(user.level) : ""].filter(Boolean).join(" · ");
  const phone = user?.phoneNumber?.trim() ?? "";

  return (
    <>
      <DashboardBackground role={user?.role} />
      <Drawer title="Hồ sơ cá nhân" closeTo={home}>
        <div className="mb-6 grid place-items-center">
          <span className="grid h-[72px] w-[72px] place-items-center rounded-full bg-[var(--color-avatar)] text-lg font-bold text-[var(--color-brand-primary)]">
            {user?.initials}
          </span>
        </div>
        <div className="form-stack">
          <ViewOnlyField label="Họ và tên" iconKind="user" value={user?.name ?? ""} />
          <ViewOnlyField label="Email" iconKind="email" value={user?.email ?? ""} />
          <ViewOnlyField label="Số điện thoại" iconKind="phone" value={phone || "—"} />
          <ViewOnlyField label="Vai trò" iconKind="select" value={role} />
        </div>
        <div className="mt-8">
          <Button variant="error" block onClick={signOut}>
            Đăng xuất
          </Button>
        </div>
        <Link to="/session-expired" className="mt-4 block text-center text-sm text-[var(--color-text-muted)]">
          Xem phiên hết hạn
        </Link>
      </Drawer>
    </>
  );
}

/** Dashboard theo vai trò làm nền cho drawer hồ sơ; component khai báo tĩnh, không tạo trong render. */
function DashboardBackground({ role }: { role: string | undefined }) {
  if (role === "ADMIN") return <DashAdminPage />;
  if (role === "DIRECTOR") return <DashDirectorPage />;
  if (role === "EXECUTOR") return <DashExecutorPage />;
  if (role === "QA") return <DashQaPage />;
  if (role === "R&D") return <DashRndPage />;
  if (role === "ACCOUNTING") return <DashExecutorPage />;
  return <DashSalesPage />;
}
