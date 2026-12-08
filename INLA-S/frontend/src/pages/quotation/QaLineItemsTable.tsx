import type { ReactNode } from "react";
import type { LineItem } from "../../api/quotations";
import type { QaLinePayload } from "../../lib/qaRndLineData";
import { QaRndExpandableTableShell, type QaRndSummaryColumn } from "./QaRndExpandableTableShell";
import { BM02_FIELD_META } from "../../lib/bm02FieldMeta";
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
    // Mô tả sản phẩm của form Sales (BM02), ngay sau Tên SP. Bỏ cột Bục / Nén (user 2026-12-08).
    {
      key: "boxCategory",
      header: BM02_FIELD_META.boxCategory?.label ?? "Loại thùng",
      cell: (line) => <span className="line-clamp-2">{truncateSummary(line.boxCategory?.trim() || "—", 40)}</span>,
    },
    {
      key: "boxStyle",
      header: BM02_FIELD_META.boxStyle?.label ?? "Kiểu dáng thùng",
      cell: (line) => <span className="line-clamp-2">{truncateSummary(line.boxStyle?.trim() || "—", 40)}</span>,
    },
    {
      key: "flute",
      header: "Sóng",
      cell: (line) => line.fluteType?.trim() || "—",
    },
  ];

  return (
    <QaRndExpandableTableShell
      lines={lines}
      expanded={expanded}
      onToggleLine={onToggleLine}
      summaryColumns={columns}
      printRoot={printRoot}
      testIdPrefix="qa"
      stickySummary
      renderRowActions={renderRowActions}
      renderExpand={(line, lineIndex) => {
        const row = rows.find((r) => r.lineNumber === line.lineNumber);
        if (!row) return null;
        return renderExpand(line, row, lineIndex);
      }}
    />
  );
}