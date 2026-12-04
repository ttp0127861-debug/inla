import {
  Fragment,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  type RefObject,
} from "react";
import { createPortal } from "react-dom";
import { CircleIconButton, CollapseChevron } from "../../components/ui/CollapsibleSection";
import { HoverTooltip } from "../../components/ui/HoverTooltip";
import { LoadingFieldGrid, SkeletonBar, StaticIconValueSkeleton } from "../../components/ui/Skeleton";
import {
  type QuotationAttachment,
  type QuotationLineItemSales,
} from "../../api/quotations";
import { CompactFormField } from "../../components/ui/CompactFormField";
import { resolveFieldIcon, type FieldIconKind } from "../../components/ui/fieldIcons";
import { fetchQuotationLineSalesCached, patchQuotationLineSalesAttachments } from "../../lib/quotationLineSalesCache";
import { BM02_BOX_CATEGORY_OPTIONS, boxCategoryDescriptionFor } from "../../lib/bm02BoxCategories";
import {
  formatProductionVolumeWithUnit,
  formatQuantityWithUnit,
  PRODUCTION_VOLUME_UNIT_OPTIONS,
  QUANTITY_UNIT_OPTIONS,
  type ProductionVolumeUnit,
  type QuantityUnit,
} from "../../lib/bm02QuantityUnits";
import { BM02_FIELD_META } from "../../lib/bm02FieldMeta";
import {
  bm02StickyStackAnchor,
  bm02SummaryStickyTopPx,
  quoteCssStickyTopPx,
  quotePageStickyTopPx,
} from "../../lib/bm02StickyTop";
import {
  LAMINATION_NONE,
  LAMINATION_OPTIONS,
  MOISTURE_RESISTANCE_NONE,
  MOISTURE_RESISTANCE_OPTIONS,
  PRINT_COLOR_OPTIONS,
} from "../../lib/bm02ProductionOptions";
import {
  bm02ViewLayerCount,
  emptyBm02LineItemDraft,
  INK_COVERAGE_OPTIONS,
  LAYER_COUNT_OPTIONS,
  mergeLineSalesDetailIntoRow,
  paperStructureValuesForLayer,
  type Bm02LineItemDraft,
  type InkCoverageBand,
  bm02HasDetailOnlyErrors,
  firstInvalidBm02DetailField,
  firstInvalidBm02SummaryStep,
  type Bm02SummaryValidationStep,
} from "../../lib/bm02LineItems";
import { SalesImageUpload } from "./SalesImageUpload";

const inputClass =
  "h-9 w-full min-w-0 rounded border border-[#d1d5db] bg-white px-1.5 text-sm disabled:bg-[#f9fafb] disabled:text-[#6b7280]";
const dimNumericClass =
  "h-8 w-[3rem] max-w-[3rem] min-w-[3rem] rounded border border-[#d1d5db] bg-white px-0.5 text-center text-xs tabular-nums disabled:bg-[#f9fafb] disabled:text-[#6b7280]";
const DIM_PLACEHOLDERS = ["D", "R", "C"] as const;
const errorClass = "border-[#ef4444] bg-[#fef2f2]";
/** Fixed caption block so packaging checkbox labels do not resize columns. */
const PACKAGING_CHECKBOX_CAPTION_CLASS =
  "mt-0.5 block w-[5.75rem] min-h-[2rem] text-center text-[10px] leading-tight text-[var(--color-text-muted)]";
/** Read-only packaging quantity — aligned with inputs but no border/background. */
const PACKAGING_QUANTITY_LABEL_CLASS =
  "mx-auto flex h-9 w-full max-w-[6.5rem] min-w-[6rem] items-center justify-center text-xs text-[var(--color-text-body)]";
const PACKAGING_QUANTITY_LABEL_MUTED_CLASS = `${PACKAGING_QUANTITY_LABEL_CLASS} text-[var(--color-text-muted)]`;
const PRODUCTION_INACTIVE_LABEL_CLASS =
  "mx-auto flex h-9 w-full max-w-full items-center justify-center text-xs text-[var(--color-text-muted)]";
const PRODUCTION_READONLY_VALUE_CLASS =
  "mx-auto flex h-9 w-full max-w-full items-center justify-center text-xs text-[var(--color-text-body)]";
/** table-fixed: colgroup % only (sums to 100%) — no px/% slack, no shrink hack. */
const BM02_MAIN_COL_WIDTHS_VIEW = [
  "3%",
  "3%",
  "9%",
  "18%",
  "9%",
  "8%",
  "12%",
  "12%",
  "7%",
  "7%",
] as const;
const BM02_MAIN_COL_WIDTHS_EDIT = [
  "3%",
  "3%",
  "8%",
  "15%",
  "9%",
  "9%",
  "10%",
  "10%",
  "6%",
  "6%",
  "3%",
] as const;

function bm02MainColWidths(showActions?: boolean): readonly string[] {
  return showActions ? BM02_MAIN_COL_WIDTHS_EDIT : BM02_MAIN_COL_WIDTHS_VIEW;
}

const collapseColW =
  "w-7 min-w-[1.75rem] max-w-[2rem] box-border p-0 text-center align-middle";
const idxColW =
  "w-8 min-w-[2rem] max-w-[2.25rem] box-border p-0 text-center align-middle text-xs tabular-nums font-medium leading-none";
const collapseCol = collapseColW;
const idxCol = idxColW;
const actionsCol = "w-8 min-w-[2rem] max-w-[2.5rem] box-border p-0 text-center align-middle";
const fgCell = "min-w-0 overflow-hidden";
const nameCell = "min-w-0 overflow-hidden";
const narrowCell = "min-w-0";
const dimColMin = "min-w-[11rem]";
const BM02_SUMMARY_TABLE_MIN_W = { edit: "80rem", view: "72rem" } as const;
const PRODUCTION_COL_MIN_REM = 4.5;
const PRODUCTION_COL_DEFAULT_REM: readonly number[] = [5.5, 7.5, 8.5, 6.5, 8.5, 10, 9, 10];
const MAIN_COL_COUNT_EDIT = 10;
const MAIN_COL_COUNT_VIEW = 10;

function bm02MainColumnCount(showActions?: boolean): number {
  return showActions ? MAIN_COL_COUNT_EDIT : MAIN_COL_COUNT_VIEW;
}
const inlineFieldShellBase =
  "flex h-9 min-w-0 items-center rounded border border-[#d1d5db] bg-white px-0";
const inlineFieldInputClass =
  "min-w-0 flex-1 border-0 bg-transparent pl-1.5 pr-0 text-xs outline-none placeholder:text-[#9ca3af] disabled:bg-transparent disabled:text-[#6b7280]";
const selectClass =
  "h-9 w-full min-w-0 cursor-pointer rounded border border-[#d1d5db] bg-white px-1.5 text-xs outline-none hover:border-[#9ca3af] focus:border-[var(--color-action-primary)] disabled:bg-[#f9fafb] disabled:text-[#6b7280]";
const SKELETON_ROW_COUNT = 4;
/** Chiều cao cố định một hàng summary (input h-9) — dùng stack sticky */
const SUMMARY_ROW_H = 40;
const THEAD_Z = 26;

function clampBm02StickyZ(zIndex: number): number {
  return Math.min(zIndex, BM02_STICKY_Z_CAP);
}
/** Viền đáy SKU — `border-separate` không vẽ `border-b` trên `<tr>`. */
const SKU_BLOCK_END_CLASS = "border-b-2 border-b-[var(--color-border)]";
const PRODUCTION_CELL_CLASS = "text-center align-middle";

const SUMMARY_STICKY_TRANSITION =
  "bm02-summary-sticky transition-[box-shadow,border-color,background-color] duration-[180ms] ease-out motion-reduce:transition-none";
/** Active SKU summary — same surface as combobox/history selected row. */
const SUMMARY_ACTIVE_HIGHLIGHT = "bg-[#eff6ff]";
const BM02_COLLAPSED_DETAIL_INVALID_TOOLTIP = "Bạn cần điền đủ chi tiết báo giá của SKU!";
const BM02_CHEVRON_DETAIL_INVALID_CLASS =
  "shadow-[inset_0_0_0_1px_#ef4444] bg-[#fef2f2]";

/** Summary đủ; detail còn lỗi (mọi lúc edit). */
function bm02SummaryDetailIncomplete(row: Bm02LineItemDraft, disabled?: boolean): boolean {
  if (disabled) return false;
  return firstInvalidBm02SummaryStep(row) === null && bm02HasDetailOnlyErrors(row);
}

/** Chevron đỏ: chỉ khi dòng thu gọn. */
function bm02ShowCollapsedDetailHint(row: Bm02LineItemDraft, disabled?: boolean, isOpen?: boolean): boolean {
  if (disabled || isOpen) return false;
  return bm02SummaryDetailIncomplete(row, disabled);
}
const SUMMARY_ROW_BG = "bg-white";
const BM02_PIN_COL_EDGE =
  "border-r border-[var(--color-border)] shadow-[2px_0_6px_-4px_rgba(15,23,42,0.14)]";
const BM02_CHEVRON_PARALLAX_CLASS = "bm02-chevron-parallax";
const CHEVRON_PARALLAX_SCROLL_RIGHT = 0.52;
const CHEVRON_PARALLAX_SCROLL_LEFT = 0.34;
/** Luôn dưới `[data-quote-sticky-tabs]` (z 200) — stack nhiều SKU không được vượt tab bar. */
const BM02_STICKY_Z_CAP = 90;
const HEAD_PIN_Z = 28;
/** Trên detail panel (z 0), dưới thead — tránh chữ detail lộ qua ô sticky. */
const SUMMARY_STICKY_Z_BASE = 24;
/** Matches `.bm02-hscroll-proxy` height in index.css — reserved on shell, not over table rows */
const BM02_HSCROLL_PROXY_HEIGHT_PX = 16;

type Bm02PinLefts = { num: number; fg: number; name: number };

const BM02_PIN_LEFT_FALLBACK: Bm02PinLefts = { num: 0, fg: 36, name: 108 };

function summaryStickyStyle(
  stackTopPx: number,
  stackIndex: number,
  background = "#ffffff",
  pinLeftPx?: number,
  pinColIndex?: number,
): CSSProperties {
  const zIndex =
    pinLeftPx != null
      ? SUMMARY_STICKY_Z_BASE + stackIndex * 4 + (pinColIndex ?? 0)
      : SUMMARY_STICKY_Z_BASE + stackIndex * 4;
  const style: CSSProperties = {
    position: "sticky",
    top: stackTopPx,
    zIndex: clampBm02StickyZ(zIndex),
    background,
    backgroundClip: "padding-box",
  };
  if (pinLeftPx != null) style.left = pinLeftPx;
  return style;
}

function pinColumnOnlyStyle(leftPx: number, background: string, pinColIndex: number): CSSProperties {
  return {
    position: "sticky",
    left: leftPx,
    zIndex: clampBm02StickyZ(SUMMARY_STICKY_Z_BASE - 8 + pinColIndex),
    background,
    backgroundClip: "padding-box",
  };
}

function headPinThStyle(leftPx: number, pinColIndex: number, pageStickyTopPx: number): CSSProperties {
  return {
    position: "sticky",
    top: pageStickyTopPx,
    left: leftPx,
    zIndex: clampBm02StickyZ(HEAD_PIN_Z + pinColIndex),
    background: "#faf7f4",
    backgroundClip: "padding-box",
  };
}

function mainHeadThStyle(pageStickyTopPx: number, zIndex = THEAD_Z): CSSProperties {
  return { position: "sticky", top: pageStickyTopPx, zIndex: clampBm02StickyZ(zIndex) };
}

function updateChevronParallax(container: HTMLDivElement, lastScrollLeftRef: { current: number }) {
  const scrollLeft = container.scrollLeft;
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (reducedMotion) {
    container.style.setProperty("--bm02-chevron-parallax", "0px");
    lastScrollLeftRef.current = scrollLeft;
    return;
  }
  const dir = scrollLeft >= lastScrollLeftRef.current ? "right" : "left";
  lastScrollLeftRef.current = scrollLeft;
  const factor = dir === "right" ? CHEVRON_PARALLAX_SCROLL_RIGHT : CHEVRON_PARALLAX_SCROLL_LEFT;
  container.style.setProperty("--bm02-chevron-parallax", `${scrollLeft * factor}px`);
}

