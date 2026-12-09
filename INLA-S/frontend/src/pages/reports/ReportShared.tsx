import { useId, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../../auth/AuthContext";
import { canAccessPath, mapPermittedURLs } from "../../auth/routeAccess";
import { Badge } from "../../components/ui/Badge";
import { statusTone } from "../../components/ui/badgeTone";
import { CycleTypeBadge } from "../../components/ui/CycleTypeBadge";
import { DataTable } from "../../components/ui/DataTable";
import { SlaIndicatorBadge } from "../../components/ui/SlaIndicatorBadge";
import { WorkflowStatusBadge } from "../../components/ui/WorkflowStatusBadge";
import type { WorkflowStatus } from "../../api/quotations";
import { workflowStatusVariantClass } from "../../lib/quotationLabels";
import { quotationListLinkTo } from "../../lib/quotationAccess";
import { OUTCOME_COLORS, type DeptReportRowView, type OpsDetailRow, type ResubmitTrendPoint } from "./reportMappers";
import { glossBackground, glossDark, glossLight, glossShadow } from "./chartGloss";
import { countAxis, slaAxisTicks, slaScaleMax } from "./chartScale";
import {
  DONUT_CENTER,
  DONUT_CIRCUMFERENCE,
  DONUT_RADIUS,
  DONUT_SIZE,
  DONUT_STROKE,
  donutArcs,
  type DonutSegment,
} from "./donutGeometry";
import { SkeletonBar } from "../../components/ui/Skeleton";
import { TabRow } from "../../components/ui/Tabs";
import { REPORT_NAV } from "./reportConstants";

export function ReportNav() {
  const { user } = useAuth();
  const permitted = mapPermittedURLs(user?.groups ?? []);
  const tabs = REPORT_NAV.filter((tab) => canAccessPath(permitted, tab.to));
  return (
    <div className="mb-6">
      <TabRow tabs={tabs} />
    </div>
  );
}

export function ReportTableFooter({ summary, page = 1, totalPages = 4 }: { summary: string; page?: number; totalPages?: number }) {
  return (
    <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--color-border)] pt-4 text-sm text-[var(--color-text-muted)]">
      <p>{summary}</p>
      <div className="flex items-center gap-2">
        <span>
          Trang {page} / {totalPages}
        </span>
        <div className="flex gap-1">
          <span className="rounded border border-[var(--color-border)] px-2 py-1 opacity-50">‹</span>
          <span className="rounded border border-[var(--color-action-primary)] bg-[#eff6ff] px-2 py-1 font-semibold text-[var(--color-action-primary)]">
            {page}
          </span>
          {totalPages > 1 ? (
            <span className="rounded border border-[var(--color-border)] px-2 py-1">2</span>
          ) : null}
          <span className="rounded border border-[var(--color-border)] px-2 py-1 opacity-50">›</span>
        </div>
      </div>
    </div>
  );
}

export function ReportLoadingBlock() {
  return (
    <div className="form-stack" aria-busy="true" aria-live="polite">
      <p className="text-sm font-semibold tracking-wide text-[var(--color-text-muted)]">Đang tải dữ liệu báo cáo</p>
      <SkeletonBar preset="barWide" className="h-48 w-full max-w-none rounded-[var(--radius-md)]" />
      <div className="form-grid form-grid--2">
        <SkeletonBar preset="barWide" className="h-40 w-full max-w-none rounded-[var(--radius-md)]" />
        <SkeletonBar preset="barWide" className="h-40 w-full max-w-none rounded-[var(--radius-md)]" />
      </div>
    </div>
  );
}

export function ReportEmptyState({ hint }: { hint?: string }) {
  return (
    <div className="grid min-h-[280px] place-items-center rounded-[var(--radius-md)] border border-dashed border-[var(--color-border)] bg-white text-center">
      <div>
        <h2 className="font-[family-name:var(--font-serif)] text-xl font-bold">Không có dữ liệu</h2>
        <p className="mt-2 text-sm text-[var(--color-text-muted)]">
          {hint ?? "Không có bản ghi trong khoảng thời gian đã chọn."}
        </p>
      </div>
    </div>
  );
}

