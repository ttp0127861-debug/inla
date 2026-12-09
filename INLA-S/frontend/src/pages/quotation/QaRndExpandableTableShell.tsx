import { Fragment, type CSSProperties, type ReactNode } from "react";
import type { LineItem } from "../../api/quotations";
import { CollapseChevron } from "../../components/ui/CollapsibleSection";
import { SkeletonBar } from "../../components/ui/Skeleton";
import { skuStackTopPx } from "../../lib/skuStickyStack";
import { useSkuStickyStack } from "./useSkuStickyStack";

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
  /** Tiêu đề cột thao tác cuối hàng (chỉ khi có `renderRowActions`). */
  rowActionsHeader?: ReactNode;
  /** Độ rộng cột thao tác (giá trị CSS, ví dụ `"2.75rem"`); bỏ trống thì giữ như cũ. */
  rowActionsWidth?: string;
  /** Nội dung ô header đầu bảng (cột mở rộng), ví dụ nút in; bỏ trống thì ô rỗng như cũ. */
  expandHeader?: ReactNode;
  /** Tiền tố `data-testid` của hàng dòng: `{prefix}-line-{lineNumber}` (SIT). */
  testIdPrefix?: string;
  /**
   * Như bảng Sales: header bảng và hàng tóm tắt SKU dính khi cuộn trang, SKU đang xem tô nền `--color-sku-active`.
   * Bật ở tab QA / R&D; tắt ở bảng Tổng hợp.
   */
  stickySummary?: boolean;
  /**
   * Đang tải: header bảng (chữ tĩnh) hiện ngay, thân bảng là `loadingRows` hàng shimmer —
   * chỉ ô lấy từ API mới shimmer. Bỏ qua `lines`.
   */
  loadingRows?: number;
};

const CHEVRON_COL = "w-[3%]";
const INDEX_COL = "w-[3%]";
const ACTIONS_COL = "w-[5.5rem]";
const CELL_BORDER = "border-b border-r border-[var(--color-border)]";
const HEAD_BG = "#faf7f4";
const ROW_BG = "#ffffff";
/** SKU đang xem — biến CSS chung với bảng Sales (`styles/tokens.css`). */
const ACTIVE_BG = "var(--color-sku-active)";
const THEAD_Z = 26;
const SUMMARY_Z_BASE = 24;
const STICKY_Z_CAP = 90;
const PINNED_SHADOW = "shadow-[0_4px_12px_rgba(15,23,42,0.12)] motion-reduce:shadow-[0_1px_0_rgba(15,23,42,0.08)]";

