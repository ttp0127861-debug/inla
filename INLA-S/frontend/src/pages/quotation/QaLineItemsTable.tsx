import type { ReactNode } from "react";
import type { LineItem } from "../../api/quotations";
import type { QaLinePayload } from "../../lib/qaRndLineData";
import { QaRndExpandableTableShell, type QaRndSummaryColumn } from "./QaRndExpandableTableShell";
import { truncateSummary } from "./quoteQaHelpers";

type QaLineItemsTableProps = {
  lines: LineItem[];
  rows: QaLinePayload[];
  expanded: Set<number>;
  onToggleLine: (lineNumber: number) => void;
  renderExpand: (line: LineItem, row: QaLinePayload, lineIndex: number) => ReactNode;
  renderRowActions?: (line: LineItem, lineIndex: number) => ReactNode;
  printRoot?: string;
};

export function QaLineItemsTable({
  lines,
  rows,
  expanded,
  onToggleLine,
  renderExpand,
  renderRowActions,
  printRoot = "qa",
}: QaLineItemsTableProps) {
  const columns: QaRndSummaryColumn[] = [
    {
      key: "fg",
      header: "FGCODE",
      cell: (line) => <span className="font-medium">{line.fgCode?.trim() || "—"}</span>,
    },
    {
      key: "name",
      header: "Tên SP",
      cell: (line) => <span className="line-clamp-2">{line.itemName?.trim() || "—"}</span>,
    },
    {
      key: "flute",
      header: "Sóng",
      cell: (line) => line.fluteType?.trim() || "—",
    },
    {
      key: "burst",
      header: "Bục",
      cell: (line) => {
        const row = rows.find((r) => r.lineNumber === line.lineNumber);
        return truncateSummary(row?.burstStandard || row?.runBurstStandard || "—", 16);
      },
    },
    {
      key: "compression",
      header: "Nén",
      cell: (line) => {
        const row = rows.find((r) => r.lineNumber === line.lineNumber);
        return truncateSummary(row?.compressionStandard || row?.runCompressionStandard || "—", 16);
      },
    },
  ];

  return (
    <QaRndExpandableTableShell
      lines={lines}
      expanded={expanded}
      onToggleLine={onToggleLine}
      summaryColumns={columns}
      printRoot={printRoot}
      renderRowActions={renderRowActions}
      renderExpand={(line, lineIndex) => {
        const row = rows.find((r) => r.lineNumber === line.lineNumber);
        if (!row) return null;
        return renderExpand(line, row, lineIndex);
      }}
    />
  );
}