export function ReportErrorBanner({ message }: { message: string }) {
  return <p className="mb-4 rounded-[var(--radius-sm)] border border-[#fecaca] bg-[#fef2f2] p-3 text-sm text-[#b91c1c]">{message}</p>;
}

/** Cùng đích với Danh sách báo giá (`quotationListLinkTo`): ví dụ Sales chủ + `rejected` → tab Kết quả. */
export function QuoteCodeLink({ row }: { row: Pick<OpsDetailRow, "code" | "workflowStatus" | "salesOwnerUsername"> }) {
  const { user } = useAuth();
  const { code } = row;
  return (
    <Link to={quotationListLinkTo(code, row, user)} className="font-semibold text-[var(--color-action-primary)] hover:underline">
      {code}
    </Link>
  );
}

export function StatusBadge({ label }: { label: string }) {
  if (/hạn|sla/i.test(label)) {
    return <SlaIndicatorBadge state={label} />;
  }
  return <Badge tone={statusTone(label)}>{label}</Badge>;
}

export function OperationsDetailTable({ rows, loading }: { rows: OpsDetailRow[]; loading?: boolean }) {
  return (
    <DataTable
      loading={loading}
      skeletonCells={["link", "barWide", "barNarrow", "pill", "pill", "barNarrow"]}
      columns={["Mã Báo giá", "Khách hàng", "Loại vòng", "Trạng thái workflow", "Trạng thái SLA", "Thời gian đã xử lý"]}
      rows={rows.map((row) => [
        <QuoteCodeLink key="code" row={row} />,
        row.customerName,
        <CycleTypeBadge key="cycle" cycleType={row.cycleType} />,
        <WorkflowStatusBadge key="workflow" status={row.workflowStatus} />,
        <SlaIndicatorBadge key="sla" state={row.slaState} />,
        row.processedLabel,
      ])}
    />
  );
}

const donutCountFormatter = new Intl.NumberFormat("vi-VN");

function donutPercent(value: number, total: number): string {
  return `${((value / total) * 100).toFixed(1).replace(".", ",")}%`;
}

