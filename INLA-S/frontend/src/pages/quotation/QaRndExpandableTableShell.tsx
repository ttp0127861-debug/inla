import { Fragment, type ReactNode } from "react";
import type { LineItem } from "../../api/quotations";
import { CollapseChevron } from "../../components/ui/CollapsibleSection";

export type QaRndSummaryColumn = {
  key: string;
  header: ReactNode;
  headerClassName?: string;
  cell: (line: LineItem, lineIndex: number) => ReactNode;
  cellClassName?: string;
};

type QaRndExpandableTableShellProps = {
  lines: LineItem[];
  expanded: Set<number>;
  onToggleLine: (lineNumber: number) => void;
  summaryColumns: QaRndSummaryColumn[];
  renderExpand: (line: LineItem, lineIndex: number) => ReactNode;
  renderRowActions?: (line: LineItem, lineIndex: number) => ReactNode;
  /** e.g. `data-print-root="qa"` */
  printRoot?: string;
  /** Tiền tố `data-testid` của hàng dòng: `{prefix}-line-{lineNumber}` (SIT). */
  testIdPrefix?: string;
};

const CHEVRON_COL = "w-[3%]";
const INDEX_COL = "w-[3%]";
const ACTIONS_COL = "w-[5.5rem]";

export function QaRndExpandableTableShell({
  lines,
  expanded,
  onToggleLine,
  summaryColumns,
  renderExpand,
  renderRowActions,
  printRoot,
  testIdPrefix,
}: QaRndExpandableTableShellProps) {
  const colSpan = 2 + summaryColumns.length + (renderRowActions ? 1 : 0);

  return (
    <div className="overflow-x-auto" {...(printRoot ? { "data-print-root": printRoot } : {})}>
      <table className="w-full min-w-[640px] table-fixed border-collapse text-sm">
        <colgroup>
          <col className={CHEVRON_COL} />
          <col className={INDEX_COL} />
          {summaryColumns.map((col) => (
            <col key={col.key} />
          ))}
          {renderRowActions ? <col style={{ width: ACTIONS_COL }} /> : null}
        </colgroup>
        <thead>
          <tr className="bg-[#faf7f4] text-left text-xs text-[var(--color-text-muted)]">
            <th className="border border-[var(--color-border)] px-1 py-2" aria-label="Mở rộng" />
            <th className="border border-[var(--color-border)] px-1 py-2 text-center">#</th>
            {summaryColumns.map((col) => (
              <th
                key={col.key}
                className={`border border-[var(--color-border)] px-2 py-2 ${col.headerClassName ?? ""}`}
              >
                {col.header}
              </th>
            ))}
            {renderRowActions ? (
              <th className="border border-[var(--color-border)] px-1 py-2 text-center">In</th>
            ) : null}
          </tr>
        </thead>
        <tbody>
          {lines.map((line, lineIndex) => {
            const open = expanded.has(line.lineNumber);
            return (
              <Fragment key={line.lineNumber}>
                <tr
                  className="bg-white text-[var(--color-text-body)]"
                  data-testid={testIdPrefix ? `${testIdPrefix}-line-${line.lineNumber}` : undefined}
                >
                  <td className="border border-[var(--color-border)] p-0 text-center">
                    <button
                      type="button"
                      className="inline-flex h-9 w-full cursor-pointer items-center justify-center text-[var(--color-text-muted)] hover:bg-[#f9fafb]"
                      onClick={() => onToggleLine(line.lineNumber)}
                      aria-expanded={open}
                      aria-label={open ? `Thu gọn dòng ${line.lineNumber}` : `Mở rộng dòng ${line.lineNumber}`}
                    >
                      <CollapseChevron open={open} />
                    </button>
                  </td>
                  <td className="border border-[var(--color-border)] px-1 py-2 text-center text-xs tabular-nums">
                    {line.lineNumber}
                  </td>
                  {summaryColumns.map((col) => (
                    <td
                      key={col.key}
                      className={`border border-[var(--color-border)] px-2 py-2 text-xs ${col.cellClassName ?? ""}`}
                    >
                      {col.cell(line, lineIndex)}
                    </td>
                  ))}
                  {renderRowActions ? (
                    <td className="border border-[var(--color-border)] px-1 py-1 text-center align-middle">
                      {renderRowActions(line, lineIndex)}
                    </td>
                  ) : null}
                </tr>
                {open ? (
                  <tr className="bg-[#fcfcfc]">
                    <td colSpan={colSpan} className="overflow-visible border border-[var(--color-border)] px-3 py-3">
                      {renderExpand(line, lineIndex)}
                    </td>
                  </tr>
                ) : null}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}