import type { ReactNode } from "react";
import type { LineItem } from "../../api/quotations";
import { QaRndExpandableTableShell } from "./QaRndExpandableTableShell";
import { QA_RND_SUMMARY_COLUMNS } from "./qaRndSummaryColumns";

type TechLineItemsTableProps = {
  lines: LineItem[];
  expanded: Set<number>;
  onToggleLine: (lineNumber: number) => void;
  /** Ô header đầu bảng (nút in). */
  expandHeader?: ReactNode;
  /** Thân dòng khi mở rộng: Form QA và Form R&D của SKU đó. */
  renderExpand: (line: LineItem, lineIndex: number) => ReactNode;
};

/**
 * Bảng SKU duy nhất của tab Kỹ thuật (QA + R&D dùng chung các cột tóm tắt). Mở một dòng hiện cả hai form;
 * hàng có `data-testid="qa-line-{n}"`.
 */
export function TechLineItemsTable({ lines, expanded, onToggleLine, expandHeader, renderExpand }: TechLineItemsTableProps) {
  return (
    <QaRndExpandableTableShell
      lines={lines}
      expanded={expanded}
      onToggleLine={onToggleLine}
      expandHeader={expandHeader}
      summaryColumns={QA_RND_SUMMARY_COLUMNS}
      testIdPrefix="qa"
      stickySummary
      renderExpand={renderExpand}
    />
  );
}