export function DonutChart({
  segments,
  centerValue,
  centerLabel,
  centerHint,
  centerValueColor,
  unit = "",
}: {
  segments: DonutSegment[];
  centerValue: string;
  centerLabel: string;
  centerHint?: string;
  /** Màu số ở giữa vòng; mặc định màu chữ đậm. */
  centerValueColor?: string;
  /** Đơn vị sau số lượng ở chú giải, ví dụ «SKU». */
  unit?: string;
}) {
  const id = useId().replace(/:/g, "");
  const total = segments.reduce((sum, item) => sum + item.value, 0) || 1;
  const arcs = donutArcs(segments);
  const countLabel = (value: number) => `${donutCountFormatter.format(value)}${unit ? ` ${unit}` : ""}`;
  const ariaLabel = [
    `${centerLabel} ${centerValue}`,
    ...segments.map((segment) => `${segment.label}: ${countLabel(segment.value)} (${donutPercent(segment.value, total)})`),
    centerHint,
  ]
    .filter(Boolean)
    .join(". ");

  return (
    <div className="flex flex-wrap items-center gap-x-9 gap-y-6">
      <svg
        width={DONUT_SIZE}
        height={DONUT_SIZE}
        viewBox={`0 0 ${DONUT_SIZE} ${DONUT_SIZE}`}
        role="img"
        aria-label={ariaLabel}
        className="shrink-0"
        data-testid="donut-chart"
      >
        <defs>
          {/* Hệ tọa độ đã xoay -90°: x cục bộ 1 → 0 là từ mép trên xuống mép dưới của vòng. */}
          {segments.map((segment, index) => (
            <linearGradient key={segment.label} id={`${id}-seg-${index}`} x1="1" y1="0" x2="0" y2="0">
              <stop offset="0" style={{ stopColor: glossLight(segment.color) }} />
              <stop offset="0.55" style={{ stopColor: segment.color }} />
              <stop offset="1" style={{ stopColor: glossDark(segment.color) }} />
            </linearGradient>
          ))}
          <linearGradient id={`${id}-shine`} x1="1" y1="0" x2="0" y2="0">
            <stop offset="0" stopColor="white" stopOpacity="0.4" />
            <stop offset="0.6" stopColor="white" stopOpacity="0" />
          </linearGradient>
          <filter id={`${id}-shadow`} x="-20%" y="-20%" width="140%" height="140%">
            <feDropShadow dx="0" dy="5" stdDeviation="5" style={{ floodColor: "var(--color-chart-1)" }} floodOpacity="0.3" />
          </filter>
        </defs>
        <g transform={`rotate(-90 ${DONUT_CENTER} ${DONUT_CENTER})`} filter={`url(#${id}-shadow)`}>
          {segments.map((segment, index) => {
            const arc = arcs[index]!;
            if (arc.dash <= 0) return null;
            return (
              <circle
                key={segment.label}
                data-testid="donut-segment"
                cx={DONUT_CENTER}
                cy={DONUT_CENTER}
                r={DONUT_RADIUS}
                fill="none"
                stroke={`url(#${id}-seg-${index})`}
                strokeWidth={DONUT_STROKE}
                strokeDasharray={`${arc.dash} ${DONUT_CIRCUMFERENCE}`}
                strokeDashoffset={arc.offset}
              />
            );
          })}
        </g>
        {/* Vệt sáng bóng trên nửa ngoài của vòng. */}
        <g transform={`rotate(-90 ${DONUT_CENTER} ${DONUT_CENTER})`} aria-hidden="true">
          {segments.map((segment, index) => {
            const arc = arcs[index]!;
            if (arc.dash <= 0) return null;
            return (
              <circle
                key={segment.label}
                data-testid="donut-shine"
                cx={DONUT_CENTER}
                cy={DONUT_CENTER}
                r={DONUT_RADIUS + DONUT_STROKE / 4}
                fill="none"
                stroke={`url(#${id}-shine)`}
                strokeWidth={DONUT_STROKE / 2}
                strokeDasharray={`${arc.dash} ${DONUT_CIRCUMFERENCE}`}
                strokeDashoffset={arc.offset}
              />
            );
          })}
        </g>
        <text
          x={DONUT_CENTER}
          y={centerHint ? 112 : 120}
          textAnchor="middle"
          fontSize="30"
          fontWeight="700"
          style={{ fill: centerValueColor ?? "var(--color-text-strong)" }}
        >
          {centerValue}
        </text>
        <text x={DONUT_CENTER} y={centerHint ? 134 : 142} textAnchor="middle" fontSize="12" style={{ fill: "var(--color-text-muted)" }}>
          {centerLabel}
        </text>
        {centerHint ? (
          <text x={DONUT_CENTER} y={152} textAnchor="middle" fontSize="11" style={{ fill: "var(--color-text-muted)" }}>
            {centerHint}
          </text>
        ) : null}
      </svg>
      <ul className="flex min-w-56 flex-1 flex-col gap-4 text-sm">
        {segments.map((segment) => (
          <li key={segment.label} className="flex flex-col gap-2" data-testid="donut-legend-item">
            <div className="flex items-center justify-between gap-3">
              <span
                className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold"
                style={{ backgroundColor: segment.softColor, color: "var(--color-text-strong)" }}
              >
                <span className="size-2 rounded-full" style={{ backgroundColor: segment.color }} aria-hidden="true" />
                {segment.label}
              </span>
              <span className="text-[var(--color-text-body)]">
                <b className="text-[var(--color-text-strong)]">{countLabel(segment.value)}</b> · {donutPercent(segment.value, total)}
              </span>
            </div>
            <div className="h-2 overflow-hidden rounded-full" style={{ backgroundColor: segment.softColor }} aria-hidden="true">
              <div
                className="h-full rounded-full"
                style={{ width: `${(segment.value / total) * 100}%`, backgroundImage: glossBackground(segment.color), boxShadow: glossShadow(segment.color) }}
              />
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

type VerticalBar = {
  label: string;
  value: number;
  /** Màu cột; mặc định màu thương hiệu. */
  barClassName?: string;
  /** Nhãn dưới cột thay cho chữ `label` (ví dụ badge trạng thái). */
  labelNode?: ReactNode;
};

export function VerticalBarChart({ bars, maxHeight = 192 }: { bars: VerticalBar[]; maxHeight?: number }) {
  const peak = Math.max(...bars.map((bar) => bar.value), 1);
  return (
    <div className="flex min-h-52 items-end gap-4 md:gap-6">
      {bars.map((bar) => (
        <div key={bar.label} className="flex min-w-0 flex-1 flex-col items-center gap-2" data-testid="report-bar">
          <span className="text-sm font-semibold">{bar.value}</span>
          <div
            className={`w-full rounded-t ${bar.barClassName ?? "bg-[var(--color-brand-primary)]"}`}
            style={{ height: `${Math.max(8, (bar.value / peak) * maxHeight)}px` }}
          />
          {bar.labelNode ?? <span className="text-center text-xs text-[var(--color-text-muted)]">{bar.label}</span>}
        </div>
      ))}
    </div>
  );
}

/**
 * Cột theo trạng thái workflow (RPT-01): mỗi cột tô đúng màu badge của trạng thái (`workflowStatusVariantClass`, cùng
 * nguồn với `WorkflowStatusBadge`), thêm viền trên màu chữ của badge để cột nền nhạt vẫn rõ trên nền trắng; nhãn dưới
 * cột là chính badge đó.
 */
export function WorkflowStatusBarChart({ bars }: { bars: { status: WorkflowStatus; label: string; value: number }[] }) {
  return (
    <VerticalBarChart
      bars={bars.map((bar) => ({
        label: bar.label,
        value: bar.value,
        barClassName: `${workflowStatusVariantClass(bar.status)} border-t-[3px] border-current`,
        labelNode: <WorkflowStatusBadge status={bar.status} />,
      }))}
    />
  );
}

export function RevenueBarChart({ points }: { points: { label: string; value: number }[] }) {
  const peak = Math.max(...points.map((point) => point.value), 1);
  return (
    <div className="flex h-52 items-end gap-3">
      {points.map((point) => (
        <div key={point.label} className="flex flex-1 flex-col items-center gap-2">
          <span className="text-xs font-semibold">{point.value} tr</span>
          <div
            className="w-full rounded-t bg-[var(--color-brand-primary)]"
            style={{ height: `${(point.value / peak) * 160}px` }}
          />
          <span className="text-xs text-[var(--color-text-muted)]">{point.label}</span>
        </div>
      ))}
    </div>
  );
}

/** Đường xu hướng tỷ lệ Re-submit theo tháng (RPT-04): mỗi tháng trong kỳ một mốc; tháng không có dữ liệu để trống và ngắt đường. */
const RESUBMIT_TOTAL_FROM = "color-mix(in srgb, var(--color-action-primary) 7%, var(--color-surface-base))";
const RESUBMIT_TOTAL_TO = "color-mix(in srgb, var(--color-action-primary) 16%, var(--color-surface-base))";
const RESUBMIT_PART_FROM = "color-mix(in srgb, var(--color-action-primary) 60%, var(--color-surface-base))";
const RESUBMIT_PART_TO = "var(--color-action-primary)";

/**
 * RPT-04 phương án B: mỗi tháng một cột = số báo giá được gửi; phần đáy xanh đậm = báo giá có vòng Re-submit;
 * trên cột ghi tỷ lệ và «x/n báo giá». Tháng không có báo giá gửi ghi «—».
 */
export function ResubmitMonthlyColumns({ points }: { points: ResubmitTrendPoint[] }) {
  const id = useId().replace(/:/g, "");
  if (points.length === 0) return null;
  const left = 44;
  const right = 16;
  const top = 44;
  const bottom = 34;
  const slotMin = 88;
  const width = Math.max(640, left + right + points.length * slotMin);
  const height = 300;
  const plotH = height - top - bottom;
  const baseY = top + plotH;
  const slot = (width - left - right) / points.length;
  const barW = Math.min(72, slot * 0.62);
  const axis = countAxis(points.map((point) => point.submitted));
  const yOf = (value: number) => baseY - (value / axis.max) * plotH;
  const ariaLabel = points
    .map((point) =>
      point.rate == null
        ? `${point.label}: không có báo giá gửi`
        : `${point.label}: ${point.countLabel} phải gửi lại (${point.rateLabel})`,
    )
    .join(". ");

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-[var(--color-text-muted)]" data-testid="resubmit-legend">
        <span className="inline-flex items-center gap-1.5">
          <span
            className="h-3.5 w-3.5 rounded"
            style={{ backgroundImage: `linear-gradient(180deg, ${RESUBMIT_TOTAL_FROM}, ${RESUBMIT_TOTAL_TO})` }}
            aria-hidden="true"
          />
          Báo giá được gửi trong tháng
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span
            className="h-3.5 w-3.5 rounded"
            style={{ backgroundImage: `linear-gradient(180deg, ${RESUBMIT_PART_FROM}, ${RESUBMIT_PART_TO})` }}
            aria-hidden="true"
          />
          Trong đó phải gửi lại (Re-submit)
        </span>
      </div>
      <div className="overflow-x-auto">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full"
          style={{ minWidth: Math.min(width, 520) }}
          role="img"
          aria-label={`Số báo giá được gửi và phần phải gửi lại theo tháng. ${ariaLabel}`}
          data-testid="resubmit-columns"
        >
          <defs>
            <linearGradient id={`${id}-total`} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" style={{ stopColor: RESUBMIT_TOTAL_FROM }} />
              <stop offset="100%" style={{ stopColor: RESUBMIT_TOTAL_TO }} />
            </linearGradient>
            <linearGradient id={`${id}-part`} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" style={{ stopColor: RESUBMIT_PART_FROM }} />
              <stop offset="100%" style={{ stopColor: RESUBMIT_PART_TO }} />
            </linearGradient>
            <filter id={`${id}-shadow`} x="-20%" y="-10%" width="140%" height="130%">
              <feDropShadow dx="0" dy="4" stdDeviation="4" style={{ floodColor: "var(--color-action-primary)" }} floodOpacity="0.18" />
            </filter>
          </defs>
          {axis.ticks.map((value) => (
            <g key={value}>
              <line x1={left} x2={width - right} y1={yOf(value)} y2={yOf(value)} style={{ stroke: "var(--color-border)" }} />
              <text x={left - 8} y={yOf(value) + 4} textAnchor="end" fontSize="11" style={{ fill: "var(--color-text-muted)" }}>
                {formatAxisCount(value)}
              </text>
            </g>
          ))}
          {points.map((point, index) => {
            const cx = left + slot * index + slot / 2;
            const x = cx - barW / 2;
            const totalH = (point.submitted / axis.max) * plotH;
            const partH = (point.withResubmit / axis.max) * plotH;
            return (
              <g key={point.month} data-testid="resubmit-column">
                {point.rate == null ? (
                  <text x={cx} y={baseY - 8} textAnchor="middle" fontSize="12" style={{ fill: "var(--color-text-placeholder)" }}>
                    —
                  </text>
                ) : (
                  <>
                    <rect
                      x={x}
                      y={baseY - totalH}
                      width={barW}
                      height={totalH}
                      rx={Math.min(10, totalH / 2)}
                      fill={`url(#${id}-total)`}
                      filter={`url(#${id}-shadow)`}
                    />
                    {partH > 0 ? (
                      <rect
                        data-testid="resubmit-column-part"
                        x={x}
                        y={baseY - partH}
                        width={barW}
                        height={partH}
                        rx={Math.min(10, partH / 2)}
                        fill={`url(#${id}-part)`}
                      />
                    ) : null}
                    {partH >= 20 ? (
                      <text x={cx} y={baseY - partH + 15} textAnchor="middle" fontSize="11" fontWeight="700" style={{ fill: "var(--color-surface-base)" }}>
                        {point.withResubmit}
                      </text>
                    ) : null}
                    <text
                      x={cx}
                      y={baseY - totalH - 22}
                      textAnchor="middle"
                      fontSize="13"
                      fontWeight="700"
                      style={{ fill: "var(--color-action-primary)" }}
                    >
                      {point.rateLabel}
                    </text>
                    <text x={cx} y={baseY - totalH - 8} textAnchor="middle" fontSize="11" style={{ fill: "var(--color-text-muted)" }}>
                      {point.countLabel}
                    </text>
                  </>
                )}
                <text x={cx} y={height - 12} textAnchor="middle" fontSize="12" style={{ fill: "var(--color-text-muted)" }}>
                  {point.label}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}

const axisCountFormat = new Intl.NumberFormat("vi-VN");
function formatAxisCount(value: number) {
  return axisCountFormat.format(value);
}

/** Thanh trong cột phải đủ rộng (theo % thang) mới ghi số giờ bên trong; hẹp hơn thì ghi ngay sau thanh. */
const SLA_LABEL_INSIDE_MIN_PCT = 14;

function SlaLegendSwatch({ from, to }: { from: string; to: string }) {
  return <span className="h-2.5 w-5 rounded-full" style={{ backgroundImage: `linear-gradient(90deg, ${from}, ${to})` }} aria-hidden="true" />;
}

export function SlaDepartmentBars({ departments }: { departments: DeptReportRowView[] }) {
  const scaleMax = slaScaleMax(departments.flatMap((dept) => [dept.avgHours, dept.slaHours]));
  const ticks = slaAxisTicks(scaleMax);
  const pct = (value: number) => (value / scaleMax) * 100;
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-[var(--color-text-muted)]" data-testid="sla-legend">
        <span className="inline-flex items-center gap-1.5">
          <SlaLegendSwatch from={OUTCOME_COLORS.won.lightColor} to={OUTCOME_COLORS.won.color} />
          Trung bình trong định mức
        </span>
        <span className="inline-flex items-center gap-1.5">
          <SlaLegendSwatch from={OUTCOME_COLORS.lost.lightColor} to={OUTCOME_COLORS.lost.color} />
          Vượt định mức
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3.5 w-[3px] rounded-sm bg-[var(--color-text-strong)]" aria-hidden="true" />
          Định mức SLA trung bình
        </span>
      </div>
      {departments.map((dept) => {
        const colors = dept.overSla ? OUTCOME_COLORS.lost : OUTCOME_COLORS.won;
        const widthPct = dept.avgHours == null ? 0 : pct(dept.avgHours);
        const markerPct = dept.slaHours == null ? null : pct(dept.slaHours);
        const labelInside = widthPct >= SLA_LABEL_INSIDE_MIN_PCT;
        const valueLabel = dept.avgHours == null ? "—" : `${dept.avgLabel} giờ`;
        return (
          <div key={dept.taskType} data-testid="sla-dept-row" className="flex flex-col gap-2.5">
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
              <span className="flex items-center gap-2.5 text-sm font-semibold text-[var(--color-text-strong)]">
                {dept.name}
                <span
                  className="rounded-full px-2.5 py-0.5 text-xs font-semibold"
                  style={{ backgroundColor: colors.softColor, color: colors.color }}
                >
                  {dept.overSla ? "Vượt định mức" : "Trong định mức"}
                </span>
              </span>
              <span className="text-xs text-[var(--color-text-muted)]">
                SLA {dept.slaLabel} giờ · {dept.completedTasks.toLocaleString("vi-VN")} task hoàn thành ·{" "}
                <b className="text-[var(--color-text-body)]">{dept.overSlaLabel}</b>
              </span>
            </div>
            <div className="relative h-[22px] rounded-full bg-[var(--color-text-button-hover)]">
              {widthPct > 0 ? (
                <div
                  data-testid="sla-dept-bar"
                  className="absolute inset-y-0 left-0 flex items-center justify-end rounded-full pr-2.5 text-xs font-bold text-white"
                  style={{
                    width: `${widthPct}%`,
                    backgroundImage: `linear-gradient(90deg, ${colors.lightColor}, ${colors.color})`,
                    boxShadow: `0 4px 10px color-mix(in srgb, ${colors.color} 28%, transparent)`,
                  }}
                >
                  {labelInside ? valueLabel : null}
                </div>
              ) : null}
              {labelInside ? null : (
                <span
                  data-testid="sla-dept-value-outside"
                  className="absolute top-1/2 -translate-y-1/2 pl-2 text-xs font-bold text-[var(--color-text-strong)]"
                  style={{ left: `${widthPct}%` }}
                >
                  {valueLabel}
                </span>
              )}
              {markerPct == null ? null : (
                <div
                  data-testid="sla-dept-marker"
                  className="absolute top-[-5px] h-8 w-[3px] -translate-x-1/2 rounded-sm bg-[var(--color-text-strong)]"
                  style={{ left: `${markerPct}%` }}
                  aria-hidden="true"
                />
              )}
            </div>
          </div>
        );
      })}
      <div className="relative h-4" aria-hidden="true" data-testid="sla-axis">
        {ticks.map((tick) => (
          <span
            key={tick}
            className="absolute -translate-x-1/2 text-[11px] text-[var(--color-text-muted)]"
            style={{ left: `${pct(tick)}%` }}
          >
            {tick}
          </span>
        ))}
      </div>
    </div>
  );
}

export function KpiCard({
  label,
  value,
  hint,
  tone = "neutral",
}: {
  label: string;
  value: string;
  hint: string;
  tone?: "ok" | "danger" | "neutral";
}) {
  const border =
    tone === "ok"
      ? "border-[#047857]/40 bg-[#ecfdf5]/30"
      : tone === "danger"
        ? "border-[#b91c1c]/40 bg-[#fef2f2]/30"
        : "border-[var(--color-border)] bg-white";
  return (
    <article className={`rounded-[var(--radius-md)] border p-5 shadow-[var(--shadow-card)] ${border}`}>
      <p className="text-sm text-[var(--color-text-muted)]">{label}</p>
      <p className="mt-2 font-[family-name:var(--font-serif)] text-[32px] font-bold leading-none text-[var(--color-text-strong)]">
        {value}
      </p>
      <p className="mt-2 text-sm text-[var(--color-text-body)]">{hint}</p>
    </article>
  );
}

export function ReportSection({ title, subtitle, children }: { title: string; subtitle?: string; children: ReactNode }) {
  return (
    <section className="rounded-[var(--radius-md)] border border-[var(--color-border)] bg-white shadow-[var(--shadow-card)]">
      <header className="border-b border-[var(--color-border)] px-6 py-5">
        <h2 className="text-base font-semibold text-[var(--color-text-strong)]">{title}</h2>
        {subtitle ? <p className="mt-1 text-sm text-[var(--color-text-muted)]">{subtitle}</p> : null}
      </header>
      <div className="p-6">{children}</div>
    </section>
  );
}