export function QaRndExpandableTableShell({
  lines,
  expanded,
  onToggleLine,
  summaryColumns,
  renderExpand,
  renderRowActions,
  rowActionsHeader,
  rowActionsWidth,
  expandHeader,
  testIdPrefix,
  stickySummary = false,
  loadingRows,
}: QaRndExpandableTableShellProps) {
  const colSpan = 2 + summaryColumns.length + (renderRowActions ? 1 : 0);
  const { containerRef, theadRef, ...sticky } = useSkuStickyStack(
    lines.map((l) => l.lineNumber),
    expanded,
    stickySummary,
  );
  const stickyOn = stickySummary && sticky.theadPx > 0;
  const pinned = new Set(sticky.pinned);

  const headStyle: CSSProperties | undefined = stickyOn
    ? { position: "sticky", top: sticky.cssStickyTopPx, zIndex: THEAD_Z, background: HEAD_BG, backgroundClip: "padding-box" }
    : undefined;
  const headCell = (extra: string) => `border-t ${CELL_BORDER} ${extra}`;

  return (
    <div ref={containerRef} className={stickySummary ? "sku-sticky-scroll" : "overflow-x-auto"}>
      <table className="w-full min-w-[640px] table-fixed border-separate border-spacing-0 text-sm">
        <colgroup>
          <col className={expandHeader ? "w-11" : CHEVRON_COL} />
          <col className={INDEX_COL} />
          {summaryColumns.map((col) => (
            <col key={col.key} />
          ))}
          {renderRowActions ? <col style={{ width: rowActionsWidth ?? ACTIONS_COL }} /> : null}
        </colgroup>
        <thead ref={theadRef}>
          <tr className="bg-[#faf7f4] text-left text-xs text-[var(--color-text-muted)]">
            <th className={headCell("border-l px-1 py-1 text-center")} style={headStyle} aria-label={expandHeader ? undefined : "Mở rộng"}>
              {expandHeader}
            </th>
            <th className={headCell("px-1 py-2 text-center")} style={headStyle}>
              #
            </th>
            {summaryColumns.map((col) => (
              <th key={col.key} className={headCell(`px-2 py-2 ${col.headerClassName ?? ""}`)} style={headStyle}>
                {col.header}
              </th>
            ))}
            {renderRowActions ? (
              <th className={headCell("px-1 py-2 text-center")} style={headStyle}>
                {rowActionsHeader}
              </th>
            ) : null}
          </tr>
        </thead>
        <tbody>
          {loadingRows != null
            ? Array.from({ length: loadingRows }, (_, i) => (
                <tr key={i} className="bg-white" data-testid={testIdPrefix ? `${testIdPrefix}-line-loading-${i}` : undefined}>
                  <td className={`border-l ${CELL_BORDER} px-1 py-2.5`}>
                    <SkeletonBar className="mx-auto h-3 w-3" />
                  </td>
                  <td className={`${CELL_BORDER} px-1 py-2.5`}>
                    <SkeletonBar className="mx-auto h-3 w-3" />
                  </td>
                  {summaryColumns.map((col) => (
                    <td key={col.key} className={`${CELL_BORDER} px-2 py-2.5`}>
                      <SkeletonBar className="h-3 w-3/4" />
                    </td>
                  ))}
                  {renderRowActions ? (
                    <td className={`${CELL_BORDER} px-1 py-2.5`}>
                      <SkeletonBar className="mx-auto h-4 w-4 rounded-full" />
                    </td>
                  ) : null}
                </tr>
              ))
            : null}
          {(loadingRows != null ? [] : lines).map((line, lineIndex) => {
            const open = expanded.has(line.lineNumber);
            const active = stickySummary && sticky.activeIndex === lineIndex;
            const frozen = stickyOn && lineIndex < sticky.frozenCount;
            const isPinned = frozen && pinned.has(lineIndex);
            const background = active ? ACTIVE_BG : ROW_BG;
            const cellStyle: CSSProperties | undefined = frozen
              ? {
                  position: "sticky",
                  top: skuStackTopPx(sticky.cssStickyTopPx, sticky.theadPx, sticky.summaryHeights, lineIndex),
                  zIndex: Math.min(SUMMARY_Z_BASE + lineIndex * 4, STICKY_Z_CAP),
                  background,
                  backgroundClip: "padding-box",
                }
              : active
                ? { background }
                : undefined;
            const cell = (extra: string) =>
              `${CELL_BORDER} ${isPinned ? PINNED_SHADOW : ""} transition-[background-color,box-shadow] duration-[180ms] ease-out motion-reduce:transition-none ${extra}`;
            return (
              <Fragment key={line.lineNumber}>
                <tr
                  ref={sticky.setSummaryRef(lineIndex)}
                  className="bg-white text-[var(--color-text-body)]"
                  data-testid={testIdPrefix ? `${testIdPrefix}-line-${line.lineNumber}` : undefined}
                  data-active={active || undefined}
                  data-pinned={isPinned || undefined}
                >
                  <td className={cell("border-l p-0 text-center")} style={cellStyle}>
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
                  <td className={cell("px-1 py-2 text-center text-xs tabular-nums")} style={cellStyle}>
                    {line.lineNumber}
                  </td>
                  {summaryColumns.map((col) => (
                    <td key={col.key} className={cell(`px-2 py-2 text-xs ${col.cellClassName ?? ""}`)} style={cellStyle}>
                      {col.cell(line, lineIndex)}
                    </td>
                  ))}
                  {renderRowActions ? (
                    <td className={cell("px-1 py-1 text-center align-middle")} style={cellStyle}>
                      {renderRowActions(line, lineIndex)}
                    </td>
                  ) : null}
                </tr>
                {open ? (
                  <tr ref={sticky.setDetailRef(line.lineNumber)} className="bg-[#fcfcfc]">
                    <td colSpan={colSpan} className={`overflow-visible border-l ${CELL_BORDER} px-3 py-3`}>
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
