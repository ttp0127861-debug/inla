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
import type { DeptReportRowView, OpsDetailRow } from "./reportMappers";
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

export function QuoteCodeLink({ code }: { code: string }) {
  return (
    <Link to={`/quotations/${encodeURIComponent(code)}`} className="font-semibold text-[var(--color-action-primary)] hover:underline">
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
        <QuoteCodeLink key="code" code={row.code} />,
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
          {segments.map((segment, index) => (
            <linearGradient key={segment.label} id={`${id}-seg-${index}`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor={segment.lightColor} />
              <stop offset="1" stopColor={segment.color} />
            </linearGradient>
          ))}
          <filter id={`${id}-shadow`} x="-20%" y="-20%" width="140%" height="140%">
            <feDropShadow dx="0" dy="6" stdDeviation="7" style={{ floodColor: "var(--color-text-strong)" }} floodOpacity="0.18" />
          </filter>
          <radialGradient id={`${id}-hole`} cx="0.5" cy="0.35" r="0.7">
            <stop offset="0" style={{ stopColor: "var(--color-surface-base)" }} />
            <stop offset="1" style={{ stopColor: "var(--color-surface-background)" }} />
          </radialGradient>
        </defs>
        <circle
          cx={DONUT_CENTER}
          cy={DONUT_CENTER}
          r={DONUT_RADIUS}
          fill="none"
          strokeWidth={DONUT_STROKE}
          style={{ stroke: "var(--color-text-button-hover)" }}
        />
        <g filter={`url(#${id}-shadow)`} transform={`rotate(-90 ${DONUT_CENTER} ${DONUT_CENTER})`}>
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
                strokeLinecap={arc.round ? "round" : "butt"}
                strokeDasharray={`${arc.dash} ${DONUT_CIRCUMFERENCE}`}
                strokeDashoffset={arc.offset}
              />
            );
          })}
        </g>
        <circle cx={DONUT_CENTER} cy={DONUT_CENTER} r={DONUT_RADIUS - DONUT_STROKE / 2 - 7} fill={`url(#${id}-hole)`} />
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
                style={{ backgroundColor: segment.softColor, color: segment.color }}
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
                style={{
                  width: `${(segment.value / total) * 100}%`,
                  backgroundImage: `linear-gradient(90deg, ${segment.lightColor}, ${segment.color})`,
                }}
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

export function LineTrendChart({ points }: { points: { label: string; rate: number }[] }) {
  if (points.length === 0) return null;
  const width = 640;
  const height = 200;
  const max = Math.max(...points.map((point) => point.rate), 1);
  const coords = points.map((point, index) => {
    const x = (index / Math.max(points.length - 1, 1)) * (width - 40) + 20;
    const y = height - 30 - (point.rate / max) * (height - 50);
    return { x, y, ...point };
  });
  const polyline = coords.map((point) => `${point.x},${point.y}`).join(" ");

  return (
    <div className="overflow-x-auto">
      <svg viewBox={`0 0 ${width} ${height}`} className="min-w-[520px] w-full" role="img" aria-label="Biểu đồ tỷ lệ re-submit">
        <defs>
          <linearGradient id="resubmitFill" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="#1d4ed8" stopOpacity="0.25" />
            <stop offset="100%" stopColor="#1d4ed8" stopOpacity="0" />
          </linearGradient>
        </defs>
        <polygon
          fill="url(#resubmitFill)"
          points={`${coords[0]?.x ?? 0},${height - 24} ${polyline} ${coords[coords.length - 1]?.x ?? 0},${height - 24}`}
        />
        <polyline fill="none" stroke="#1d4ed8" strokeWidth="2.5" points={polyline} />
        {coords.map((point) => (
          <g key={point.label}>
            <circle cx={point.x} cy={point.y} r="4" fill="#1d4ed8" />
            <text x={point.x} y={point.y - 10} textAnchor="middle" className="fill-[#111827] text-[11px]">
              {point.rate}%
            </text>
            <text x={point.x} y={height - 6} textAnchor="middle" className="fill-[#756e68] text-[11px]">
              {point.label}
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
}

/** Thang thanh SLA: giá trị lớn nhất (thực tế hoặc định mức) cộng 10% khoảng trống; tối thiểu 1 giờ. */
function slaScaleMax(departments: DeptReportRowView[]): number {
  const values = departments.flatMap((dept) => [dept.avgHours ?? 0, dept.slaHours ?? 0]);
  return Math.max(1, ...values) * 1.1;
}

export function SlaDepartmentBars({ departments }: { departments: DeptReportRowView[] }) {
  const scaleMax = slaScaleMax(departments);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-[var(--color-text-muted)]" data-testid="sla-legend">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-5 rounded-full bg-[var(--color-brand-primary)]" aria-hidden="true" />
          Thời gian xử lý trung bình
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-5 rounded-full bg-[var(--color-semantic-error)]" aria-hidden="true" />
          Vượt định mức
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3.5 w-0.5 bg-[var(--color-text-strong)]" aria-hidden="true" />
          Định mức SLA trung bình
        </span>
      </div>
      {departments.map((dept) => {
        const widthPct = dept.avgHours == null ? 0 : (dept.avgHours / scaleMax) * 100;
        const markerPct = dept.slaHours == null ? null : (dept.slaHours / scaleMax) * 100;
        return (
          <div
            key={dept.taskType}
            data-testid="sla-dept-row"
            className={`rounded-[var(--radius-sm)] px-3 py-2 ${dept.overSla ? "bg-[var(--color-semantic-error-soft)]" : ""}`}
          >
            <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 text-sm">
              <span className="flex items-center gap-2 font-medium text-[var(--color-text-strong)]">
                {dept.name}
                {dept.overSla ? <Badge tone="danger">Vượt định mức</Badge> : null}
              </span>
              <span className="text-[var(--color-text-body)]">
                <b className="text-[var(--color-text-strong)]">{dept.avgLabel}</b> / {dept.slaLabel} giờ SLA
              </span>
            </div>
            <div className="relative h-3 rounded-full bg-[var(--color-avatar)]">
              <div
                data-testid="sla-dept-bar"
                className={`h-3 rounded-full ${dept.overSla ? "bg-[var(--color-semantic-error)]" : "bg-[var(--color-brand-primary)]"}`}
                style={{ width: `${widthPct}%` }}
              />
              {markerPct == null ? null : (
                <div
                  data-testid="sla-dept-marker"
                  className="absolute top-[-4px] h-5 w-0.5 bg-[var(--color-text-strong)]"
                  style={{ left: `${markerPct}%` }}
                  aria-hidden="true"
                />
              )}
            </div>
            <p className="mt-1.5 text-xs text-[var(--color-text-muted)]">
              {dept.completedTasks.toLocaleString("vi-VN")} task hoàn thành · {dept.overSlaLabel}
            </p>
          </div>
        );
      })}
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