function useBm02PinColumnLefts(theadRef: RefObject<HTMLTableSectionElement | null>): Bm02PinLefts {
  const [pinLefts, setPinLefts] = useState<Bm02PinLefts>(BM02_PIN_LEFT_FALLBACK);

  useEffect(() => {
    const thead = theadRef.current;
    if (!thead) return;
    const measure = () => {
      const cells = thead.querySelectorAll<HTMLElement>("tr:first-child > th");
      if (cells.length < 4) return;
      const numW = cells[1].offsetWidth;
      const fgW = cells[2].offsetWidth;
      setPinLefts({ num: 0, fg: numW, name: numW + fgW });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(thead);
    return () => ro.disconnect();
  }, [theadRef]);

  return pinLefts;
}

function pinnedSurfaceClass(pinned: boolean): string {
  return pinned
    ? "border-b border-[var(--color-border)] shadow-[0_4px_12px_rgba(15,23,42,0.12)] motion-reduce:shadow-[0_1px_0_rgba(15,23,42,0.08)]"
    : "";
}

function useBm02TheadHeight(theadRef: RefObject<HTMLTableSectionElement | null>) {
  const [theadPx, setTheadPx] = useState(0);

  useEffect(() => {
    const thead = theadRef.current;
    if (!thead) return;
    const measure = () => setTheadPx(Math.ceil(thead.getBoundingClientRect().height));
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(thead);
    return () => ro.disconnect();
  }, [theadRef]);

  return theadPx;
}

function summaryRowHeightAt(heights: number[], index: number): number {
  return heights[index] ?? SUMMARY_ROW_H;
}

/**
 * Hai tọa độ của đáy tab khi tab đã dính sát header.
 * `viewportPx` so với `getBoundingClientRect` (neo freeze).
 * `cssPx` là `top` sticky trong scrollport `main`: chiều cao tab + `top` âm của tab
 * (`-top-8` hủy `py-8`). Không đưa tọa độ viewport vào CSS `top`.
 */
function useQuotePageStickyTops(enabled: boolean): { viewportPx: number; cssPx: number } {
  const [tops, setTops] = useState({ viewportPx: 0, cssPx: 0 });
  // Tắt đo → về 0 ngay trong render (thay cho setState trong effect).
  const [measuredWhen, setMeasuredWhen] = useState(enabled);
  if (measuredWhen !== enabled) {
    setMeasuredWhen(enabled);
    if (!enabled) setTops({ viewportPx: 0, cssPx: 0 });
  }
  useEffect(() => {
    if (!enabled) return;
    const measure = () => {
      const tabBar = document.querySelector<HTMLElement>("[data-quote-sticky-tabs]");
      const main = tabBar?.closest("main");
      const mainTop = main ? main.getBoundingClientRect().top : 0;
      const tabH = tabBar ? tabBar.getBoundingClientRect().height : 0;
      const parsedTop = tabBar ? Number.parseFloat(getComputedStyle(tabBar).top) : 0;
      const viewportPx = quotePageStickyTopPx(mainTop, tabH);
      const cssPx = quoteCssStickyTopPx(tabH, Number.isFinite(parsedTop) ? parsedTop : 0);
      setTops((prev) => (prev.viewportPx === viewportPx && prev.cssPx === cssPx ? prev : { viewportPx, cssPx }));
    };
    measure();
    const tabBar = document.querySelector<HTMLElement>("[data-quote-sticky-tabs]");
    const header = document.querySelector<HTMLElement>("header");
    const ro = new ResizeObserver(measure);
    if (tabBar) ro.observe(tabBar);
    if (header) ro.observe(header);
    window.addEventListener("resize", measure);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [enabled]);
  return tops;
}

function stackTopForSummary(
  stickyTopPx: number,
  theadPx: number,
  heights: number[],
  index: number,
  chromeBelowHeadPx = 0,
): number {
  const prior: number[] = [];
  for (let i = 0; i < index; i += 1) prior.push(summaryRowHeightAt(heights, i));
  return bm02SummaryStickyTopPx(stickyTopPx, theadPx, chromeBelowHeadPx, prior);
}

/** Visible slice of the table intersecting the browser viewport (page scroll, no inner vertical scroll). */
function bm02ViewportClip(container: HTMLDivElement) {
  const c = container.getBoundingClientRect();
  const top = Math.max(c.top, 0);
  const bottom = Math.min(c.bottom, window.innerHeight);
  return { top, bottom, height: Math.max(0, bottom - top) };
}

function bm02HorizontalScrollMetrics(scrollport: HTMLDivElement) {
  return { clientW: scrollport.clientWidth, scrollW: scrollport.scrollWidth };
}

function recomputeBm02ScrollState(
  container: HTMLDivElement,
  rows: Bm02LineItemDraft[],
  expanded: Set<number>,
  theadPx: number,
  chromeBelowHeadPx: number,
  pageStickyTopPx: number,
  summaryHeights: number[],
  summaryEls: (HTMLTableRowElement | null)[],
  detailEls: Map<number, HTMLElement>,
): { frozenCount: number; activeIndex: number; pinnedKey: string } {
  if (theadPx <= 0) return { frozenCount: 0, activeIndex: -1, pinnedKey: "" };

  const containerTop = container.getBoundingClientRect().top;
  const containerBottom = bm02ViewportClip(container).bottom;
  const stackAnchor = bm02StickyStackAnchor(containerTop, pageStickyTopPx);
  let stackBottom = stackAnchor + theadPx + chromeBelowHeadPx;
  let frozenCount = 0;

  for (let i = 0; i < rows.length; i += 1) {
    const summaryEl = summaryEls[i];
    if (!summaryEl) break;
    if (summaryEl.getBoundingClientRect().top > stackBottom + 1.5) break;
    frozenCount = i + 1;
    stackBottom += summaryRowHeightAt(summaryHeights, i);
  }

  const contentTop = stackBottom;
  let activeIndex = -1;
  for (let i = 0; i < rows.length; i += 1) {
    const lineNumber = rows[i].lineNumber;
    if (!expanded.has(lineNumber)) continue;
    const detailEl = detailEls.get(lineNumber);
    if (!detailEl) continue;
    const rect = detailEl.getBoundingClientRect();
    if (rect.bottom <= contentTop + 2) continue;
    if (rect.top >= containerBottom) continue;
    const entered = rect.top <= contentTop + 20;
    const spansContentLine = rect.top <= contentTop && rect.bottom > contentTop;
    if (entered || spansContentLine) {
      activeIndex = i;
      break;
    }
  }

  // Dòng tóm tắt đang dính đúng vị trí sticky (đo DOM ở đây, không đo trong render).
  const pinned: number[] = [];
  for (let i = 0; i < frozenCount; i += 1) {
    const summaryTop = summaryEls[i]?.getBoundingClientRect().top ?? 0;
    const stackViewportPx = stackTopForSummary(pageStickyTopPx, theadPx, summaryHeights, i, chromeBelowHeadPx);
    if (Math.abs(summaryTop - stackViewportPx) < 2) pinned.push(i);
  }

  return { frozenCount, activeIndex, pinnedKey: pinned.join(",") };
}

type LineSalesLoadState = "idle" | "loading" | "loaded" | "error";

type Props = {
  rows: Bm02LineItemDraft[];
  quotationCode?: string | null;
  attachmentCycleId?: string;
  /** Override GET `.../line-items/{n}/sales` (default: `getQuotationLineItemSales(quotationCode, n)`). */
  loadLineSalesDetail?: (lineNumber: number) => Promise<QuotationLineItemSales>;
};

function DetailValueSkeleton({ className = "" }: { className?: string }) {
  return <SkeletonBar preset="barWide" className={`mx-auto h-9 max-w-[10rem] ${className}`} aria-hidden />;
}

function Th({
  children,
  className = "",
  tip,
  center = true,
  style,
}: {
  children: ReactNode;
  className?: string;
  tip?: string;
  center?: boolean;
  style?: CSSProperties;
}) {
  return (
    <th
      className={`border-b px-1 py-2 align-bottom whitespace-normal ${center ? "text-center" : ""} ${className}`}
      style={style}
    >
      {tip ? (
        <HoverTooltip title={tip}>
          <span className="inline-flex justify-center">{children}</span>
        </HoverTooltip>
      ) : (
        children
      )}
    </th>
  );
}

function Bm02MainTableColGroup({ showActions }: { showActions?: boolean }) {
  const widths = bm02MainColWidths(showActions);
  return (
    <colgroup>
      {widths.map((width, index) => (
        <col key={index} style={{ width }} />
      ))}
    </colgroup>
  );
}

function TableMainHead({
  showActions,
  showRequiredInHeader,
  theadRef,
  pinLefts,
  pageStickyTopPx,
}: {
  showActions?: boolean;
  /** When false, main headers omit required asterisks (view-only). Default: true when `showActions`. */
  showRequiredInHeader?: boolean;
  theadRef?: RefObject<HTMLTableSectionElement | null>;
  pinLefts: Bm02PinLefts;
  pageStickyTopPx: number;
}) {
  const markRequired = showRequiredInHeader ?? Boolean(showActions);
  const req = (label: string) => (markRequired ? `${label} *` : label);
  const headCell = "bg-[#faf7f4] shadow-[0_1px_0_0_var(--color-border)]";
  const headSticky = mainHeadThStyle(pageStickyTopPx);
  const pinClass = (last = false) => (last ? BM02_PIN_COL_EDGE : "");

  return (
    <thead
      ref={theadRef}
      className="bg-[#faf7f4] font-semibold text-[var(--color-text-muted)]"
    >
      <tr>
        <th
          className={`border-b ${headCell} ${collapseColW} ${BM02_CHEVRON_PARALLAX_CLASS}`}
          style={headSticky}
          aria-label="Mở rộng dòng"
        />
        <th
          className={`border-b ${idxColW} ${pinClass()}`}
          style={headPinThStyle(pinLefts.num, 0, pageStickyTopPx)}
        >
          #
        </th>
        <Th
          className={`min-w-0 whitespace-nowrap ${pinClass()}`}
          style={headPinThStyle(pinLefts.fg, 1, pageStickyTopPx)}
        >
          Mã thùng
        </Th>
        <Th
          className={`min-w-0 whitespace-nowrap ${pinClass(true)}`}
          style={headPinThStyle(pinLefts.name, 2, pageStickyTopPx)}
        >
          {req("Tên sản phẩm")}
        </Th>
        <Th className={`min-w-0 whitespace-nowrap ${headCell}`} style={headSticky}>
          {req("Số lượng")}
        </Th>
        <Th className={`min-w-0 whitespace-nowrap ${headCell}`} style={headSticky}>
          {req("Sản lượng")}
        </Th>
        <Th className={`min-w-0 whitespace-nowrap ${headCell}`} style={headSticky}>
          Lọt lòng (mm)
        </Th>
        <Th
          className={`min-w-0 whitespace-nowrap ${headCell}`}
          style={headSticky}
          tip="Nhập ít nhất 2 trong 3 chiều D×R×C"
        >
          {req("Phủ bì (mm)")}
        </Th>
        <Th className={`min-w-0 whitespace-nowrap ${headCell}`} style={headSticky}>
          {req("Lớp")}
        </Th>
        <Th className={`min-w-0 whitespace-nowrap ${headCell}`} style={headSticky}>
          {req("Sóng")}
        </Th>
        {showActions ? (
          <th
            className={`border-b align-middle ${headCell} ${actionsCol}`}
            style={headSticky}
            aria-label="Thao tác"
          />
        ) : null}
      </tr>
    </thead>
  );
}

function SkeletonBody({ colCount, rowCount = SKELETON_ROW_COUNT }: { colCount: number; rowCount?: number }) {
  return (
    <tbody>
      {Array.from({ length: rowCount }, (_, rowIndex) => (
        <tr key={rowIndex} className="border-b border-[var(--color-border)]">
          {Array.from({ length: colCount }, (__, colIndex) => (
            <td
              key={colIndex}
              className={
                colIndex === 0
                  ? `py-2 ${collapseCol}`
                  : colIndex === 1
                    ? `py-2 ${idxCol}`
                    : "px-1 py-2"
              }
            >
              {colIndex === 0 ? (
                <span
                  className="mx-auto inline-flex h-8 w-7 items-center justify-center p-0 text-[var(--color-text-muted)]"
                  aria-hidden
                >
                  <CollapseChevron open={false} />
                </span>
              ) : colIndex === 1 ? (
                <SkeletonBar preset="bar" className="mx-auto h-7 w-5" />
              ) : (
                <SkeletonBar preset="bar" className="h-7 w-full min-w-0" />
              )}
            </td>
          ))}
        </tr>
      ))}
    </tbody>
  );
}

export function Bm02LineItemsSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Đang tải chi tiết báo giá">
      <div>
        <div
          className="bm02-table-scroll relative isolate w-full min-w-0 max-w-full rounded border border-[var(--color-border)]"
          aria-label="Bảng quy cách sản phẩm"
        >
          <table className="w-full table-fixed border-separate border-spacing-0 text-left text-xs">
            <Bm02MainTableColGroup />
            <TableMainHead pinLefts={BM02_PIN_LEFT_FALLBACK} pageStickyTopPx={0} />
            <SkeletonBody colCount={MAIN_COL_COUNT_VIEW} />
          </table>
        </div>
      </div>
    </div>
  );
}

function formatDimDisplay(length: string, width: string, height: string): string {
  const parts = [length, width, height].map((v) => v.trim()).filter(Boolean);
  if (parts.length === 0) return "—";
  return parts.join("×");
}

function DimTripleInput({
  length,
  width,
  height,
  lengthKey,
  widthKey,
  heightKey,
  index,
  disabled,
  showError,
  dimKind,
  freeInput,
  onPatch,
  onFieldBlur,
}: {
  length: string;
  width: string;
  height: string;
  lengthKey: keyof Bm02LineItemDraft;
  widthKey: keyof Bm02LineItemDraft;
  heightKey: keyof Bm02LineItemDraft;
  index: number;
  disabled?: boolean;
  showError?: boolean;
  dimKind: "inner" | "outer";
  /** Lọt lòng: không ép số, không báo lỗi cluster. */
  freeInput?: boolean;
  onPatch: (index: number, patch: Partial<Bm02LineItemDraft>) => void;
  onFieldBlur?: () => void;
}) {
  const errClass = showError && !freeInput ? errorClass : "";
  const tips =
    dimKind === "inner"
      ? (["Chiều dài lọt lòng", "Chiều rộng lọt lòng", "Chiều cao lọt lòng"] as const)
      : (["Chiều dài phủ bì", "Chiều rộng phủ bì", "Chiều cao phủ bì"] as const);

  if (disabled) {
    return (
      <span className="block text-center text-xs text-[var(--color-text-body)] tabular-nums">
        {formatDimDisplay(length, width, height)}
      </span>
    );
  }

  const fields: [keyof Bm02LineItemDraft, string, (typeof DIM_PLACEHOLDERS)[number], string][] = [
    [lengthKey, length, DIM_PLACEHOLDERS[0], tips[0]],
    [widthKey, width, DIM_PLACEHOLDERS[1], tips[1]],
    [heightKey, height, DIM_PLACEHOLDERS[2], tips[2]],
  ];

  return (
    <div className="flex items-center justify-center gap-0.5">
      {fields.map(([field, value, placeholder, tip], fieldIndex) => (
        <Fragment key={String(field)}>
          {fieldIndex > 0 ? <span className="text-[10px] text-[var(--color-text-muted)]">×</span> : null}
          <HoverTooltip title={tip}>
            <input
              className={`${dimNumericClass} ${errClass}`}
              value={value}
              disabled={disabled}
              inputMode={freeInput ? "text" : "numeric"}
              maxLength={freeInput ? 12 : 5}
              placeholder={placeholder}
              onChange={(e) => {
                const next = freeInput
                  ? e.target.value
                  : e.target.value.replace(/\D/g, "").slice(0, 5);
                onPatch(index, { [field]: next } as Partial<Bm02LineItemDraft>);
              }}
              onBlur={onFieldBlur}
              aria-label={tip}
            />
          </HoverTooltip>
        </Fragment>
      ))}
    </div>
  );
}

