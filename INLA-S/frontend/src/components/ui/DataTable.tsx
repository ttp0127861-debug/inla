import type { ReactNode } from "react";
import { SkeletonBar, type SkeletonPreset } from "./Skeleton";
import { skeletonCell } from "./skeletonCell";
import { DEFAULT_TABLE_EMPTY_MESSAGE, TableEmptyRow } from "./TableEmptyState";
import { TableHead } from "./tableShell";
import { tableShellClass } from "./tableShellClass";

export function DataTable({
  columns,
  rows,
  loading,
  skeletonRows = 6,
  skeletonCells,
  emptyMessage = DEFAULT_TABLE_EMPTY_MESSAGE,
  emptyHint,
  errorMessage,
  wrapCells = true,
  columnWidths,
}: {
  columns: string[];
  rows: ReactNode[][];
  loading?: boolean;
  skeletonRows?: number;
  skeletonCells?: SkeletonPreset[];
  emptyMessage?: string;
  emptyHint?: string;
  /** Khi set (và không loading), ưu tiên hiển thị thay cho trạng thái empty. */
  errorMessage?: string | null;
  wrapCells?: boolean;
  columnWidths?: string[];
}) {
  const layout = skeletonCells ?? columns.map(() => "bar" as SkeletonPreset);
  const tdClass = wrapCells
    ? "px-6 py-4 align-top text-sm leading-5 text-[var(--color-text-strong)] whitespace-normal break-words [overflow-wrap:anywhere]"
    : "px-6 py-4 align-middle text-sm leading-5 text-[var(--color-text-strong)]";

  return (
    <div className={tableShellClass()} aria-busy={loading || undefined}>
      <table className="w-full min-w-[820px] table-fixed border-collapse text-left">
        {columnWidths?.length ? (
          <colgroup>
            {columnWidths.map((width, index) => (
              <col key={`${columns[index] ?? index}-col`} style={{ width }} />
            ))}
          </colgroup>
        ) : null}
        <TableHead columns={columns} wrapCells={wrapCells} />
        <tbody>
          {loading ? (
            Array.from({ length: skeletonRows }, (_, rowIndex) => (
              <tr key={rowIndex} className="border-t border-[var(--color-border)]">
                {columns.map((column, cellIndex) => (
                  <td key={column} className={tdClass}>
                    {skeletonCell(layout[cellIndex] ?? "bar")}
                  </td>
                ))}
              </tr>
            ))
          ) : errorMessage ? (
            <TableEmptyRow colSpan={columns.length} message={errorMessage} />
          ) : rows.length === 0 ? (
            <TableEmptyRow colSpan={columns.length} message={emptyMessage} hint={emptyHint} />
          ) : (
            rows.map((row, index) => (
              <tr key={index} className="border-t border-[var(--color-border)] text-sm">
                {row.map((cell, cellIndex) => (
                  <td key={cellIndex} className={tdClass}>
                    {cell}
                  </td>
                ))}
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}

export function PageTitle({
  kicker,
  title,
  aside,
}: {
  kicker?: string;
  title: string;
  aside?: ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        {kicker ? (
          <p className="text-xs font-semibold tracking-[0.8px] text-[var(--color-text-muted)] uppercase">{kicker}</p>
        ) : null}
        {title ? (
          <h1 className="font-[family-name:var(--font-serif)] text-2xl leading-8 font-bold text-[var(--color-brand-primary)]">
            {title}
          </h1>
        ) : null}
      </div>
      {aside}
    </div>
  );
}

export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <section className={`rounded-[var(--radius-md)] border border-[var(--color-border)] bg-white p-6 shadow-[var(--shadow-card)] ${className}`}>
      {children}
    </section>
  );
}

export function Stat({
  label,
  value,
  hint,
  loading = false,
}: {
  label: string;
  value: string;
  hint?: string;
  /** Chỉ shimmer đúng số đang chờ API. Nhãn và hint luôn hiện. */
  loading?: boolean;
}) {
  return (
    <article className="rounded-[var(--radius-md)] border border-[var(--color-border)] bg-white p-5 shadow-[var(--shadow-card)]">
      <p className="text-sm leading-5 text-[var(--color-text-muted)]">{label}</p>
      {loading ? (
        <span className="mt-2 block h-8" role="status" aria-label={`${label}: đang tải`}>
          <SkeletonBar preset="bar" className="h-8 w-14" />
        </span>
      ) : (
        <p className="mt-2 font-[family-name:var(--font-serif)] text-[32px] leading-none font-bold text-[var(--color-text-strong)]">
          {value}
        </p>
      )}
      {hint ? <p className="mt-2 text-sm text-[var(--color-text-body)]">{hint}</p> : null}
    </article>
  );
}
