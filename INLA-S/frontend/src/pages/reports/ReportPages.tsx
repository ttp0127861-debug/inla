import { useCallback, useState } from "react";
import { useAuth } from "../../auth/AuthContext";
import {
  fetchBusinessReport,
  fetchDepartmentsReport,
  fetchOperationsReport,
  fetchResubmitReport,
} from "../../api/reports";
import { PageTitle } from "../../components/ui/DataTable";
import { ReportFilters } from "./ReportFilters";
import {
  DonutChart,
  KpiCard,
  ResubmitMonthlyColumns,
  ReportEmptyState,
  ReportErrorBanner,
  ReportLoadingBlock,
  ReportNav,
  OperationsDetailTable,
  ReportSection,
  SlaDepartmentBars,
  WorkflowStatusBarChart,
} from "./ReportShared";
import { defaultReportFilters } from "./reportConstants";
import {
  isBusinessEmpty,
  isDepartmentsEmpty,
  isOperationsEmpty,
  isResubmitEmpty,
  mapBusinessReport,
  mapDepartmentsReport,
  mapOperationsReport,
  mapResubmitReport,
  DONUT_COLORS,
} from "./reportMappers";
import { useReportQuery } from "./useReportQuery";

export function ReportOpsPage() {
  const { user } = useAuth();
  const role = user?.role ?? "SALES";
  const [filters, setFilters] = useState(defaultReportFilters);
  const fetcher = useCallback(
    async (applied: typeof filters) => mapOperationsReport(await fetchOperationsReport(applied)),
    [],
  );
  const { data, loading, error, apply, empty } = useReportQuery(filters, fetcher, isOperationsEmpty);

  return (
    <>
      <ReportNav />
      <PageTitle kicker="Phân tích hiệu suất" title="Báo cáo vận hành" />
      <p className="mb-4 text-sm text-[var(--color-text-muted)]">
        Theo dõi lưu lượng báo giá, trạng thái xử lý và hiệu suất SLA theo thời gian. Kỳ báo cáo tính theo ngày tạo báo
        giá.
      </p>
      <ReportFilters variant="ops" role={role} value={filters} onChange={setFilters} onApply={apply} loading={loading} />
      {error ? <ReportErrorBanner message={error} /> : null}
      {loading ? <ReportLoadingBlock /> : null}
      {!loading && !error && empty ? <ReportEmptyState /> : null}
      {!loading && !error && data && !empty ? (
        <>
          <ReportSection
            title="Thống kê số lượng báo giá theo Trạng thái quy trình"
            subtitle={`Tổng số ${data.total} báo giá trong kỳ`}
          >
            <WorkflowStatusBarChart bars={data.statusBars} />
          </ReportSection>
          <ReportSection
            title="Chi tiết vận hành báo giá"
            subtitle={
              data.detailRows.length < data.total
                ? `Hiển thị ${data.detailRows.length} trong tổng số ${data.total} báo giá (${data.detailRows.length} báo giá mới nhất)`
                : `Hiển thị ${data.detailRows.length} trong tổng số ${data.total} báo giá`
            }
          >
            <OperationsDetailTable rows={data.detailRows} loading={false} />
          </ReportSection>
        </>
      ) : null}
    </>
  );
}

export function ReportBusinessPage() {
  const { user } = useAuth();
  const role = user?.role ?? "SALES";
  const [filters, setFilters] = useState(defaultReportFilters);
  const fetcher = useCallback(async (applied: typeof filters) => mapBusinessReport(await fetchBusinessReport(applied)), []);
  const { data, loading, error, apply, empty } = useReportQuery(filters, fetcher, isBusinessEmpty);

  return (
    <>
      <ReportNav />
      <PageTitle kicker="Hiệu quả kinh doanh" title="Báo cáo kết quả kinh doanh" />
      <p className="mb-4 text-sm text-[var(--color-text-muted)]">
        Tỷ lệ thắng tính theo từng SKU Sales đã chốt kết quả (won / lost), kèm số báo giá đã chốt. Kỳ báo cáo tính theo
        ngày Sales chốt báo giá.
      </p>
      <ReportFilters variant="business" role={role} value={filters} onChange={setFilters} onApply={apply} loading={loading} />
      {error ? <ReportErrorBanner message={error} /> : null}
      {loading ? <ReportLoadingBlock /> : null}
      {!loading && !error && empty ? <ReportEmptyState /> : null}
      {!loading && !error && data && !empty ? (
        <>
          <section aria-labelledby="business-sku-heading" className="mb-6">
            <h2 id="business-sku-heading" className="text-sm font-semibold text-[var(--color-text-strong)]">
              Theo SKU
            </h2>
            <p className="mb-3 mt-1 text-xs text-[var(--color-text-muted)]">
              Chỉ gồm SKU Sales đã chốt thành công hoặc thất bại. Không gồm SKU bị từ chối ở bước Tổng hợp báo giá và
              báo giá chốt trước khi có kết quả theo từng SKU.
            </p>
            <div className="grid gap-4 md:grid-cols-3">
              {data.skuKpis.map((kpi) => (
                <KpiCard key={kpi.label} label={kpi.label} value={kpi.value} hint={kpi.hint} tone={kpi.tone} />
              ))}
            </div>
          </section>
          <section aria-labelledby="business-quotation-heading" className="mb-6">
            <h2 id="business-quotation-heading" className="mb-3 text-sm font-semibold text-[var(--color-text-strong)]">
              Theo báo giá
            </h2>
            <div className="grid gap-4 md:grid-cols-3">
              {data.quotationKpis.map((kpi) => (
                <KpiCard key={kpi.label} label={kpi.label} value={kpi.value} hint={kpi.hint} tone={kpi.tone} />
              ))}
            </div>
          </section>
          <div className="grid gap-6 lg:grid-cols-2 lg:items-start">
            {data.outcomeSplit.length > 0 ? (
              <ReportSection title="Tỷ lệ SKU thành công / thất bại">
                <DonutChart
                  segments={data.outcomeSplit}
                  centerValue={data.skuWinRateLabel}
                  centerLabel="Tỷ lệ thắng"
                  centerHint={data.skuSentLabel}
                  centerValueColor={DONUT_COLORS.won.color}
                  unit="SKU"
                />
              </ReportSection>
            ) : null}
            <ReportSection title="5 lý do thất bại gần nhất">
              {data.recentLostOutcomes.length === 0 ? (
                <p className="text-sm text-[var(--color-text-muted)]">
                  Chưa có dữ liệu từ máy chủ (hoặc báo giá Lost chưa gắn lý do). TODO: bổ sung{" "}
                  <code className="text-xs">recentLostOutcomes</code> trong GET /reports/business.
                </p>
              ) : (
                <ul className="divide-y divide-[var(--color-border)] rounded-[var(--radius-md)] border border-[var(--color-border)] bg-white text-sm">
                  {data.recentLostOutcomes.map((row) => (
                    <li key={row.code} className="flex flex-col gap-1 px-4 py-3 sm:flex-row sm:flex-wrap sm:items-baseline sm:justify-between sm:gap-x-4">
                      <span className="font-mono font-semibold text-[var(--color-action-primary)]">{row.code}</span>
                      <span className="text-[var(--color-text-muted)]">{row.dateLabel}</span>
                      <p className="w-full text-[var(--color-text-strong)] sm:mt-1">{row.reason}</p>
                    </li>
                  ))}
                </ul>
              )}
            </ReportSection>
          </div>
        </>
      ) : null}
    </>
  );
}