const BM02_DETAIL_TABLE_CLASS = "w-full max-w-full min-w-0 border-collapse text-xs";

function SubTable({
  title,
  children,
  horizontalScroll = true,
}: {
  title: string;
  children: ReactNode;
  /** Tắt khi cần hover label/tooltip không bị `overflow-x: auto` cắt (vd. Mô tả sản phẩm). */
  horizontalScroll?: boolean;
}) {
  return (
    <div className="min-w-0 max-w-full">
      <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-[var(--color-text-muted)]">{title}</p>
      <div
        className={`w-full min-w-0 max-w-full rounded border border-[var(--color-border)] bg-white ${
          horizontalScroll ? "overflow-x-auto" : "overflow-visible"
        }`}
      >
        {children}
      </div>
    </div>
  );
}

function SubTh({
  children,
  required,
  className = "",
  colSpan,
}: {
  children: ReactNode;
  required?: boolean;
  className?: string;
  colSpan?: number;
}) {
  return (
    <th
      colSpan={colSpan}
      className={`border border-[var(--color-border)] bg-[#fdfcfb] px-2 py-1.5 text-center font-semibold text-[var(--color-text-muted)] ${className}`}
    >
      {children}
      {required ? <span className="text-[var(--color-text-strong)]"> *</span> : null}
    </th>
  );
}

