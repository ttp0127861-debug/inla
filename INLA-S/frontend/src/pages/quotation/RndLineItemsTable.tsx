import type { ReactNode } from "react";
import type { LineItem } from "../../api/quotations";
import { QA_RND_SUMMARY_COLUMNS } from "./qaRndSummaryColumns";
import { QaRndExpandableTableShell } from "./QaRndExpandableTableShell";

type RndLineItemsTableProps = {
  lines: LineItem[];
  expanded: Set<number>;
  onToggleLine: (lineNumber: number) => void;
  /** Ô header đầu bảng (nút in). */
  expandHeader?: ReactNode;
  renderExpand: (line: LineItem, lineIndex: number) => ReactNode;
};

/** Bảng SKU của khối Form R&D (tab Kỹ thuật); hàng có `data-testid="rnd-line-{n}"`. */
export function RndLineItemsTable({ lines, expanded, onToggleLine, expandHeader, renderExpand }: RndLineItemsTableProps) {
  return (
    <QaRndExpandableTableShell
      lines={lines}
      expanded={expanded}
      onToggleLine={onToggleLine}
      expandHeader={expandHeader}
      summaryColumns={QA_RND_SUMMARY_COLUMNS}
      testIdPrefix="rnd"
      stickySummary
      renderExpand={renderExpand}
    />
  );
}
