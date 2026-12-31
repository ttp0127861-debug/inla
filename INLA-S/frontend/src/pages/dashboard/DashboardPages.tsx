import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useDraftSavedListener } from "../../lib/draftSaveQueue";
import { useAuth, useSignOutAction } from "../../auth/AuthContext";
import { homeFor } from "../../auth/cognito";
import {
  listQuotations,
  listTaskInbox,
  quotationsErrorMessage,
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
import { InfiniteListFooter } from "./InfiniteListFooter";
import { useInfinitePages } from "./useInfinitePages";

const ACTIVE_WORKFLOW: WorkflowStatus[] = [
  "qa_rnd_review",
  "executor_consolidation",
];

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
        <h2 className="mb-1 text-base font-semibold text-[var(--color-text-strong)]">Báo giá theo trạng thái</h2>
        <p className="mb-3 text-sm text-[var(--color-text-muted)]">Báo giá của bạn trong 30 ngày qua (gồm nháp)</p>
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
          inProgress={operationsError ? null : inProgress}
          inProgressLoading={operationsLoading}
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
  const [deleteTarget, setDeleteTarget] = useState<{ code: string } | null>(null);
  const [reloadTick, setReloadTick] = useState(0);
  useDraftSavedListener(() => setReloadTick((n) => n + 1));

  const list = useInfinitePages<QuotationTableRow>({
    fetchPage: (page, pageSize) =>
      listQuotations({ page, pageSize }).then((listed) => ({
        items: listed.quotations,
        page: listed.page,
        pageSize: listed.pageSize,
        total: listed.total,
      })),
    getKey: (row) => row.code,
    toErrorMessage: () => DASHBOARD_DATA_LOAD_ERROR,
    reloadKey: reloadTick,
  });

  return (
    <>
      <h3 className="mb-1 text-sm font-semibold text-[var(--color-text-strong)]">Danh sách báo giá</h3>
      <p className="mb-3 text-sm text-[var(--color-text-muted)]">Báo giá của bạn</p>
      <DataTable
        loading={list.initialLoading}
        errorMessage={list.error}
        skeletonCells={["link", "barWide", "pill", "barNarrow", "barNarrow"]}
        emptyHint="Không có báo giá."
        columns={["Mã BG", "Khách hàng", "Trạng thái", "Kết quả KD", ""]}
        rows={list.rows.map((row) => [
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
      <InfiniteListFooter
        sentinelRef={list.sentinelRef}
        hasMore={list.hasMore}
        loadingMore={list.loadingMore}
        moreError={list.moreError}
        onRetry={list.loadNext}
        testId="sales-quote-list-more"
      />
      <QuotationDeleteDraftDialog
        target={deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onDeleted={(code) => list.setRows((prev) => prev.filter((row) => row.code !== code))}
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
    <DashboardLayout title="Tổng quan công việc">
      <TaskInboxSection />
    </DashboardLayout>
  );
}

export function DashAdminPage() {
  const [error, setError] = useState<string | null>(null);
  // undefined: đang tải; null: tải lỗi. Mỗi ô theo API riêng.
  const [enabledUsers, setEnabledUsers] = useState<number | null>();
  const [quotationTotal, setQuotationTotal] = useState<number | null>();
  const [customerTotal, setCustomerTotal] = useState<number | null>();
  const [overdueTotal, setOverdueTotal] = useState<number | null>(null);
  const [slaLoading, setSlaLoading] = useState(true);

  useEffect(() => {
    let active = true;

    listTaskInbox({ slaAlertState: "overdue", page: 1, pageSize: 1 })
      .then((res) => {
        if (!active) return;
        setOverdueTotal(res.total);
        setSlaLoading(false);
      })
      .catch(() => {
        if (!active) return;
        setOverdueTotal(null);
        setSlaLoading(false);
      });

    const loadTotal = (
      request: Promise<{ total: number }>,
      setTotal: (total: number | null) => void,
      toErrorMessage: (error: unknown) => string,
    ) => {
      request
        .then((res) => {
          if (active) setTotal(res.total);
        })
        .catch((loadError: unknown) => {
          if (!active) return;
          setTotal(null);
          setError(toErrorMessage(loadError));
        });
    };

    loadTotal(listUsers({ enabled: true, page: 1, pageSize: 1 }), setEnabledUsers, usersErrorMessage);
    loadTotal(listCustomers({ page: 1, pageSize: 1 }), setCustomerTotal, customersErrorMessage);
    loadTotal(listQuotations({ page: 1, pageSize: 1 }), setQuotationTotal, quotationsErrorMessage);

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
          <Stat label="Tài khoản đang hoạt động" value={String(enabledUsers ?? "—")} hint="người dùng" loading={enabledUsers === undefined} />
        </Link>
        <Stat
          label="Trạng thái hệ thống & SLA"
          value={overdueTotal === null ? "—" : overdueTotal > 0 ? `${overdueTotal} quá hạn` : "Ổn định"}
          hint={
            overdueTotal === null
              ? "Không tải được số task quá hạn"
              : overdueTotal > 0
                ? "Task đang quá hạn SLA"
                : "Không có task quá hạn"
          }
          loading={slaLoading}
        />
        <Link to="/quotations">
          <Stat label="Tổng số báo giá trên hệ thống" value={String(quotationTotal ?? "—")} hint="báo giá" loading={quotationTotal === undefined} />
        </Link>
        <Link to="/customers">
          <Stat label="Tổng số khách hàng" value={String(customerTotal ?? "—")} hint="khách hàng" loading={customerTotal === undefined} />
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