function ResizableProductionSubTh({
  children,
  required,
  className = "",
  widthRem,
  resizable,
  onResize,
}: {
  children: ReactNode;
  required?: boolean;
  className?: string;
  widthRem: number;
  resizable: boolean;
  onResize: (nextRem: number) => void;
}) {
  const startResize = (event: ReactPointerEvent<HTMLSpanElement>) => {
    event.preventDefault();
    event.stopPropagation();
    const startX = event.clientX;
    const startW = widthRem;
    const onMove = (moveEvent: PointerEvent) => {
      const deltaRem = (moveEvent.clientX - startX) / 16;
      onResize(Math.max(PRODUCTION_COL_MIN_REM, startW + deltaRem));
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  return (
    <th
      style={{ width: `${widthRem}rem` }}
      className={`relative border border-[var(--color-border)] bg-[#fdfcfb] px-2 py-1.5 text-center font-semibold text-[var(--color-text-muted)] ${className}`}
    >
      {children}
      {required ? <span className="text-[var(--color-text-strong)]"> *</span> : null}
      {resizable ? (
        <span
          role="separator"
          aria-orientation="vertical"
          aria-label="Đổi chiều rộng cột"
          className="absolute right-0 top-0 z-[1] h-full w-2 cursor-col-resize touch-none select-none"
          onPointerDown={startResize}
        />
      ) : null}
    </th>
  );
}

function sanitizeKgfInput(raw: string): string {
  let v = raw.replace(/[^\d.]/g, "");
  const dot = v.indexOf(".");
  if (dot >= 0) {
    const intPart = v.slice(0, dot);
    const dec = v.slice(dot + 1).replace(/\./g, "");
    v = `${intPart}.${dec.slice(0, 1)}`;
  }
  return v;
}

function InputWithInlineSuffix({
  value,
  suffix,
  disabled,
  onChange,
  ariaLabel,
  hasError,
  mode = "decimal",
  onBlur,
}: {
  value: string;
  suffix: string;
  disabled?: boolean;
  onChange: (next: string) => void;
  ariaLabel: string;
  hasError?: boolean;
  mode?: "decimal" | "integer" | "text";
  onBlur?: () => void;
}) {
  const shellClass = `${inlineFieldShellBase} ${disabled ? "bg-[#f9fafb]" : ""} ${hasError ? errorClass : ""}`;
  const display = value.trim() || "—";
  const suffixEl = (
    <span className="pointer-events-none shrink-0 pr-1.5 text-[10px] text-[var(--color-text-muted)]">{suffix}</span>
  );

  if (disabled) {
    return (
      <div className="flex h-9 min-w-0 items-center">
        <span className="min-w-0 flex-1 truncate text-xs text-[var(--color-text-body)]">{display}</span>
        {suffixEl}
      </div>
    );
  }

  return (
    <div className={shellClass}>
      <input
        className={inlineFieldInputClass}
        inputMode={mode === "text" ? "text" : mode === "integer" ? "numeric" : "decimal"}
        aria-label={ariaLabel}
        value={value}
        onChange={(e) => {
          const next =
            mode === "text"
              ? e.target.value
              : mode === "integer"
                ? e.target.value.replace(/\D/g, "")
                : sanitizeKgfInput(e.target.value);
          onChange(next);
        }}
        onBlur={onBlur}
      />
      {suffixEl}
    </div>
  );
}

function TechNumericInput(props: {
  value: string;
  disabled?: boolean;
  onChange: (next: string) => void;
  ariaLabel: string;
  hasError?: boolean;
  onBlur?: () => void;
}) {
  return <InputWithInlineSuffix {...props} suffix="(kgf/cm²)" mode="text" />;
}

function Bm02SubSelect({
  value,
  options,
  disabled,
  onChange,
  ariaLabel,
  className = "",
  hasError,
  includeEmptyOption = true,
  onBlur,
}: {
  value: string;
  options: readonly string[];
  disabled?: boolean;
  onChange: (next: string) => void;
  ariaLabel: string;
  className?: string;
  hasError?: boolean;
  includeEmptyOption?: boolean;
  onBlur?: () => void;
}) {
  if (disabled) {
    return <span className="block w-full text-center text-[var(--color-text-body)]">{value.trim() || "—"}</span>;
  }
  return (
    <select
      className={`${selectClass} ${hasError ? errorClass : ""} ${className}`}
      aria-label={ariaLabel}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      onBlur={onBlur}
    >
      {includeEmptyOption ? <option value="">—</option> : null}
      {options.map((opt) => (
        <option key={opt} value={opt}>
          {opt}
        </option>
      ))}
    </select>
  );
}

function SubTd({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <td className={`border border-[var(--color-border)] px-2 py-1.5 align-top ${className}`}>{children}</td>;
}

function Bm02BoxCategorySelect({
  value,
  disabled,
  onChange,
  hasError,
  onBlur,
  tooltipPlacement = "below",
}: {
  value: string;
  disabled?: boolean;
  onChange: (next: string) => void;
  hasError?: boolean;
  onBlur?: () => void;
  tooltipPlacement?: "above" | "below" | "right";
}) {
  const label = BM02_FIELD_META.boxCategory?.label ?? "Loại thùng";
  const iconKind: FieldIconKind = BM02_FIELD_META.boxCategory?.iconKind ?? "select";
  const icon = resolveFieldIcon({ iconKind, label });
  const listId = useId();
  const rootRef = useRef<HTMLDivElement | null>(null);
  const [open, setOpen] = useState(false);
  const [hoveredValue, setHoveredValue] = useState<string | null>(null);
  const [highlightIndex, setHighlightIndex] = useState(0);

  const previewDescription =
    boxCategoryDescriptionFor(hoveredValue ?? "") ??
    boxCategoryDescriptionFor(value) ??
    "Di chuột vào loại thùng để xem mô tả.";

  useEffect(() => {
    if (!disabled && !value.trim()) {
      onChange("Khác");
    }
  }, [disabled, value, onChange]);

  // Đóng danh sách → bỏ mô tả đang hover, ngay trong render.
  const [openBefore, setOpenBefore] = useState(open);
  if (openBefore !== open) {
    setOpenBefore(open);
    if (!open) setHoveredValue(null);
  }

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent) => {
      if (rootRef.current?.contains(event.target as Node)) return;
      setOpen(false);
      onBlur?.();
    };
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, [open, onBlur]);

  if (disabled) {
    return (
      <div className="flex min-w-0 items-center gap-1">
        <span className="shrink-0 text-[#6b7280]" aria-hidden>
          {icon}
        </span>
        <span className="text-[var(--color-text-body)]">{value.trim() || "Khác"}</span>
      </div>
    );
  }

  const pick = (next: string) => {
    onChange(next);
    setOpen(false);
    onBlur?.();
  };

  return (
    <HoverTooltip title={label} placement={tooltipPlacement} fill>
      <div className="flex w-full min-w-0 max-w-full items-center gap-1">
        <span className="shrink-0 text-[#6b7280]" aria-hidden>
          {icon}
        </span>
        <div ref={rootRef} className="relative min-w-0 w-0 flex-1">
          <button
            type="button"
            className={`${selectClass} ${hasError ? errorClass : ""} w-full truncate text-left`}
            aria-label={label}
            aria-haspopup="listbox"
            aria-expanded={open}
            aria-controls={open ? listId : undefined}
            onClick={() => setOpen((was) => !was)}
            onBlur={() => onBlur?.()}
          >
            {value.trim() || "Khác"}
          </button>
          {open ? (
            <div className="absolute top-full left-0 z-50 mt-1 w-full min-w-0 overflow-hidden rounded border border-[var(--color-border)] bg-white shadow-[var(--shadow-card)]">
              <ul id={listId} role="listbox" aria-label={label} className="max-h-52 overflow-y-auto py-1">
                {BM02_BOX_CATEGORY_OPTIONS.map((opt, index) => (
                  <li key={opt.value} role="presentation">
                    <button
                      type="button"
                      role="option"
                      aria-selected={value === opt.value}
                      className={`w-full px-3 py-2 text-left text-xs leading-snug hover:bg-[#f9fafb] ${
                        value === opt.value || highlightIndex === index
                          ? "bg-[#eff6ff] text-[var(--color-action-primary)]"
                          : "text-[var(--color-text-body)]"
                      }`}
                      onMouseEnter={() => {
                        setHoveredValue(opt.value);
                        setHighlightIndex(index);
                      }}
                      onClick={() => pick(opt.value)}
                    >
                      {opt.value}
                    </button>
                  </li>
                ))}
              </ul>
              <p className="border-t border-[var(--color-border)] bg-[#faf7f4] px-3 py-2 text-xs leading-relaxed text-[var(--color-text-muted)]">
                {previewDescription}
              </p>
            </div>
          ) : null}
        </div>
      </div>
    </HoverTooltip>
  );
}

function inkCoverageLabel(band: InkCoverageBand | ""): string {
  if (!band) return "—";
  return INK_COVERAGE_OPTIONS.find((opt) => opt.value === band)?.label ?? "—";
}

function InkCoverageSelect({
  band,
  disabled,
  onSelect,
  hasError,
  inactive,
  onBlur,
}: {
  band: InkCoverageBand | "";
  disabled?: boolean;
  onSelect: (value: InkCoverageBand | "") => void;
  hasError?: boolean;
  inactive?: boolean;
  onBlur?: () => void;
}) {
  if (disabled) {
    return (
      <span className={PRODUCTION_READONLY_VALUE_CLASS}>{inkCoverageLabel(band)}</span>
    );
  }
  if (inactive) {
    return <span className={PRODUCTION_INACTIVE_LABEL_CLASS}>—</span>;
  }
  return (
    <select
      className={`${inputClass} h-9 w-full max-w-[6.5rem] min-w-[6rem] cursor-pointer bg-white py-0.5 text-xs ${hasError ? errorClass : ""}`}
      value={band}
      aria-label="Diện tích phủ mực"
      onChange={(e) => onSelect(e.target.value as InkCoverageBand)}
      onBlur={onBlur}
    >
      {INK_COVERAGE_OPTIONS.map((opt) => (
        <option key={opt.value} value={opt.value}>
          {opt.label}
        </option>
      ))}
    </select>
  );
}

type SummaryCellsProps = {
  row: Bm02LineItemDraft;
  index: number;
  stackIndex: number;
  stackTopPx: number;
  pinLefts: Bm02PinLefts;
  isOpen: boolean;
  isPinned: boolean;
  freezeInStack: boolean;
  highlighted: boolean;
  skuBlockEnd: boolean;
  showActions: boolean;
  rowsCount: number;
  disabled?: boolean;
  onToggle: () => void;
  onRemove: () => void;
  cellInput: (
    index: number,
    lineNumber: number,
    field: keyof Bm02LineItemDraft,
    value: string,
    extraClass?: string,
    showError?: boolean,
    numericOnly?: boolean,
  ) => ReactNode;
  updateRow: (index: number, patch: Partial<Bm02LineItemDraft>) => void;
  onFieldBlur: (lineNumber: number) => void;
};

type StickyTdOpts = {
  stackIndex: number;
  stackTopPx: number;
  isPinned: boolean;
  highlighted: boolean;
  baseClass: string;
  freezeInStack: boolean;
  skuBlockEnd?: boolean;
  pinLeftPx?: number;
  pinColIndex?: number;
  isLastPinCol?: boolean;
  isChevron?: boolean;
};

function stickyTd({
  stackIndex,
  stackTopPx,
  isPinned,
  highlighted,
  baseClass,
  freezeInStack,
  skuBlockEnd = false,
  pinLeftPx,
  pinColIndex,
  isLastPinCol = false,
  isChevron = false,
}: StickyTdOpts): { className: string; style: CSSProperties } {
  const blockEnd = skuBlockEnd ? SKU_BLOCK_END_CLASS : "";
  const rowBg = highlighted ? SUMMARY_ACTIVE_HIGHLIGHT : SUMMARY_ROW_BG;
  const stickyBg = highlighted ? "#eff6ff" : "#ffffff";
  const pinEdge = isLastPinCol ? BM02_PIN_COL_EDGE : pinLeftPx != null ? "border-r border-[var(--color-border)]" : "";
  const chevron = isChevron ? BM02_CHEVRON_PARALLAX_CLASS : "";
  const pinCol = pinColIndex ?? 0;
  const base = `${SUMMARY_STICKY_TRANSITION} ${rowBg} ${baseClass} ${blockEnd} ${pinEdge} ${chevron}`.trim();

  if (freezeInStack) {
    return {
      className: `${pinnedSurfaceClass(isPinned)} ${base}`.trim(),
      style: summaryStickyStyle(stackTopPx, stackIndex, stickyBg, pinLeftPx, pinCol),
    };
  }
  if (pinLeftPx != null) {
    return {
      className: base,
      style: pinColumnOnlyStyle(pinLeftPx, stickyBg, pinCol),
    };
  }
  return {
    className: `${base} ${isChevron ? "" : ""}`.trim(),
    style: {},
  };
}

function Bm02SummaryCells({
  row,
  index,
  stackIndex,
  stackTopPx,
  pinLefts,
  isOpen,
  isPinned,
  freezeInStack,
  highlighted,
  skuBlockEnd,
  showActions,
  rowsCount,
  disabled,
  onToggle,
  onRemove,
  cellInput,
  updateRow,
  onFieldBlur,
}: SummaryCellsProps) {
  const lineNumber = row.lineNumber;
  const summaryValidate = !disabled;
  const firstInvalidStep: Bm02SummaryValidationStep | null = summaryValidate
    ? firstInvalidBm02SummaryStep(row)
    : null;
  const detailInvalid = bm02ShowCollapsedDetailHint(row, disabled, isOpen);
  const collapse = stickyTd({
    stackIndex,
    stackTopPx,
    isPinned,
    highlighted,
    baseClass: `relative overflow-visible px-0 py-0 text-center align-middle ${collapseCol}${
      detailInvalid ? ` ${BM02_CHEVRON_DETAIL_INVALID_CLASS}` : ""
    }`,
    freezeInStack,
    skuBlockEnd,
    isChevron: true,
  });
  const pinForKey = (key: string) => {
    if (key === "num") return { pinLeftPx: pinLefts.num, pinColIndex: 0, isLastPinCol: false };
    if (key === "fg") return { pinLeftPx: pinLefts.fg, pinColIndex: 1, isLastPinCol: false };
    if (key === "name") return { pinLeftPx: pinLefts.name, pinColIndex: 2, isLastPinCol: true };
    return {};
  };
  return (
  <>
    <td className={collapse.className} style={collapse.style}>
      <span className="relative isolate grid min-h-9 w-full place-items-center bg-inherit">
        <button
          type="button"
          className="inline-flex h-8 w-7 cursor-pointer items-center justify-center rounded p-0 text-[var(--color-text-muted)] hover:bg-[#f3f4f6]"
          aria-expanded={isOpen}
          aria-label={isOpen ? "Thu gọn dòng" : "Mở rộng dòng"}
          onClick={onToggle}
        >
          <CollapseChevron open={isOpen} />
        </button>
      </span>
    </td>
    {(
      [
        {
          key: "num",
          className: `font-medium align-middle ${idxCol}`,
          content: row.lineNumber,
        },
        {
          key: "fg",
          className: `p-0.5 align-middle ${fgCell}`,
          content: cellInput(
            index,
            lineNumber,
            "fgCode",
            row.fgCode,
            "truncate",
            false,
          ),
        },
        {
          key: "name",
          className: `p-0.5 align-middle ${nameCell}`,
          content: cellInput(
            index,
            lineNumber,
            "itemName",
            row.itemName,
            "truncate",
            firstInvalidStep === "itemName",
          ),
        },
        {
          key: "qty",
          className: `p-0.5 align-middle ${narrowCell}`,
          content: disabled ? (
            <span className="block w-full text-center text-xs text-[var(--color-text-body)] tabular-nums">
              {row.quantity.trim()
                ? formatQuantityWithUnit(Number(row.quantity), row.quantityUnit)
                : "—"}
            </span>
          ) : (
            <div className={`${inlineFieldShellBase} overflow-hidden`}>
              <input
                className={`${inlineFieldInputClass} text-center tabular-nums ${firstInvalidStep === "quantity" ? errorClass : ""}`}
                inputMode="numeric"
                aria-label="Số lượng"
                value={row.quantity}
                disabled={disabled}
                onChange={(e) => updateRow(index, { quantity: e.target.value.replace(/\D/g, "") })}
                onBlur={() => onFieldBlur(lineNumber)}
              />
              <select
                className={`${selectClass} h-9 min-w-[5.25rem] max-w-[6.5rem] shrink-0 rounded-none border-0 border-l border-[#d1d5db] px-1 text-xs`}
                aria-label="Đơn vị số lượng"
                value={row.quantityUnit}
                disabled={disabled}
                onChange={(e) => updateRow(index, { quantityUnit: e.target.value as QuantityUnit })}
                onBlur={() => onFieldBlur(lineNumber)}
              >
                {QUANTITY_UNIT_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          ),
        },
        {
          key: "prodVol",
          className: `p-0.5 align-middle ${narrowCell}`,
          content: disabled ? (
            <span className="block w-full text-center text-xs text-[var(--color-text-body)] tabular-nums">
              {formatProductionVolumeWithUnit(
                row.productionVolume.trim() ? Number(row.productionVolume) : null,
                row.productionVolumeUnit,
              )}
            </span>
          ) : (
            <div className={`${inlineFieldShellBase} overflow-hidden`}>
              <input
                className={`${inlineFieldInputClass} text-center tabular-nums ${firstInvalidStep === "productionVolume" ? errorClass : ""}`}
                inputMode="numeric"
                aria-label="Sản lượng"
                value={row.productionVolume}
                disabled={disabled}
                onChange={(e) => updateRow(index, { productionVolume: e.target.value.replace(/\D/g, "") })}
                onBlur={() => onFieldBlur(lineNumber)}
              />
              <select
                className={`${selectClass} h-9 min-w-[4.5rem] max-w-[5.5rem] shrink-0 rounded-none border-0 border-l border-[#d1d5db] px-1 text-xs ${firstInvalidStep === "productionVolumeUnit" ? errorClass : ""}`}
                aria-label="Đơn vị sản lượng"
                value={row.productionVolumeUnit}
                disabled={disabled}
                onChange={(e) =>
                  updateRow(index, {
                    productionVolumeUnit: e.target.value as ProductionVolumeUnit,
                  })
                }
                onBlur={() => onFieldBlur(lineNumber)}
              >
                {PRODUCTION_VOLUME_UNIT_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          ),
        },
        {
          key: "inner",
          className: `p-0.5 align-middle ${dimColMin}`,
          content: (
            <DimTripleInput
              length={row.innerLengthMm}
              width={row.innerWidthMm}
              height={row.innerHeightMm}
              lengthKey="innerLengthMm"
              widthKey="innerWidthMm"
              heightKey="innerHeightMm"
              index={index}
              disabled={disabled}
              showError={false}
              freeInput
              dimKind="inner"
              onPatch={updateRow}
              onFieldBlur={() => onFieldBlur(lineNumber)}
            />
          ),
        },
        {
          key: "outer",
          className: `p-0.5 align-middle ${dimColMin}`,
          content: (
            <DimTripleInput
              length={row.outerLengthMm}
              width={row.outerWidthMm}
              height={row.outerHeightMm}
              lengthKey="outerLengthMm"
              widthKey="outerWidthMm"
              heightKey="outerHeightMm"
              index={index}
              disabled={disabled}
              showError={firstInvalidStep === "outerDimensions"}
              dimKind="outer"
              onPatch={updateRow}
              onFieldBlur={() => onFieldBlur(lineNumber)}
            />
          ),
        },
        {
          key: "layer",
          className: `p-0.5 align-middle ${narrowCell}`,
          content: disabled ? (
            <span className="block w-full text-center text-xs text-[var(--color-text-body)]">
              {bm02ViewLayerCount(row.layerCount) ?? "NA"}
            </span>
          ) : (
            <Bm02SubSelect
              className="min-w-[3rem] max-w-full text-center"
              ariaLabel="Lớp"
              value={
                (LAYER_COUNT_OPTIONS as readonly string[]).includes(row.layerCount) ? row.layerCount : "3"
              }
              options={LAYER_COUNT_OPTIONS}
              includeEmptyOption={false}
              disabled={disabled}
              hasError={firstInvalidStep === "layerCount"}
              onChange={(next) => updateRow(index, { layerCount: next })}
              onBlur={() => onFieldBlur(lineNumber)}
            />
          ),
        },
        {
          key: "flute",
          className: `p-0.5 align-middle ${narrowCell}`,
          content: cellInput(
            index,
            lineNumber,
            "fluteType",
            row.fluteType,
            "",
            firstInvalidStep === "fluteType",
          ),
        },
      ] as const
    )
      .map(({ key, className, content }) => {
      const cell = stickyTd({
        stackIndex,
        stackTopPx,
        isPinned,
        highlighted,
        baseClass: className,
        freezeInStack,
        skuBlockEnd,
        ...pinForKey(key),
      });
      return (
        <td key={key} className={cell.className} style={cell.style}>
          {content}
        </td>
      );
    })}
    {showActions ? (
      (() => {
        const cell = stickyTd({
          stackIndex,
          stackTopPx,
          isPinned,
          highlighted,
          baseClass: `text-center align-middle ${actionsCol}`,
          freezeInStack,
          skuBlockEnd,
        });
        return (
          <td className={cell.className} style={cell.style}>
            <CircleIconButton
              label="Xóa SKU"
              variant="remove"
              disabled={rowsCount <= 1}
              onClick={onRemove}
            />
          </td>
        );
      })()
    ) : null}
  </>
  );
}

function ExpandedRowPanelValuesLoading({
  markRequired,
  productionColWidthsRem,
  productionColTotalRem,
  onProductionColResize,
}: {
  markRequired: boolean;
  productionColWidthsRem: number[];
  productionColTotalRem: number;
  onProductionColResize: (colIndex: number, widthRem: number) => void;
}) {
  return (
    <div className="w-full min-w-0 max-w-full bg-[#faf7f4] px-3 pb-3 pt-3" aria-busy="true">
      <div className="bm02-detail-form-stack form-stack w-full min-w-0 max-w-full">
        <SubTable title="Mô tả sản phẩm" horizontalScroll={false}>
          <table className={`${BM02_DETAIL_TABLE_CLASS} md:table-fixed`}>
            <colgroup className="max-md:hidden">
              <col style={{ width: "50%" }} />
              <col style={{ width: "50%" }} />
            </colgroup>
            <tbody className="max-md:flex max-md:flex-col">
              <tr className="max-md:flex max-md:flex-col max-md:gap-2">
                <SubTd className="min-w-0 max-md:w-full max-md:block">
                  <StaticIconValueSkeleton iconKind="select" />
                </SubTd>
                <SubTd className="min-w-0 max-md:w-full max-md:block">
                  <StaticIconValueSkeleton iconKind="product" />
                </SubTd>
              </tr>
            </tbody>
          </table>
        </SubTable>

        <SubTable title="Thông số kỹ thuật">
          <table className={`${BM02_DETAIL_TABLE_CLASS} table-fixed max-lg:min-w-[22rem]`}>
            <colgroup>
              <col className="min-w-[8rem]" style={{ width: "45%" }} />
              <col className="min-w-[5rem]" style={{ width: "18.333%" }} />
              <col className="min-w-[5rem]" style={{ width: "18.333%" }} />
              <col className="min-w-[5rem]" style={{ width: "18.334%" }} />
            </colgroup>
            <thead>
              <tr>
                <SubTh required={markRequired}>Kết cấu giấy</SubTh>
                <SubTh required={markRequired}>Bục</SubTh>
                <SubTh required={markRequired}>Nén</SubTh>
                <SubTh required={markRequired}>Trọng lượng</SubTh>
              </tr>
            </thead>
            <tbody>
              <tr>
                {Array.from({ length: 4 }, (_, index) => (
                  <SubTd key={index}>
                    <DetailValueSkeleton className="max-w-full" />
                  </SubTd>
                ))}
              </tr>
            </tbody>
          </table>
        </SubTable>

        <SubTable title="Sản xuất">
          <table className={`${BM02_DETAIL_TABLE_CLASS} bm02-production-table w-full table-fixed`}>
            <colgroup>
              {productionColWidthsRem.map((widthRem, colIndex) => (
                <col
                  key={colIndex}
                  style={{
                    width: `${(widthRem / productionColTotalRem) * 100}%`,
                  }}
                />
              ))}
            </colgroup>
            <thead>
              <tr>
                <ResizableProductionSubTh
                  required={markRequired}
                  className={PRODUCTION_CELL_CLASS}
                  widthRem={productionColWidthsRem[0]!}
                  resizable
                  onResize={(w) => onProductionColResize(0, w)}
                >
                  Số màu mực
                </ResizableProductionSubTh>
                <ResizableProductionSubTh
                  className={PRODUCTION_CELL_CLASS}
                  widthRem={productionColWidthsRem[1]!}
                  resizable
                  onResize={(w) => onProductionColResize(1, w)}
                >
                  Diện tích phủ mực
                </ResizableProductionSubTh>
                <ResizableProductionSubTh
                  required={markRequired}
                  className={PRODUCTION_CELL_CLASS}
                  widthRem={productionColWidthsRem[2]!}
                  resizable
                  onResize={(w) => onProductionColResize(2, w)}
                >
                  Chống thấm
                </ResizableProductionSubTh>
                <ResizableProductionSubTh
                  required={markRequired}
                  className={PRODUCTION_CELL_CLASS}
                  widthRem={productionColWidthsRem[3]!}
                  resizable
                  onResize={(w) => onProductionColResize(3, w)}
                >
                  TC chống thấm
                </ResizableProductionSubTh>
                <ResizableProductionSubTh
                  required={markRequired}
                  className={PRODUCTION_CELL_CLASS}
                  widthRem={productionColWidthsRem[4]!}
                  resizable
                  onResize={(w) => onProductionColResize(4, w)}
                >
                  Cán màng
                </ResizableProductionSubTh>
                <ResizableProductionSubTh
                  required={markRequired}
                  className={PRODUCTION_CELL_CLASS}
                  widthRem={productionColWidthsRem[5]!}
                  resizable
                  onResize={(w) => onProductionColResize(5, w)}
                >
                  TC cán màng
                </ResizableProductionSubTh>
                <ResizableProductionSubTh
                  required={markRequired}
                  className={PRODUCTION_CELL_CLASS}
                  widthRem={productionColWidthsRem[6]!}
                  resizable
                  onResize={(w) => onProductionColResize(6, w)}
                >
                  Lớp phủ ngoài
                </ResizableProductionSubTh>
                <ResizableProductionSubTh
                  required={markRequired}
                  className={PRODUCTION_CELL_CLASS}
                  widthRem={productionColWidthsRem[7]!}
                  resizable={false}
                  onResize={() => {}}
                >
                  TC lớp phủ ngoài
                </ResizableProductionSubTh>
              </tr>
            </thead>
            <tbody>
              <tr>
                {Array.from({ length: 8 }, (_, index) => (
                  <SubTd key={index} className={PRODUCTION_CELL_CLASS}>
                    <DetailValueSkeleton />
                  </SubTd>
                ))}
              </tr>
            </tbody>
          </table>
        </SubTable>

        <SubTable title="Đóng gói, vận chuyển">
          <table className={`${BM02_DETAIL_TABLE_CLASS} table-fixed max-lg:min-w-[20rem]`}>
            <colgroup>
              <col className="min-w-[4.5rem]" style={{ width: "20%" }} />
              <col className="min-w-[4.5rem]" style={{ width: "20%" }} />
              <col className="min-w-[4.5rem]" style={{ width: "20%" }} />
              <col className="min-w-[4.5rem]" style={{ width: "20%" }} />
              <col className="min-w-[4.5rem]" style={{ width: "20%" }} />
            </colgroup>
            <thead>
              <tr>
                <SubTh required={markRequired}>Số lượng thùng/bó, xấp</SubTh>
                <SubTh required={markRequired}>Số lượng bó, xấp/pallet</SubTh>
                <SubTh>Chất xá/pallet</SubTh>
                <SubTh>Cột đai</SubTh>
                <SubTh>Cuốn màng co</SubTh>
              </tr>
            </thead>
            <tbody>
              <tr>
                {Array.from({ length: 5 }, (_, index) => (
                  <SubTd key={index} className="text-center align-middle">
                    <DetailValueSkeleton />
                  </SubTd>
                ))}
              </tr>
            </tbody>
          </table>
        </SubTable>

        <div className="w-full min-w-0 max-w-full shrink-0 space-y-3">
          <LoadingFieldGrid
            fields={[
              { iconKind: "address", multiline: true },
              { iconKind: "note", multiline: true },
            ]}
            columns={1}
            className="form-grid--1"
          />
          <ul className="flex w-full min-w-0 flex-col gap-2" aria-hidden>
            <SkeletonBar preset="barWide" className="h-16 w-full max-w-none" />
            <SkeletonBar preset="barWide" className="h-16 w-[92%] max-w-none" />
          </ul>
        </div>
      </div>
    </div>
  );
}

const TECH_SPEC_VALUE_CLASS =
  "block text-center text-xs leading-5 text-[var(--color-text-body)]";

function technicalSpecMeasure(value: string, unit: string): string {
  const text = value.trim();
  if (!text) return "—";
  return `${text} ${unit}`;
}

function TechnicalSpecView({
  row,
  sales,
}: {
  row: Bm02LineItemDraft;
  sales?: QuotationLineItemSales | null;
}) {
  const paperValues = paperStructureValuesForLayer(sales, row.layerCount);
  if (paperValues == null) {
    return (
      <SubTable title="Thông số kỹ thuật">
        <table className={`${BM02_DETAIL_TABLE_CLASS} bm02-tech-spec-table`}>
          <thead>
            <tr>
              <SubTh>Kết cấu giấy</SubTh>
            </tr>
          </thead>
        </table>
      </SubTable>
    );
  }
  const paperShare = 45 / paperValues.length;
  const metricShare = 55 / 3;
  const measures = [
    technicalSpecMeasure(row.burstWithDriverNote, "(kgf/cm²)"),
    technicalSpecMeasure(row.compressionStrengthNote, "(kgf)"),
    technicalSpecMeasure(row.productWeightG, "(g)"),
  ];
  return (
    <SubTable title="Thông số kỹ thuật">
      <table className={`${BM02_DETAIL_TABLE_CLASS} bm02-tech-spec-table table-fixed max-lg:min-w-[22rem]`}>
        <colgroup>
          {paperValues.map((_, index) => (
            <col key={`paper-${index}`} style={{ width: `${paperShare}%` }} />
          ))}
          <col style={{ width: `${metricShare}%` }} />
          <col style={{ width: `${metricShare}%` }} />
          <col style={{ width: `${metricShare}%` }} />
        </colgroup>
        <thead>
          <tr>
            <SubTh colSpan={paperValues.length}>Kết cấu giấy</SubTh>
            <SubTh>Bục</SubTh>
            <SubTh>Nén</SubTh>
            <SubTh>Trọng lượng</SubTh>
          </tr>
        </thead>
        <tbody>
          <tr>
            {[...paperValues, ...measures].map((value, index) => (
              <SubTd key={`spec-${index}`} className="!align-middle text-center">
                <span className={TECH_SPEC_VALUE_CLASS}>{value}</span>
              </SubTd>
            ))}
          </tr>
        </tbody>
      </table>
    </SubTable>
  );
}

function ExpandedRowPanel({
  row,
  index,
  disabled,
  cellInput,
  updateRow,
  productionColWidthsRem,
  onProductionColResize,
  quotationCode,
  attachmentCycleId,
  canUploadImages,
  formValidForUpload,
  ensureQuotationForUpload,
  onFieldBlur,
  valuesLoading,
  attachmentsCache,
  onAttachmentsChange,
  detailLoadError,
  onRetryLoadDetail,
  salesDetail,
}: {
  row: Bm02LineItemDraft;
  index: number;
  disabled?: boolean;
  cellInput: (
    index: number,
    lineNumber: number,
    field: keyof Bm02LineItemDraft,
    value: string,
    extraClass?: string,
    showError?: boolean,
    numericOnly?: boolean,
  ) => ReactNode;
  updateRow: (index: number, patch: Partial<Bm02LineItemDraft>) => void;
  productionColWidthsRem: number[];
  onProductionColResize: (colIndex: number, widthRem: number) => void;
  quotationCode?: string | null;
  attachmentCycleId?: string;
  canUploadImages?: boolean;
  formValidForUpload?: boolean;
  ensureQuotationForUpload?: () => Promise<string | null>;
  onFieldBlur?: () => void;
  valuesLoading?: boolean;
  attachmentsCache?: QuotationAttachment[];
  onAttachmentsChange?: (lineNumber: number, items: QuotationAttachment[]) => void;
  detailLoadError?: boolean;
  onRetryLoadDetail?: () => void;
  salesDetail?: QuotationLineItemSales | null;
}) {
  const lineNumber = row.lineNumber;
  const markRequired = !disabled;
  const firstInvalidDetail = !disabled ? firstInvalidBm02DetailField(row) : null;
  const detailFieldErr = (field: string) => firstInvalidDetail === field;
  const blur = () => onFieldBlur?.();

  const moistureTcRequired = row.moistureResistance !== MOISTURE_RESISTANCE_NONE;
  const laminationTcRequired = row.lamination !== LAMINATION_NONE;
  const outerCoatingTcRequired = row.outerCoating.trim().length > 0;
  const inkInactive = row.printColorCount.trim() === "0";
  const productionColTotalRem = productionColWidthsRem.reduce((sum, width) => sum + width, 0);

  if (valuesLoading) {
    return (
      <ExpandedRowPanelValuesLoading
        markRequired={markRequired}
        productionColWidthsRem={productionColWidthsRem}
        productionColTotalRem={productionColTotalRem}
        onProductionColResize={onProductionColResize}
      />
    );
  }

  return (
      <div className="w-full min-w-0 max-w-full bg-[#faf7f4] px-3 pb-3 pt-3">
      <div className="bm02-detail-form-stack form-stack w-full min-w-0 max-w-full">
      {detailLoadError ? (
        <p className="mb-2 text-sm text-[var(--color-semantic-error)]">
          Không tải được chi tiết SKU.{" "}
          {onRetryLoadDetail ? (
            <button type="button" className="font-medium underline" onClick={onRetryLoadDetail}>
              Thử lại
            </button>
          ) : null}
        </p>
      ) : null}
      <SubTable title="Mô tả sản phẩm" horizontalScroll={false}>
        <table className={`${BM02_DETAIL_TABLE_CLASS} md:table-fixed`}>
          <colgroup className="max-md:hidden">
            <col style={{ width: "50%" }} />
            <col style={{ width: "50%" }} />
          </colgroup>
          <tbody className="max-md:flex max-md:flex-col">
            <tr className="max-md:flex max-md:flex-col max-md:gap-2">
              <SubTd className="min-w-0 max-md:w-full max-md:block">
                <Bm02BoxCategorySelect
                  value={row.boxCategory.trim() || "Khác"}
                  disabled={disabled}
                  hasError={detailFieldErr("boxCategory")}
                  tooltipPlacement="below"
                  onChange={(next) => updateRow(index, { boxCategory: next })}
                  onBlur={blur}
                />
              </SubTd>
              <SubTd className="min-w-0 max-md:w-full max-md:block">
                <CompactFormField
                  label={BM02_FIELD_META.boxStyle?.label ?? "Kiểu dáng thùng"}
                  className="w-full min-w-0 max-w-full"
                  iconKind={BM02_FIELD_META.boxStyle?.iconKind ?? "product"}
                  placeholder="Ví dụ: Dán, ghim, bế, tấm lót..."
                  controlTextSizeClass="text-xs"
                  useHoverTooltip
                  tooltipPlacement="below"
                  errorHighlight={detailFieldErr("boxStyle")}
                  value={row.boxStyle}
                  disabled={disabled}
                  onChange={(next) => updateRow(index, { boxStyle: next })}
                  onBlur={blur}
                />
              </SubTd>
            </tr>
          </tbody>
        </table>
      </SubTable>

      {disabled ? (
        <TechnicalSpecView row={row} sales={salesDetail} />
      ) : (
      <SubTable title="Thông số kỹ thuật">
        <table className={`${BM02_DETAIL_TABLE_CLASS} table-fixed max-lg:min-w-[22rem]`}>
          <colgroup>
            <col className="min-w-[8rem]" style={{ width: "45%" }} />
            <col className="min-w-[5rem]" style={{ width: "18.333%" }} />
            <col className="min-w-[5rem]" style={{ width: "18.333%" }} />
            <col className="min-w-[5rem]" style={{ width: "18.334%" }} />
          </colgroup>
          <thead>
            <tr>
              <SubTh required={markRequired}>Kết cấu giấy</SubTh>
              <SubTh required={markRequired}>Bục</SubTh>
              <SubTh required={markRequired}>Nén</SubTh>
              <SubTh required={markRequired}>Trọng lượng</SubTh>
            </tr>
          </thead>
          <tbody>
            <tr>
              <SubTd>
                <textarea
                  className={`${inputClass} h-9 min-h-9 resize-none py-1 text-xs ${detailFieldErr("paperStructureNote") ? errorClass : ""}`}
                  rows={1}
                  value={row.paperStructureNote}
                  aria-label="Kết cấu giấy"
                  onChange={(e) => updateRow(index, { paperStructureNote: e.target.value })}
                  onBlur={blur}
                />
              </SubTd>
              <SubTd>
                <div className="mx-auto w-full min-w-0 max-w-[10rem]">
                  <TechNumericInput
                    ariaLabel="Bục"
                    value={row.burstWithDriverNote}
                    disabled={disabled}
                    hasError={detailFieldErr("burstWithDriverNote")}
                    onChange={(next) => updateRow(index, { burstWithDriverNote: next })}
                    onBlur={blur}
                  />
                </div>
              </SubTd>
              <SubTd>
                <div className="mx-auto w-full min-w-0 max-w-[10rem]">
                  <InputWithInlineSuffix
                    suffix="(kgf)"
                    ariaLabel="Nén"
                    value={row.compressionStrengthNote}
                    disabled={disabled}
                    hasError={detailFieldErr("compressionStrengthNote")}
                    mode="text"
                    onChange={(next) => updateRow(index, { compressionStrengthNote: next })}
                    onBlur={blur}
                  />
                </div>
              </SubTd>
              <SubTd>
                <div className="mx-auto w-full min-w-0 max-w-[10rem]">
                  <InputWithInlineSuffix
                    suffix="(g)"
                    ariaLabel="Trọng lượng"
                    value={row.productWeightG}
                    disabled={disabled}
                    hasError={detailFieldErr("productWeightG")}
                    mode="text"
                    onChange={(next) => updateRow(index, { productWeightG: next })}
                    onBlur={blur}
                  />
                </div>
              </SubTd>
            </tr>
          </tbody>
        </table>
      </SubTable>
      )}

      <SubTable title="Sản xuất">
        <table className={`${BM02_DETAIL_TABLE_CLASS} bm02-production-table w-full table-fixed`}>
          <colgroup>
            {productionColWidthsRem.map((widthRem, colIndex) => (
              <col
                key={colIndex}
                style={{
                  width: `${(widthRem / productionColTotalRem) * 100}%`,
                }}
              />
            ))}
          </colgroup>
          <thead>
            <tr>
              <ResizableProductionSubTh
                required={markRequired}
                className={PRODUCTION_CELL_CLASS}
                widthRem={productionColWidthsRem[0]!}
                resizable
                onResize={(w) => onProductionColResize(0, w)}
              >
                Số màu mực
              </ResizableProductionSubTh>
              <ResizableProductionSubTh
                className={PRODUCTION_CELL_CLASS}
                widthRem={productionColWidthsRem[1]!}
                resizable
                onResize={(w) => onProductionColResize(1, w)}
              >
                Diện tích phủ mực
              </ResizableProductionSubTh>
              <ResizableProductionSubTh
                required={markRequired}
                className={PRODUCTION_CELL_CLASS}
                widthRem={productionColWidthsRem[2]!}
                resizable
                onResize={(w) => onProductionColResize(2, w)}
              >
                Chống thấm
              </ResizableProductionSubTh>
              <ResizableProductionSubTh
                required={markRequired && moistureTcRequired}
                className={PRODUCTION_CELL_CLASS}
                widthRem={productionColWidthsRem[3]!}
                resizable
                onResize={(w) => onProductionColResize(3, w)}
              >
                TC chống thấm
              </ResizableProductionSubTh>
              <ResizableProductionSubTh
                required={markRequired}
                className={PRODUCTION_CELL_CLASS}
                widthRem={productionColWidthsRem[4]!}
                resizable
                onResize={(w) => onProductionColResize(4, w)}
              >
                Cán màng
              </ResizableProductionSubTh>
              <ResizableProductionSubTh
                required={markRequired && laminationTcRequired}
                className={PRODUCTION_CELL_CLASS}
                widthRem={productionColWidthsRem[5]!}
                resizable
                onResize={(w) => onProductionColResize(5, w)}
              >
                TC cán màng
              </ResizableProductionSubTh>
              <ResizableProductionSubTh
                required={markRequired}
                className={PRODUCTION_CELL_CLASS}
                widthRem={productionColWidthsRem[6]!}
                resizable
                onResize={(w) => onProductionColResize(6, w)}
              >
                Lớp phủ ngoài
              </ResizableProductionSubTh>
              <ResizableProductionSubTh
                required={markRequired && outerCoatingTcRequired}
                className={PRODUCTION_CELL_CLASS}
                widthRem={productionColWidthsRem[7]!}
                resizable={false}
                onResize={() => {}}
              >
                TC lớp phủ ngoài
              </ResizableProductionSubTh>
            </tr>
          </thead>
          <tbody>
            <tr>
              <SubTd className={PRODUCTION_CELL_CLASS}>
                <div className="flex items-center justify-center">
                  <Bm02SubSelect
                    className="min-w-[4.75rem] max-w-[5.5rem] text-center"
                    ariaLabel="Số màu mực"
                    value={row.printColorCount}
                    options={PRINT_COLOR_OPTIONS}
                    includeEmptyOption={false}
                    disabled={disabled}
                    hasError={detailFieldErr("printColorCount")}
                    onChange={(next) => {
                      const patch: Partial<Bm02LineItemDraft> = { printColorCount: next };
                      if (next === "0") {
                        patch.inkCoverageBand = "";
                      } else if (!row.inkCoverageBand) {
                        patch.inkCoverageBand = "le_30";
                      }
                      updateRow(index, patch);
                    }}
                    onBlur={blur}
                  />
                </div>
              </SubTd>
              <SubTd className={PRODUCTION_CELL_CLASS}>
                <div className="flex items-center justify-center">
                  <InkCoverageSelect
                    band={row.inkCoverageBand}
                    disabled={disabled}
                    inactive={inkInactive}
                    hasError={detailFieldErr("inkCoverageBand")}
                    onSelect={(value) => updateRow(index, { inkCoverageBand: value })}
                    onBlur={blur}
                  />
                </div>
              </SubTd>
              <SubTd className={PRODUCTION_CELL_CLASS}>
                <div className="flex items-center justify-center">
                  <Bm02SubSelect
                    ariaLabel="Chống thấm"
                    value={row.moistureResistance}
                    options={MOISTURE_RESISTANCE_OPTIONS}
                    includeEmptyOption={false}
                    disabled={disabled}
                    hasError={detailFieldErr("moistureResistance")}
                    onChange={(next) => {
                      const patch: Partial<Bm02LineItemDraft> = { moistureResistance: next };
                      if (next === MOISTURE_RESISTANCE_NONE) patch.moistureResistanceTc = "";
                      updateRow(index, patch);
                    }}
                    onBlur={blur}
                  />
                </div>
              </SubTd>
              <SubTd className={PRODUCTION_CELL_CLASS}>
                {disabled ? (
                  <span className={PRODUCTION_READONLY_VALUE_CLASS}>
                    {row.moistureResistanceTc.trim() || "—"}
                  </span>
                ) : moistureTcRequired ? (
                  <div className="mx-auto w-full min-w-0 max-w-[10rem]">
                    <InputWithInlineSuffix
                      suffix="s"
                      ariaLabel="TC chống thấm"
                      value={row.moistureResistanceTc}
                      disabled={disabled}
                      hasError={detailFieldErr("moistureResistanceTc")}
                      mode="text"
                      onChange={(next) => updateRow(index, { moistureResistanceTc: next })}
                      onBlur={blur}
                    />
                  </div>
                ) : (
                  <span className={PRODUCTION_INACTIVE_LABEL_CLASS}>—</span>
                )}
              </SubTd>
              <SubTd className={PRODUCTION_CELL_CLASS}>
                <div className="flex items-center justify-center">
                  <Bm02SubSelect
                    ariaLabel="Cán màng"
                    value={row.lamination}
                    options={LAMINATION_OPTIONS}
                    includeEmptyOption={false}
                    disabled={disabled}
                    hasError={detailFieldErr("lamination")}
                    onChange={(next) => {
                      const patch: Partial<Bm02LineItemDraft> = { lamination: next };
                      if (next === LAMINATION_NONE) patch.laminationTc = "";
                      updateRow(index, patch);
                    }}
                    onBlur={blur}
                  />
                </div>
              </SubTd>
              <SubTd className={PRODUCTION_CELL_CLASS}>
                {disabled ? (
                  <span className={PRODUCTION_READONLY_VALUE_CLASS}>
                    {row.laminationTc.trim() || "—"}
                  </span>
                ) : laminationTcRequired ? (
                  <input
                    className={`${inputClass} mx-auto h-9 min-w-[8rem] text-center text-xs ${detailFieldErr("laminationTc") ? errorClass : ""}`}
                    aria-label="TC cán màng"
                    placeholder="Ví dụ: Cán màng mờ, cán màng bóng..."
                    value={row.laminationTc}
                    onChange={(e) => updateRow(index, { laminationTc: e.target.value })}
                    onBlur={blur}
                  />
                ) : (
                  <span className={PRODUCTION_INACTIVE_LABEL_CLASS}>—</span>
                )}
              </SubTd>
              <SubTd className={PRODUCTION_CELL_CLASS}>
                {disabled ? (
                  <span className="block text-center text-[var(--color-text-body)]">
                    {row.outerCoating.trim() || "—"}
                  </span>
                ) : (
                  <input
                    className={`${inputClass} mx-auto h-9 min-w-[8rem] text-center text-xs ${detailFieldErr("outerCoating") ? errorClass : ""}`}
                    aria-label="Lớp phủ ngoài"
                    placeholder="Phủ bóng, phủ mờ, chống trượt..."
                    value={row.outerCoating}
                    onChange={(e) => {
                      const next = e.target.value;
                      const patch: Partial<Bm02LineItemDraft> = { outerCoating: next };
                      if (!next.trim()) patch.outerCoatingTc = "";
                      updateRow(index, patch);
                    }}
                    onBlur={blur}
                  />
                )}
              </SubTd>
              <SubTd className={PRODUCTION_CELL_CLASS}>
                {disabled ? (
                  <span className={PRODUCTION_READONLY_VALUE_CLASS}>
                    {row.outerCoatingTc.trim() || "—"}
                  </span>
                ) : outerCoatingTcRequired ? (
                  <input
                    className={`${inputClass} mx-auto h-9 min-w-[8rem] text-center text-xs ${detailFieldErr("outerCoatingTc") ? errorClass : ""}`}
                    aria-label="TC lớp phủ ngoài"
                    placeholder="Ví dụ: Độ bóng, góc trượt..."
                    value={row.outerCoatingTc}
                    onChange={(e) => updateRow(index, { outerCoatingTc: e.target.value })}
                    onBlur={blur}
                  />
                ) : (
                  <span className={PRODUCTION_INACTIVE_LABEL_CLASS}>—</span>
                )}
              </SubTd>
            </tr>
          </tbody>
        </table>
      </SubTable>

      <SubTable title="Đóng gói, vận chuyển">
        <table className={`${BM02_DETAIL_TABLE_CLASS} table-fixed max-lg:min-w-[20rem]`}>
          <colgroup>
            <col className="min-w-[4.5rem]" style={{ width: "20%" }} />
            <col className="min-w-[4.5rem]" style={{ width: "20%" }} />
            <col className="min-w-[4.5rem]" style={{ width: "20%" }} />
            <col className="min-w-[4.5rem]" style={{ width: "20%" }} />
            <col className="min-w-[4.5rem]" style={{ width: "20%" }} />
          </colgroup>
          <thead>
            <tr>
              <SubTh required={markRequired}>Số lượng thùng/bó, xấp</SubTh>
              <SubTh required={markRequired && row.palletStackStrapped}>Số lượng bó, xấp/pallet</SubTh>
              <SubTh>Chất xá/pallet</SubTh>
              <SubTh>Cột đai</SubTh>
              <SubTh>Cuốn màng co</SubTh>
            </tr>
          </thead>
          <tbody>
            <tr>
              <SubTd className="text-center align-middle">
                {disabled ? (
                  <span className="block text-center text-[var(--color-text-body)]">
                    {row.unitsPerBundle.trim() || "—"}
                  </span>
                ) : (
                  cellInput(
                    index,
                    lineNumber,
                    "unitsPerBundle",
                    row.unitsPerBundle,
                    "",
                    detailFieldErr("unitsPerBundle"),
                    true,
                  )
                )}
              </SubTd>
              <SubTd className="text-center align-middle">
                {row.palletStackStrapped && !disabled ? (
                  cellInput(
                    index,
                    lineNumber,
                    "bundlesPerPallet",
                    row.bundlesPerPallet,
                    "",
                    detailFieldErr("bundlesPerPallet"),
                    true,
                  )
                ) : (
                  <span
                    className={
                      !disabled && !row.palletStackStrapped
                        ? PACKAGING_QUANTITY_LABEL_MUTED_CLASS
                        : PACKAGING_QUANTITY_LABEL_CLASS
                    }
                  >
                    {row.palletStackStrapped ? row.bundlesPerPallet.trim() || "—" : "—"}
                  </span>
                )}
              </SubTd>
              <SubTd className="text-center align-middle">
                {(() => {
                  const palletModeLabel = row.palletStackStrapped ? "Chất pallet" : "Chất xá";
                  return (
                    <label
                      className={`flex flex-col items-center justify-center gap-0.5 text-xs ${disabled ? "" : "cursor-pointer"}`}
                    >
                      <input
                        type="checkbox"
                        disabled={disabled}
                        checked={row.palletStackStrapped}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          updateRow(index, {
                            palletStackStrapped: checked,
                            ...(checked ? {} : { palletColumnStrap: false, bundlesPerPallet: "" }),
                          });
                        }}
                        aria-label={palletModeLabel}
                      />
                      <span className={PACKAGING_CHECKBOX_CAPTION_CLASS}>({palletModeLabel})</span>
                    </label>
                  );
                })()}
              </SubTd>
              <SubTd className="text-center align-middle">
                {(() => {
                  const strapChecked = row.palletStackStrapped && row.palletColumnStrap;
                  const strapLabel = strapChecked ? "Có cột đai" : "Không cột đai";
                  return (
                    <label
                      className={`flex flex-col items-center justify-center gap-0.5 text-xs ${
                        disabled || !row.palletStackStrapped ? "" : "cursor-pointer"
                      }`}
                    >
                      <input
                        type="checkbox"
                        disabled={disabled || !row.palletStackStrapped}
                        checked={strapChecked}
                        onChange={(e) => updateRow(index, { palletColumnStrap: e.target.checked })}
                        aria-label={strapLabel}
                      />
                      <span className={PACKAGING_CHECKBOX_CAPTION_CLASS}>({strapLabel})</span>
                    </label>
                  );
                })()}
              </SubTd>
              <SubTd className="text-center align-middle">
                {(() => {
                  const shrinkChecked = row.shrinkWrap;
                  const shrinkLabel = shrinkChecked ? "Có cuốn màng co" : "Không cuốn màng co";
                  return (
                    <label
                      className={`flex flex-col items-center justify-center gap-0.5 text-xs ${disabled ? "" : "cursor-pointer"}`}
                    >
                      <input
                        type="checkbox"
                        disabled={disabled}
                        checked={shrinkChecked}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          updateRow(index, {
                            shrinkWrap: checked,
                            noShrinkWrap: checked ? false : row.noShrinkWrap,
                          });
                        }}
                        aria-label={shrinkLabel}
                      />
                      <span className={PACKAGING_CHECKBOX_CAPTION_CLASS}>({shrinkLabel})</span>
                    </label>
                  );
                })()}
              </SubTd>
            </tr>
          </tbody>
        </table>
      </SubTable>

      <div className="w-full min-w-0 max-w-full shrink-0 space-y-3">
        <CompactFormField
          label={BM02_FIELD_META.deliveryLocation?.label ?? "Địa điểm giao"}
          iconKind={BM02_FIELD_META.deliveryLocation?.iconKind ?? "address"}
          as="textarea"
          rows={2}
          controlTextSizeClass="text-xs"
          className="w-full min-w-0 max-w-full"
          errorHighlight={detailFieldErr("deliveryLocation")}
          value={row.deliveryLocation}
          disabled={disabled}
          onChange={(next) => updateRow(index, { deliveryLocation: next })}
          onBlur={blur}
        />

        <CompactFormField
          label={BM02_FIELD_META.salesLineNote?.label ?? "Ghi chú"}
          iconKind={BM02_FIELD_META.salesLineNote?.iconKind ?? "note"}
          as="textarea"
          rows={2}
          className="w-full min-w-0 max-w-full"
          controlTextSizeClass="text-xs"
          value={row.salesLineNote}
          disabled={disabled}
          onChange={(next) => updateRow(index, { salesLineNote: next })}
        />

        <SalesImageUpload
          embedded
          quotationCode={quotationCode ?? null}
          cycleId={attachmentCycleId}
          lineNumber={lineNumber}
          attachmentsCache={attachmentsCache}
          onAttachmentsChange={onAttachmentsChange}
          canMutate={Boolean(canUploadImages)}
          formValidForUpload={Boolean(formValidForUpload)}
          ensureQuotationCode={ensureQuotationForUpload}
        />
      </div>
      </div>
    </div>
  );
}