export function ReportDeptPage() {
  const { user } = useAuth();
  const role = user?.role ?? "SALES";
  const [filters, setFilters] = useState(defaultReportFilters);
  const fetcher = useCallback(
    async (applied: typeof filters) => mapDepartmentsReport(await fetchDepartmentsReport(applied)),
    [],
  );
  const { data, loading, error, apply, empty } = useReportQuery(filters, fetcher, isDepartmentsEmpty);

  return (
    <>
      <ReportNav />
      <PageTitle kicker="Hiệu suất SLA" title="Báo cáo hiệu suất phòng ban" />
      <p className="mb-4 text-sm text-[var(--color-text-muted)]">
        Thời gian xử lý trung bình theo phòng ban so với định mức SLA. Kỳ báo cáo tính theo ngày hoàn thành task.
      </p>
      <ReportFilters variant="departments" role={role} value={filters} onChange={setFilters} onApply={apply} loading={loading} />
      {error ? <ReportErrorBanner message={error} /> : null}
      {loading ? <ReportLoadingBlock /> : null}
      {!loading && !error && empty ? <ReportEmptyState /> : null}
      {!loading && !error && data && !empty ? (
        <>
          <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {data.kpis.map((kpi) => (
              <KpiCard key={kpi.label} label={kpi.label} value={kpi.value} hint={kpi.hint} tone={kpi.tone} />
            ))}
          </div>
          <ReportSection
            title="Thời gian xử lý trung bình so với định mức SLA"
            subtitle="Đơn vị: giờ (giờ lịch 24/7) — trung bình các task hoàn thành trong kỳ"
          >
            <SlaDepartmentBars departments={data.departments} />
          </ReportSection>
        </>
      ) : null}
    </>
  );
}

export function ReportResubmitPage() {
  const { user } = useAuth();
  const role = user?.role ?? "SALES";
  const [filters, setFilters] = useState(defaultReportFilters);
  const fetcher = useCallback(
    async (applied: typeof filters) => mapResubmitReport(await fetchResubmitReport(applied)),
    [],
  );
  const { data, loading, error, apply, empty } = useReportQuery(filters, fetcher, isResubmitEmpty);

  return (
    <>
      <ReportNav />
      <PageTitle kicker="Phân tích vòng xử lý" title="Báo cáo tỷ lệ Re-submit" />
      <p className="mb-4 text-sm text-[var(--color-text-muted)]">
        Theo dõi tỷ lệ báo giá phải gửi lại (Re-submit) và số vòng xử lý trung bình. Kỳ báo cáo tính theo ngày gửi
        từng vòng.
      </p>
      <ReportFilters variant="resubmit" role={role} value={filters} onChange={setFilters} onApply={apply} loading={loading} />
      {error ? <ReportErrorBanner message={error} /> : null}
      {loading ? <ReportLoadingBlock /> : null}
      {!loading && !error && empty ? <ReportEmptyState /> : null}
      {!loading && !error && data && !empty ? (
        <>
          <div className="mb-6 grid gap-4 md:grid-cols-3">
            {data.kpis.map((kpi) => (
              <KpiCard key={kpi.label} label={kpi.label} value={kpi.value} hint={kpi.hint} tone={kpi.tone} />
            ))}
          </div>
          {data.trend.length > 0 ? (
            <ReportSection
              title="Báo giá được gửi và phần phải gửi lại theo tháng"
              subtitle="Cột: số báo giá được gửi trong tháng; phần xanh đậm: báo giá có vòng Re-submit; số trên cột: tỷ lệ. «—» = tháng không có báo giá nào được gửi"
            >
              <ResubmitMonthlyColumns points={data.trend} />
            </ReportSection>
          ) : null}
        </>
      ) : null}
    </>
  );
}
