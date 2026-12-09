import type { ReactNode } from "react";
import type { LineItem } from "../../api/quotations";
import type { QaLinePayload } from "../../lib/qaRndLineData";
import { QaRndExpandableTableShell } from "./QaRndExpandableTableShell";
import { QA_RND_SUMMARY_COLUMNS } from "./qaRndSummaryColumns";

type QaLineItemsTableProps = {
  lines: LineItem[];
  rows: QaLinePayload[];
  expanded: Set<number>;
  onToggleLine: (lineNumber: number) => void;
  /** Ô header đầu bảng (nút in). */
  expandHeader?: ReactNode;
  renderExpand: (line: LineItem, row: QaLinePayload, lineIndex: number) => ReactNode;
};

export function QaLineItemsTable({ lines, rows, expanded, onToggleLine, expandHeader, renderExpand }: QaLineItemsTableProps) {
  return (
    <QaRndExpandableTableShell
      lines={lines}
      expanded={expanded}
      onToggleLine={onToggleLine}
      expandHeader={expandHeader}
      summaryColumns={QA_RND_SUMMARY_COLUMNS}
      testIdPrefix="qa"
      stickySummary
      renderExpand={(line, lineIndex) => {
        const row = rows.find((r) => r.lineNumber === line.lineNumber);
        if (!row) return null;
        return renderExpand(line, row, lineIndex);
      }}
    />
  );
}