/** View chỉ đọc: onChange cố định để useCallback không đổi mỗi render. */
const noopLineItemsChange: (next: Bm02LineItemDraft[]) => void = () => {};

export function Bm02LineItemsView({
  rows,
  quotationCode = null,
  attachmentCycleId,
  loadLineSalesDetail,
}: Props) {
  const disabled = true;
  const onChange = noopLineItemsChange;
  const canUploadImages = false;
  const formValidForUpload = false;
  const ensureQuotationForUpload = undefined;
  const salesDraftSurface = false;
  const useSalesDraftChrome = salesDraftSurface && !disabled;
  const { viewportPx: pageStickyTopPx, cssPx: cssStickyTopPx } = useQuotePageStickyTops(!useSalesDraftChrome);
  const bm02ShellRef = useRef<HTMLDivElement | null>(null);
  const verticalScrollRef = useRef<HTMLDivElement | null>(null);
  const hScrollProxyRef = useRef<HTMLDivElement | null>(null);
  const hScrollSyncLockRef = useRef(false);
  const summaryRowMeasureRefs = useRef<(HTMLTableRowElement | null)[]>([]);
  const detailPanelRefs = useRef<Map<number, HTMLElement>>(new Map());
  const scrollDetailLineRef = useRef<number | null>(null);
  const theadRef = useRef<HTMLTableSectionElement | null>(null);
  const lineNumbers = rows.map((row) => row.lineNumber);
  const lineKey = lineNumbers.join(",");
  const theadPx = useBm02TheadHeight(theadRef);
  const pinLefts = useBm02PinColumnLefts(theadRef);
  const lastHorizontalScrollLeftRef = useRef(0);
  const [summaryRowHeights, setSummaryRowHeights] = useState<number[]>([]);
  const [frozenSummaryCount, setFrozenSummaryCount] = useState(0);
  const [activeDetailIndex, setActiveDetailIndex] = useState(-1);
  const [pinnedSummaryKey, setPinnedSummaryKey] = useState("");
  const pinnedSummaryIndexes = useMemo(
    () => new Set(pinnedSummaryKey ? pinnedSummaryKey.split(",").map(Number) : []),
    [pinnedSummaryKey],
  );
  const [expanded, setExpanded] = useState<Set<number>>(() => new Set());
  const [lineSalesLoad, setLineSalesLoad] = useState<Record<number, LineSalesLoadState>>({});
  const [lineSalesDetailByLine, setLineSalesDetailByLine] = useState<
    Record<number, QuotationLineItemSales>
  >({});
  const [attachmentsByLine, setAttachmentsByLine] = useState<Record<number, QuotationAttachment[]>>({});
  const rowsRef = useRef(rows);
  // Ref cập nhật sau commit (layout effect chạy trước mọi effect đọc ref), không ghi ref trong render.
  useLayoutEffect(() => {
    rowsRef.current = rows;
  });
  const displayRows = useMemo(() => {
    if (!disabled) return rows;
    return rows.map((row) => {
      const sales = lineSalesDetailByLine[row.lineNumber];
      return sales ? mergeLineSalesDetailIntoRow(row, sales) : row;
    });
  }, [rows, disabled, lineSalesDetailByLine]);

  // Đổi mã báo giá → reset toàn bộ theo mã ngay trong render (gate: chỉ reset theo quotationCode).
  const [stateForCode, setStateForCode] = useState(quotationCode);
  if (stateForCode !== quotationCode) {
    setStateForCode(quotationCode);
    setLineSalesDetailByLine({});
    setAttachmentsByLine({});
    setLineSalesLoad({});
    setExpanded(new Set());
  }

  // lineKey đổi → chỉ bỏ số dòng đã xóa, ngay trong render (gate: không reset toàn bộ theo lineKey).
  const [prunedForLineKey, setPrunedForLineKey] = useState(lineKey);
  if (prunedForLineKey !== lineKey) {
    setPrunedForLineKey(lineKey);
    const lineNumbers = new Set(
      lineKey
        .split(",")
        .map((part) => Number(part))
        .filter((n) => Number.isFinite(n)),
    );

    setExpanded((prev) => {
      let changed = false;
      const next = new Set<number>();
      for (const n of prev) {
        if (lineNumbers.has(n)) next.add(n);
        else changed = true;
      }
      return changed ? next : prev;
    });

    const pruneLineRecord = <T,>(prev: Record<number, T>): Record<number, T> => {
      if (lineNumbers.size === 0) {
        return Object.keys(prev).length === 0 ? prev : {};
      }
      let changed = false;
      const next: Record<number, T> = {};
      for (const [key, value] of Object.entries(prev)) {
        const lineNumber = Number(key);
        if (lineNumbers.has(lineNumber)) next[lineNumber] = value;
        else changed = true;
      }
      return changed ? next : prev;
    };

    setLineSalesDetailByLine(pruneLineRecord);
    setAttachmentsByLine(pruneLineRecord);
    setLineSalesLoad(pruneLineRecord);
  }
  const lineSalesLoadRef = useRef(lineSalesLoad);
  useLayoutEffect(() => {
    lineSalesLoadRef.current = lineSalesLoad;
  });
  const [collapsedDetailHint, setCollapsedDetailHint] = useState<{
    lineNumber: number;
    top: number;
    left: number;
  } | null>(null);
  const expandedKey = useMemo(
    () =>
      rows
        .filter((row) => expanded.has(row.lineNumber))
        .map((row) => row.lineNumber)
        .join(","),
    [expanded, rows],
  );
  const [productionColWidthsRem, setProductionColWidthsRem] = useState<number[]>(() => [
    ...PRODUCTION_COL_DEFAULT_REM,
  ]);
  const [hScrollOverlay, setHScrollOverlay] = useState<{
    width: number;
    scrollWidth: number;
  } | null>(null);
  const hScrollOverlayRef = useRef(hScrollOverlay);
  useLayoutEffect(() => {
    hScrollOverlayRef.current = hScrollOverlay;
  });

  useEffect(() => {
    summaryRowMeasureRefs.current.length = rows.length;
  }, [rows.length]);

  const measureSummaryHeights = theadPx > 0;

  // Ngừng đo chiều cao dòng → xóa số đo ngay trong render.
  const [measuredHeightsWhen, setMeasuredHeightsWhen] = useState(measureSummaryHeights);
  if (measuredHeightsWhen !== measureSummaryHeights) {
    setMeasuredHeightsWhen(measureSummaryHeights);
    if (!measureSummaryHeights) setSummaryRowHeights([]);
  }

  useEffect(() => {
    if (!measureSummaryHeights) return;
    const measureAll = () => {
      setSummaryRowHeights(
        summaryRowMeasureRefs.current.map((rowEl) =>
          rowEl ? Math.ceil(rowEl.getBoundingClientRect().height) : SUMMARY_ROW_H,
        ),
      );
    };
    measureAll();
    const observers: ResizeObserver[] = [];
    summaryRowMeasureRefs.current.forEach((rowEl) => {
      if (!rowEl) return;
      const ro = new ResizeObserver(measureAll);
      ro.observe(rowEl);
      observers.push(ro);
    });
    return () => observers.forEach((observer) => observer.disconnect());
  }, [measureSummaryHeights, lineKey, theadPx]);

  const updateHorizontalScrollChrome = useCallback((_activeIndex: number) => {
    if (useSalesDraftChrome) {
      setHScrollOverlay(null);
      return;
    }
    const shell = bm02ShellRef.current;
    const scrollport = verticalScrollRef.current;
    if (!shell || !scrollport) return;

    const { clientW, scrollW } = bm02HorizontalScrollMetrics(scrollport);
    if (scrollW <= clientW + 2) {
      setHScrollOverlay(null);
      return;
    }

    const clip = bm02ViewportClip(scrollport);
    if (clip.height <= 0) {
      setHScrollOverlay(null);
      return;
    }

    setHScrollOverlay((prev) => {
      if (prev?.width === shell.clientWidth && prev.scrollWidth === scrollW) return prev;
      return { width: shell.clientWidth, scrollWidth: scrollW };
    });

    const proxy = hScrollProxyRef.current;
    if (proxy && !hScrollSyncLockRef.current) {
      proxy.style.width = `${clientW}px`;
      proxy.style.maxWidth = `${clientW}px`;
      const inner = proxy.firstElementChild as HTMLElement | null;
      if (inner) inner.style.width = `${scrollW}px`;
      if (Math.abs(proxy.scrollLeft - scrollport.scrollLeft) > 1) {
        hScrollSyncLockRef.current = true;
        proxy.scrollLeft = scrollport.scrollLeft;
        hScrollSyncLockRef.current = false;
      }
    }
  }, [useSalesDraftChrome]);

  const onHScrollProxyScroll = useCallback(() => {
    const container = verticalScrollRef.current;
    const proxy = hScrollProxyRef.current;
    if (!container || !proxy || hScrollSyncLockRef.current) return;
    hScrollSyncLockRef.current = true;
    container.scrollLeft = proxy.scrollLeft;
    updateChevronParallax(container, lastHorizontalScrollLeftRef);
    hScrollSyncLockRef.current = false;
  }, []);

  const resizeProductionCol = (colIndex: number, widthRem: number) => {
    setProductionColWidthsRem((prev) => {
      const next = [...prev];
      next[colIndex] = Math.max(PRODUCTION_COL_MIN_REM, widthRem);
      return next;
    });
  };

  const frozenStackHeightPx = useMemo(() => {
    if (theadPx <= 0) return 0;
    let sum = theadPx;
    for (let i = 0; i < frozenSummaryCount; i += 1) sum += summaryRowHeightAt(summaryRowHeights, i);
    return sum;
  }, [theadPx, frozenSummaryCount, summaryRowHeights]);

  const syncScrollState = useCallback(() => {
    if (useSalesDraftChrome) {
      setFrozenSummaryCount(0);
      setActiveDetailIndex(-1);
      setHScrollOverlay(null);
      return;
    }
    const container = verticalScrollRef.current;
    if (!container) return;
    const chromeBelowHeadPx =
      hScrollOverlayRef.current && theadPx > 0 ? BM02_HSCROLL_PROXY_HEIGHT_PX : 0;
    const next = recomputeBm02ScrollState(
      container,
      rows,
      expanded,
      theadPx,
      chromeBelowHeadPx,
      pageStickyTopPx,
      summaryRowHeights,
      summaryRowMeasureRefs.current,
      detailPanelRefs.current,
    );
    setFrozenSummaryCount((prev) => (prev === next.frozenCount ? prev : next.frozenCount));
    setActiveDetailIndex((prev) => (prev === next.activeIndex ? prev : next.activeIndex));
    setPinnedSummaryKey((prev) => (prev === next.pinnedKey ? prev : next.pinnedKey));
    updateHorizontalScrollChrome(next.activeIndex);
  }, [
    useSalesDraftChrome,
    expanded,
    rows,
    theadPx,
    summaryRowHeights,
    pageStickyTopPx,
    updateHorizontalScrollChrome,
  ]);

  const syncProxyFromContainer = useCallback(() => {
    const container = verticalScrollRef.current;
    const proxy = hScrollProxyRef.current;
    if (!container || !proxy || hScrollSyncLockRef.current) return;
    if (Math.abs(proxy.scrollLeft - container.scrollLeft) <= 1) return;
    hScrollSyncLockRef.current = true;
    proxy.scrollLeft = container.scrollLeft;
    hScrollSyncLockRef.current = false;
  }, []);

  useEffect(() => {
    syncScrollState();
    const container = verticalScrollRef.current;
    if (!container) return;
    let raf = 0;
    const onScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        updateChevronParallax(container, lastHorizontalScrollLeftRef);
        syncProxyFromContainer();
        syncScrollState();
      });
    };
    updateChevronParallax(container, lastHorizontalScrollLeftRef);
    container.addEventListener("scroll", onScroll, { passive: true });
    const scrollRoot = container.closest("main");
    scrollRoot?.addEventListener("scroll", onScroll, { passive: true });
    const ro = new ResizeObserver(() => syncScrollState());
    ro.observe(container);
    return () => {
      cancelAnimationFrame(raf);
      container.removeEventListener("scroll", onScroll);
      scrollRoot?.removeEventListener("scroll", onScroll);
      ro.disconnect();
    };
  }, [syncScrollState, syncProxyFromContainer, lineKey, expandedKey, summaryRowHeights, theadPx, productionColWidthsRem]);

  useLayoutEffect(() => {
    const lineNumber = scrollDetailLineRef.current;
    if (lineNumber == null || !expanded.has(lineNumber)) return;
    scrollDetailLineRef.current = null;

    const container = verticalScrollRef.current;
    const detailEl = detailPanelRefs.current.get(lineNumber);
    if (!container || !detailEl) return;

    const gap = 8;
    const containerTop = container.getBoundingClientRect().top;
    const targetTop = containerTop + frozenStackHeightPx + gap;
    const panelTop = detailEl.getBoundingClientRect().top;
    const panelBottom = detailEl.getBoundingClientRect().bottom;
    const viewBottom = bm02ViewportClip(container).bottom;

    const needsScroll = panelTop < targetTop - 2 || panelBottom > viewBottom - 4;
    if (!needsScroll) return;

    const smooth = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const delta = panelTop < targetTop - 2 ? panelTop - targetTop : panelBottom - viewBottom + 4;
    window.scrollBy({ top: delta, behavior: smooth ? "smooth" : "auto" });
    requestAnimationFrame(syncScrollState);
  }, [expanded, frozenStackHeightPx, syncScrollState]);

  const fetchLineSalesDetail = useCallback(
    (lineNumber: number) => {
      if (loadLineSalesDetail) return loadLineSalesDetail(lineNumber);
      if (!quotationCode) {
        return Promise.reject(new Error("Thiếu mã báo giá."));
      }
      return fetchQuotationLineSalesCached(quotationCode, lineNumber);
    },
    [loadLineSalesDetail, quotationCode],
  );

  const queueLineSalesDetailLoad = useCallback(
    (lineNumber: number) => {
      if (!quotationCode && !loadLineSalesDetail) return;
      const status = lineSalesLoadRef.current[lineNumber];
      if (status === "loading" || status === "loaded") return;

      setLineSalesLoad((prev) => ({ ...prev, [lineNumber]: "loading" }));

      void fetchLineSalesDetail(lineNumber)
        .then((sales) => {
          setAttachmentsByLine((prev) => ({ ...prev, [lineNumber]: sales.attachments ?? [] }));
          if (disabled) {
            setLineSalesDetailByLine((prev) => ({ ...prev, [lineNumber]: sales }));
          } else {
            onChange(
              rowsRef.current.map((row) =>
                row.lineNumber === lineNumber ? mergeLineSalesDetailIntoRow(row, sales) : row,
              ),
            );
          }
          setLineSalesLoad((prev) => ({ ...prev, [lineNumber]: "loaded" }));
          requestAnimationFrame(() => syncScrollState());
        })
        .catch(() => {
          setLineSalesLoad((prev) => ({ ...prev, [lineNumber]: "error" }));
        });
    },
    [disabled, fetchLineSalesDetail, loadLineSalesDetail, onChange, quotationCode, syncScrollState],
  );

  const toggleExpanded = (lineNumber: number) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(lineNumber)) {
        next.delete(lineNumber);
        scrollDetailLineRef.current = null;
      } else {
        next.add(lineNumber);
        scrollDetailLineRef.current = lineNumber;
        queueLineSalesDetailLoad(lineNumber);
      }
      return next;
    });
  };

  const updateRow = (index: number, patch: Partial<Bm02LineItemDraft>) => {
    onChange(rows.map((row, i) => (i === index ? { ...row, ...patch } : row)));
  };

  const emitFieldBlur = (lineNumber: number) => {
    void lineNumber;
  };

  const addRow = () => {
    onChange([...rows, emptyBm02LineItemDraft(rows.length + 1)]);
  };

  const removeRow = (index: number) => {
    if (rows.length <= 1) return;
    const removedLine = rows[index]?.lineNumber;
    onChange(
      rows
        .filter((_, i) => i !== index)
        .map((row, i) => ({
          ...row,
          lineNumber: i + 1,
          itemCode: emptyBm02LineItemDraft(i + 1).itemCode,
        })),
    );
    if (removedLine != null) {
      setExpanded((prev) => {
        const next = new Set(prev);
        next.delete(removedLine);
        return next;
      });
    }
  };

  const cellInput = (
    index: number,
    lineNumber: number,
    field: keyof Bm02LineItemDraft,
    value: string,
    extraClass = "",
    showError = false,
    numericOnly = false,
  ) =>
    disabled ? (
      <span className={`block min-w-0 text-sm text-[var(--color-text-body)] ${extraClass}`}>
        {(field === "fluteType" ? value.toUpperCase() : value).trim() || "—"}
      </span>
    ) : (
    <input
      className={`${inputClass} ${extraClass} ${showError ? errorClass : ""}`}
      value={field === "fluteType" ? value.toUpperCase() : value}
      inputMode={numericOnly ? "numeric" : undefined}
      maxLength={field === "itemName" || field === "paperStructureNote" ? undefined : 32}
      onChange={(e) => {
        let next = numericOnly ? e.target.value.replace(/\D/g, "") : e.target.value;
        if (field === "fluteType") {
          next = next.replace(/[^a-zA-Z]/g, "").toUpperCase();
        }
        updateRow(index, { [field]: next } as Partial<Bm02LineItemDraft>);
      }}
      onBlur={() => emitFieldBlur(lineNumber)}
    />
  );

  const showActions = !disabled;
  const mainCols = bm02MainColumnCount(showActions);
  const summaryColCount = showActions ? mainCols + 1 : mainCols;
  const summaryTableMinW = showActions ? BM02_SUMMARY_TABLE_MIN_W.edit : BM02_SUMMARY_TABLE_MIN_W.view;
  const summaryChromeBelowHeadPx =
    hScrollOverlay && theadPx > 0 ? BM02_HSCROLL_PROXY_HEIGHT_PX : 0;

  return (
    <div className={`w-full min-w-0 max-w-full space-y-4 ${useSalesDraftChrome ? "bm02-editor-mutate" : ""}`}>
      <div className="w-full min-w-0 max-w-full">
        <div ref={bm02ShellRef} className="relative w-full min-w-0 max-w-full">
        <div
          ref={verticalScrollRef}
          className="bm02-table-scroll w-full min-w-0 max-w-full rounded-[var(--radius-sm)] border border-[var(--color-border)]"
          aria-label="Bảng quy cách sản phẩm"
          style={
            {
              ["--bm02-thead-px" as string]: `${theadPx > 0 ? theadPx : 40}px`,
              ["--bm02-page-sticky-top" as string]: `${cssStickyTopPx}px`,
            } as CSSProperties
          }
        >
          <div className="bm02-table-scroll-track" style={{ minWidth: "100%", width: summaryTableMinW }}>
            <table
              className="bm02-summary-head-table w-full table-fixed border-separate border-spacing-0 text-left text-xs"
              style={{
                minWidth: summaryTableMinW,
                position: "sticky",
                top: cssStickyTopPx,
                zIndex: THEAD_Z,
              }}
            >
              <Bm02MainTableColGroup showActions={showActions} />
              <TableMainHead
                showActions={showActions}
                showRequiredInHeader={!disabled}
                theadRef={theadRef}
                pinLefts={pinLefts}
                pageStickyTopPx={cssStickyTopPx}
              />
            </table>
            {hScrollOverlay ? (
              <div
                ref={hScrollProxyRef}
                className="bm02-hscroll-proxy bm02-hscroll-proxy--under-thead pointer-events-auto touch-pan-x"
                onScroll={onHScrollProxyScroll}
                role="scrollbar"
                aria-orientation="horizontal"
                aria-label="Cuộn ngang bảng tóm tắt"
              >
                <div
                  className="bm02-hscroll-proxy-spacer"
                  style={{ width: hScrollOverlay.scrollWidth, height: 1 }}
                />
              </div>
            ) : null}
            <table
              className="bm02-summary-body-table w-full table-fixed border-separate border-spacing-0 text-left text-xs"
              style={{ minWidth: summaryTableMinW }}
            >
              <Bm02MainTableColGroup showActions={showActions} />
              <tbody>
              {displayRows.map((row, index) => {
                const isOpen = expanded.has(row.lineNumber);
                const freezeInStack = theadPx > 0 && index < frozenSummaryCount;
                const stackTopPx = stackTopForSummary(
                  cssStickyTopPx,
                  theadPx,
                  summaryRowHeights,
                  index,
                  summaryChromeBelowHeadPx,
                );
                const isPinned = freezeInStack && pinnedSummaryIndexes.has(index);
                const highlighted = activeDetailIndex === index;
                const skuBlockEnd = !isOpen;
                const showCollapsedDetailHint = bm02ShowCollapsedDetailHint(row, disabled, isOpen);
                return (
                  <Fragment key={row.lineNumber}>
                    <tr
                      ref={(el) => {
                        summaryRowMeasureRefs.current[index] = el;
                      }}
                      className={`bm02-line-summary${showCollapsedDetailHint ? " bm02-detail-hint" : ""}`}
                      style={theadPx > 0 && summaryRowHeights.length === 0 ? { height: SUMMARY_ROW_H } : undefined}
                      data-pinned={isPinned || undefined}
                      data-active={highlighted || undefined}
                      onMouseEnter={(event) => {
                        if (!showCollapsedDetailHint) return;
                        const rect = event.currentTarget.getBoundingClientRect();
                        setCollapsedDetailHint({
                          lineNumber: row.lineNumber,
                          top: rect.bottom + 6,
                          left: rect.left + rect.width / 2,
                        });
                      }}
                      onMouseLeave={() => {
                        setCollapsedDetailHint((current) =>
                          current?.lineNumber === row.lineNumber ? null : current,
                        );
                      }}
                    >
                      <Bm02SummaryCells
                        row={row}
                        index={index}
                        stackIndex={index}
                        stackTopPx={stackTopPx}
                        pinLefts={pinLefts}
                        isOpen={isOpen}
                        isPinned={isPinned}
                        freezeInStack={freezeInStack}
                        highlighted={highlighted}
                        skuBlockEnd={skuBlockEnd}
                        showActions={showActions}
                        rowsCount={rows.length}
                        disabled={disabled}
                        onToggle={() => toggleExpanded(row.lineNumber)}
                        onRemove={() => removeRow(index)}
                        cellInput={cellInput}
                        updateRow={updateRow}
                        onFieldBlur={emitFieldBlur}
                      />
                    </tr>
                    {isOpen ? (
                      <tr>
                        <td colSpan={summaryColCount} className="border-0 p-0">
                          <div
                            ref={(el) => {
                              if (el) detailPanelRefs.current.set(row.lineNumber, el);
                              else detailPanelRefs.current.delete(row.lineNumber);
                            }}
                            className={`bm02-detail-panel border-t border-[var(--color-border)] bg-[#faf7f4] ${SKU_BLOCK_END_CLASS}`}
                          >
                            <ExpandedRowPanel
                              row={row}
                              index={index}
                              disabled={disabled}
                              cellInput={cellInput}
                              updateRow={updateRow}
                              productionColWidthsRem={productionColWidthsRem}
                              onProductionColResize={resizeProductionCol}
                              quotationCode={quotationCode}
                              attachmentCycleId={attachmentCycleId}
                              canUploadImages={canUploadImages}
                              formValidForUpload={formValidForUpload}
                              ensureQuotationForUpload={ensureQuotationForUpload}
                              onFieldBlur={() => emitFieldBlur(row.lineNumber)}
                              valuesLoading={lineSalesLoad[row.lineNumber] === "loading"}
                              attachmentsCache={
                                row.lineNumber in attachmentsByLine
                                  ? attachmentsByLine[row.lineNumber]
                                  : undefined
                              }
                              salesDetail={disabled ? lineSalesDetailByLine[row.lineNumber] : undefined}
                              onAttachmentsChange={(line, items) => {
                                if (quotationCode) patchQuotationLineSalesAttachments(quotationCode, line, items);
                                setAttachmentsByLine((prev) => ({ ...prev, [line]: items }));
                              }}
                              detailLoadError={lineSalesLoad[row.lineNumber] === "error"}
                              onRetryLoadDetail={() => {
                                setLineSalesLoad((prev) => {
                                  const next = { ...prev };
                                  delete next[row.lineNumber];
                                  return next;
                                });
                                queueLineSalesDetailLoad(row.lineNumber);
                              }}
                            />
                          </div>
                        </td>
                      </tr>
                    ) : null}
                  </Fragment>
                );
              })}
              </tbody>
            </table>
          </div>
        </div>
        </div>
      </div>

      {!disabled ? (
        <div className="flex w-full min-w-0 max-w-full shrink-0 justify-end">
          <CircleIconButton label="Thêm dòng SKU" variant="add" onClick={addRow} />
        </div>
      ) : null}

      {!disabled && collapsedDetailHint
        ? createPortal(
            <div
              role="tooltip"
              className="pointer-events-none fixed z-[1000] max-w-[min(20rem,calc(100vw-1.5rem))] -translate-x-1/2 rounded border border-[#fecaca] bg-white px-2.5 py-1.5 text-center text-xs font-semibold leading-snug text-[var(--color-semantic-error)] shadow-md"
              style={{ top: collapsedDetailHint.top, left: collapsedDetailHint.left }}
            >
              {BM02_COLLAPSED_DETAIL_INVALID_TOOLTIP}
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}
