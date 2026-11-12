import {
  Fragment,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
  type RefObject,
} from "react";
import { CircleIconButton, CollapseChevron } from "../../components/ui/CollapsibleSection";
import { HoverTooltip } from "../../components/ui/HoverTooltip";
import { SkeletonBar } from "../../components/ui/Skeleton";
import {
  emptyBm02LineItemDraft,
  INK_COVERAGE_OPTIONS,
  type Bm02LineItemDraft,
  type InkCoverageBand,
  type LineItemValidation,
} from "../../lib/bm02LineItems";

const inputClass =
  "h-9 w-full min-w-0 rounded border border-[#d1d5db] px-1.5 text-sm disabled:bg-[#f9fafb] disabled:text-[#6b7280]";
const dimNumericClass =
  "h-8 w-[3rem] max-w-[3rem] min-w-[3rem] rounded border border-[#d1d5db] px-0.5 text-center text-xs tabular-nums disabled:bg-[#f9fafb] disabled:text-[#6b7280]";
const DIM_PLACEHOLDERS = ["D", "R", "C"] as const;
const errorClass = "border-[#ef4444] bg-[#fef2f2]";
const idxCol = "w-[2.25rem] min-w-[2.25rem] max-w-[2.25rem] text-center tabular-nums";
const collapseCol = "w-9 min-w-[2.25rem] max-w-[2.25rem]";
const narrowCol = "w-[4.75rem] min-w-[4rem]";
const midCol = "min-w-[8rem]";
const dimCol = "min-w-[7.5rem]";
const MAIN_COL_COUNT = 10;
const SKELETON_ROW_COUNT = 4;
/** Chiều cao cố định một hàng summary (input h-9) — dùng stack sticky */
const SUMMARY_ROW_H = 40;
const THEAD_Z = 100;

const SUMMARY_STICKY_TRANSITION =
  "bm02-summary-sticky transition-[box-shadow,border-color] duration-[180ms] ease-out motion-reduce:transition-none";

function summaryStickyStyle(stackIndex: number, theadPx: number): CSSProperties {
  return {
    position: "sticky",
    top: theadPx + stackIndex * SUMMARY_ROW_H,
    zIndex: THEAD_Z - 60 + stackIndex,
    background: "#ffffff",
  };
}

function pinnedSurfaceClass(pinned: boolean): string {
  return pinned
    ? "border-b border-[var(--color-border)] shadow-[0_4px_12px_rgba(15,23,42,0.12)] motion-reduce:shadow-[0_1px_0_rgba(15,23,42,0.08)]"
    : "";
}

function useBm02StickyStack(
  scrollRef: RefObject<HTMLDivElement | null>,
  theadRef: RefObject<HTMLTableSectionElement | null>,
  lineNumbers: number[],
) {
  const [theadPx, setTheadPx] = useState(0);
  const sentinelRefs = useRef<(HTMLDivElement | null)[]>([]);
  const [pinned, setPinned] = useState<Set<number>>(() => new Set());
  const lineKey = lineNumbers.join(",");

  useEffect(() => {
    const thead = theadRef.current;
    if (!thead) return;
    const measure = () => setTheadPx(Math.ceil(thead.getBoundingClientRect().height));
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(thead);
    return () => ro.disconnect();
  }, [theadRef]);

  useEffect(() => {
    sentinelRefs.current.length = lineNumbers.length;
  }, [lineKey, lineNumbers.length]);

  useEffect(() => {
    const root = scrollRef.current;
    if (!root || theadPx <= 0 || lineNumbers.length === 0) return;
    const observers: IntersectionObserver[] = [];
    lineNumbers.forEach((lineNumber, index) => {
      const sentinel = sentinelRefs.current[index];
      if (!sentinel) return;
      const observer = new IntersectionObserver(
        ([entry]) => {
          if (!entry) return;
          setPinned((prev) => {
            const next = new Set(prev);
            if (entry.intersectionRatio === 0) next.add(lineNumber);
            else next.delete(lineNumber);
            return next;
          });
        },
        { root, rootMargin: `-${theadPx}px 0px 0px 0px`, threshold: 0 },
      );
      observer.observe(sentinel);
      observers.push(observer);
    });
    return () => observers.forEach((observer) => observer.disconnect());
  }, [scrollRef, lineKey, theadPx, lineNumbers]);

  return { theadPx, sentinelRefs, pinned };
}

type Props = {
  rows: Bm02LineItemDraft[];
  onChange: (rows: Bm02LineItemDraft[]) => void;
  disabled?: boolean;
  validation?: LineItemValidation[];
};

function rowHasError(validation: LineItemValidation[] | undefined, lineNumber: number, field: string): boolean {
  return Boolean(validation?.some((v) => v.lineNumber === lineNumber && v.fields.includes(field)));
}

function Th({
  children,
  className = "",
  tip,
  center = true,
}: {
  children: ReactNode;
  className?: string;
  tip?: string;
  center?: boolean;
}) {
  const cell = (
    <th
      className={`border-b px-1 py-2 align-bottom whitespace-normal ${center ? "text-center" : ""} ${className}`}
    >
      {children}
    </th>
  );
  if (!tip) return cell;
  return <HoverTooltip title={tip}>{cell}</HoverTooltip>;
}

function mainColSpan(showActions: boolean): number {
  return showActions ? MAIN_COL_COUNT + 1 : MAIN_COL_COUNT;
}

function TableMainHead({
  showActions,
  theadRef,
}: {
  showActions?: boolean;
  theadRef?: RefObject<HTMLTableSectionElement | null>;
}) {
  return (
    <thead
      ref={theadRef}
      className="sticky top-0 z-[100] bg-[#faf7f4] font-semibold text-[var(--color-text-muted)] shadow-[0_1px_0_0_var(--color-border)]"
    >
      <tr>
        <th className={`border-b px-0 py-2 ${collapseCol}`} aria-label="Mở rộng dòng" />
        <Th className={idxCol}>#</Th>
        <Th className={narrowCol}>FG code</Th>
        <Th className={narrowCol}>SAP code</Th>
        <Th className={midCol}>Tên sản phẩm *</Th>
        <Th className={narrowCol}>Số lượng *</Th>
        <Th className={dimCol}>Lọt lòng (mm)</Th>
        <Th className={dimCol}>Phủ bì (mm)</Th>
        <Th className={narrowCol}>Lớp *</Th>
        <Th className={narrowCol}>Sóng *</Th>
        {showActions ? <th className="w-12 border-b px-1 py-2" /> : null}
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
            <td key={colIndex} className="px-1 py-2">
              {colIndex === 0 ? (
                <SkeletonBar preset="icon" className="mx-auto" />
              ) : (
                <SkeletonBar preset="bar" className="h-7 w-full min-w-[2.5rem]" />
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
          className="max-h-[min(70vh,520px)] overflow-auto rounded border border-[var(--color-border)]"
          aria-label="Bảng quy cách sản phẩm"
        >
          <table className="w-full border-separate border-spacing-0 text-left text-xs">
            <TableMainHead />
            <SkeletonBody colCount={MAIN_COL_COUNT} />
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
  lineNumber,
  disabled,
  validation,
  errorFields,
  dimKind,
  onPatch,
}: {
  length: string;
  width: string;
  height: string;
  lengthKey: keyof Bm02LineItemDraft;
  widthKey: keyof Bm02LineItemDraft;
  heightKey: keyof Bm02LineItemDraft;
  index: number;
  lineNumber: number;
  disabled?: boolean;
  validation?: LineItemValidation[];
  errorFields: string[];
  dimKind: "inner" | "outer";
  onPatch: (index: number, patch: Partial<Bm02LineItemDraft>) => void;
}) {
  const hasErr = errorFields.some((f) => rowHasError(validation, lineNumber, f));
  const errClass = hasErr ? errorClass : "";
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
              inputMode="numeric"
              maxLength={5}
              placeholder={placeholder}
              onChange={(e) => {
                const digits = e.target.value.replace(/\D/g, "").slice(0, 5);
                onPatch(index, { [field]: digits } as Partial<Bm02LineItemDraft>);
              }}
              aria-label={tip}
            />
          </HoverTooltip>
        </Fragment>
      ))}
    </div>
  );
}

function SubTable({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-[var(--color-text-muted)]">{title}</p>
      <div className="overflow-x-auto rounded border border-[var(--color-border)] bg-white">{children}</div>
    </div>
  );
}

function SubTh({ children }: { children: ReactNode }) {
  return (
    <th className="border-b border-[var(--color-border)] bg-[#fdfcfb] px-2 py-1.5 text-left font-semibold text-[var(--color-text-muted)]">
      {children}
    </th>
  );
}

function SubTd({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <td className={`border-t border-[var(--color-border)] px-2 py-1.5 align-top ${className}`}>{children}</td>;
}

function InkCoverageCells({
  band,
  disabled,
  onSelect,
}: {
  band: InkCoverageBand | "";
  disabled?: boolean;
  onSelect: (value: InkCoverageBand) => void;
}) {
  return (
  <>
    {INK_COVERAGE_OPTIONS.map((opt) => {
      const active = band === opt.value;
      if (disabled) {
        return (
          <SubTd key={opt.value} className={`text-center ${active ? "bg-[#ecfdf5] font-semibold text-[var(--color-text-strong)]" : ""}`}>
            {active ? "✓" : "—"}
          </SubTd>
        );
      }
      return (
        <SubTd key={opt.value} className="text-center">
          <button
            type="button"
            className={`h-8 w-full min-w-[3rem] rounded border text-xs ${
              active
                ? "border-[var(--color-action-primary)] bg-[#eff6ff] font-semibold text-[var(--color-action-primary)]"
                : "border-[var(--color-border)] bg-white text-[var(--color-text-muted)] hover:bg-[#f9fafb]"
            }`}
            aria-pressed={active}
            onClick={() => onSelect(opt.value)}
          >
            {opt.label}
          </button>
        </SubTd>
      );
    })}
  </>
  );
}

type SummaryCellsProps = {
  row: Bm02LineItemDraft;
  index: number;
  stackIndex: number;
  theadPx: number;
  isOpen: boolean;
  isPinned: boolean;
  sentinelRef: (el: HTMLDivElement | null) => void;
  showActions: boolean;
  rowsCount: number;
  disabled?: boolean;
  validation?: LineItemValidation[];
  onToggle: () => void;
  onRemove: () => void;
  cellInput: (
    index: number,
    lineNumber: number,
    field: keyof Bm02LineItemDraft,
    value: string,
    extraClass?: string,
    errorFields?: string[],
  ) => ReactNode;
  updateRow: (index: number, patch: Partial<Bm02LineItemDraft>) => void;
};

function stickyTd(
  stackIndex: number,
  theadPx: number,
  isPinned: boolean,
  baseClass: string,
  stackEnabled: boolean,
): { className: string; style: CSSProperties } {
  if (!stackEnabled) {
    return { className: baseClass, style: {} };
  }
  return {
    className: `${SUMMARY_STICKY_TRANSITION} ${pinnedSurfaceClass(isPinned)} ${baseClass}`,
    style: summaryStickyStyle(stackIndex, theadPx),
  };
}

function Bm02SummaryCells({
  row,
  index,
  stackIndex,
  theadPx,
  isOpen,
  isPinned,
  sentinelRef,
  showActions,
  rowsCount,
  disabled,
  validation,
  onToggle,
  onRemove,
  cellInput,
  updateRow,
}: SummaryCellsProps) {
  const lineNumber = row.lineNumber;
  const stackEnabled = theadPx > 0;
  const collapse = stickyTd(
    stackIndex,
    theadPx,
    isPinned,
    `relative px-0 py-0 text-center align-middle ${collapseCol}`,
    stackEnabled,
  );
  return (
  <>
    <td className={collapse.className} style={collapse.style}>
      <div
        ref={sentinelRef}
        className="pointer-events-none absolute top-0 left-0 h-px w-full -translate-y-px"
        aria-hidden
      />
      <button
        type="button"
        className="inline-flex h-9 w-8 cursor-pointer items-center justify-center rounded text-[var(--color-text-muted)] hover:bg-[#f3f4f6]"
        aria-expanded={isOpen}
        aria-label={isOpen ? "Thu gọn dòng" : "Mở rộng dòng"}
        onClick={onToggle}
      >
        <CollapseChevron open={isOpen} />
      </button>
    </td>
    {(
      [
        {
          key: "num",
          className: `px-1 py-0 font-medium align-middle ${idxCol}`,
          content: row.lineNumber,
        },
        {
          key: "fg",
          className: `p-0.5 align-middle ${narrowCol}`,
          content: cellInput(index, lineNumber, "fgCode", row.fgCode),
        },
        {
          key: "sap",
          className: `p-0.5 align-middle ${narrowCol}`,
          content: cellInput(index, lineNumber, "sapCode", row.sapCode),
        },
        {
          key: "name",
          className: `p-0.5 align-middle ${midCol}`,
          content: cellInput(index, lineNumber, "itemName", row.itemName, "", ["itemName"]),
        },
        {
          key: "qty",
          className: `p-0.5 align-middle ${narrowCol}`,
          content: cellInput(index, lineNumber, "quantity", row.quantity, "", ["quantity"]),
        },
        {
          key: "inner",
          className: `p-0.5 align-middle ${dimCol}`,
          content: (
            <DimTripleInput
              length={row.innerLengthMm}
              width={row.innerWidthMm}
              height={row.innerHeightMm}
              lengthKey="innerLengthMm"
              widthKey="innerWidthMm"
              heightKey="innerHeightMm"
              index={index}
              lineNumber={lineNumber}
              disabled={disabled}
              validation={validation}
              errorFields={["innerLengthMm", "innerWidthMm", "innerHeightMm", "dimensions"]}
              dimKind="inner"
              onPatch={updateRow}
            />
          ),
        },
        {
          key: "outer",
          className: `p-0.5 align-middle ${dimCol}`,
          content: (
            <DimTripleInput
              length={row.outerLengthMm}
              width={row.outerWidthMm}
              height={row.outerHeightMm}
              lengthKey="outerLengthMm"
              widthKey="outerWidthMm"
              heightKey="outerHeightMm"
              index={index}
              lineNumber={lineNumber}
              disabled={disabled}
              validation={validation}
              errorFields={["outerLengthMm", "outerWidthMm", "outerHeightMm", "dimensions"]}
              dimKind="outer"
              onPatch={updateRow}
            />
          ),
        },
        {
          key: "layer",
          className: `p-0.5 align-middle ${narrowCol}`,
          content: cellInput(index, lineNumber, "layerCount", row.layerCount, "", ["layerCount"]),
        },
        {
          key: "flute",
          className: `p-0.5 align-middle ${narrowCol}`,
          content: cellInput(index, lineNumber, "fluteType", row.fluteType, "", ["fluteType"]),
        },
      ] as const
    ).map(({ key, className, content }) => {
      const cell = stickyTd(stackIndex, theadPx, isPinned, className, stackEnabled);
      return (
        <td key={key} className={cell.className} style={cell.style}>
          {content}
        </td>
      );
    })}
    {showActions ? (
      (() => {
        const cell = stickyTd(stackIndex, theadPx, isPinned, "p-0.5 text-center align-middle", stackEnabled);
        return (
          <td className={cell.className} style={cell.style}>
            <CircleIconButton
              label="Xóa dòng"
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

function ExpandedRowPanel({
  row,
  index,
  disabled,
  cellInput,
  updateRow,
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
    errorFields?: string[],
  ) => ReactNode;
  updateRow: (index: number, patch: Partial<Bm02LineItemDraft>) => void;
}) {
  const lineNumber = row.lineNumber;

  const checkbox = (checked: boolean, onChange: (next: boolean) => void, label: string) => (
    <label className="inline-flex cursor-pointer items-center justify-center gap-1 text-xs">
      <input type="checkbox" disabled={disabled} checked={checked} onChange={(e) => onChange(e.target.checked)} aria-label={label} />
      {!disabled ? <span className="sr-only">{label}</span> : null}
    </label>
  );

  return (
    <div className="space-y-3 px-3 pb-3 pt-0">
      <SubTable title="Thông số kỹ thuật">
        <table className="w-full min-w-[36rem] border-collapse text-xs">
          <thead>
            <tr>
              <SubTh>Kết cấu giấy</SubTh>
              <SubTh>Bục (có driver)</SubTh>
              <SubTh>Bục (không driver)</SubTh>
              <SubTh>Nén</SubTh>
              <SubTh>Trọng lượng (g)</SubTh>
              <SubTh>Địa điểm giao</SubTh>
              <SubTh>Ghi chú dòng</SubTh>
            </tr>
          </thead>
          <tbody>
            <tr>
              <SubTd>
                <textarea
                  className={`${inputClass} h-9 min-h-9 resize-none py-1 text-xs`}
                  rows={1}
                  value={row.paperStructureNote}
                  disabled={disabled}
                  onChange={(e) => updateRow(index, { paperStructureNote: e.target.value })}
                />
              </SubTd>
              <SubTd>{cellInput(index, lineNumber, "burstWithDriverNote", row.burstWithDriverNote)}</SubTd>
              <SubTd>{cellInput(index, lineNumber, "burstWithoutDriverNote", row.burstWithoutDriverNote)}</SubTd>
              <SubTd>{cellInput(index, lineNumber, "compressionStrengthNote", row.compressionStrengthNote)}</SubTd>
              <SubTd>{cellInput(index, lineNumber, "productWeightG", row.productWeightG)}</SubTd>
              <SubTd>{cellInput(index, lineNumber, "deliveryLocation", row.deliveryLocation)}</SubTd>
              <SubTd>{cellInput(index, lineNumber, "salesLineNote", row.salesLineNote)}</SubTd>
            </tr>
          </tbody>
        </table>
      </SubTable>

      <SubTable title="Sản xuất">
        <table className="w-full min-w-[28rem] border-collapse text-xs">
          <thead>
            <tr>
              <SubTh>Số màu mực</SubTh>
              <SubTh>Diện tích phủ mực ≤30%</SubTh>
              <SubTh>≤50%</SubTh>
              <SubTh>≤70%</SubTh>
              <SubTh>≤100%</SubTh>
            </tr>
          </thead>
          <tbody>
            <tr>
              <SubTd>{cellInput(index, lineNumber, "printColorCount", row.printColorCount)}</SubTd>
              <InkCoverageCells
                band={row.inkCoverageBand}
                disabled={disabled}
                onSelect={(value) => updateRow(index, { inkCoverageBand: value })}
              />
            </tr>
          </tbody>
        </table>
      </SubTable>

      <SubTable title="Đóng gói, vận chuyển">
        <table className="w-full min-w-[32rem] border-collapse text-xs">
          <thead>
            <tr>
              <SubTh>Số lượng thùng/bó</SubTh>
              <SubTh>Số lượng bó/pallet</SubTh>
              <SubTh>Chất pallet &amp; cột đai</SubTh>
              <SubTh>Chất pallet &amp; không cột đai</SubTh>
              <SubTh>Cuốn màng co</SubTh>
              <SubTh>Không cuốn màng co</SubTh>
            </tr>
          </thead>
          <tbody>
            <tr>
              <SubTd>{cellInput(index, lineNumber, "unitsPerBundle", row.unitsPerBundle)}</SubTd>
              <SubTd>{cellInput(index, lineNumber, "bundlesPerPallet", row.bundlesPerPallet)}</SubTd>
              <SubTd className="text-center">
                {checkbox(row.palletStackStrapped, (checked) =>
                  updateRow(index, {
                    palletStackStrapped: checked,
                    palletStackUnstrapped: checked ? false : row.palletStackUnstrapped,
                  }),
                "Chất pallet có cột đai")}
              </SubTd>
              <SubTd className="text-center">
                {checkbox(row.palletStackUnstrapped, (checked) =>
                  updateRow(index, {
                    palletStackUnstrapped: checked,
                    palletStackStrapped: checked ? false : row.palletStackStrapped,
                  }),
                "Chất pallet không cột đai")}
              </SubTd>
              <SubTd className="text-center">
                {checkbox(row.shrinkWrap, (checked) =>
                  updateRow(index, {
                    shrinkWrap: checked,
                    noShrinkWrap: checked ? false : row.noShrinkWrap,
                  }),
                "Cuốn màng co")}
              </SubTd>
              <SubTd className="text-center">
                {checkbox(row.noShrinkWrap, (checked) =>
                  updateRow(index, {
                    noShrinkWrap: checked,
                    shrinkWrap: checked ? false : row.shrinkWrap,
                  }),
                "Không cuốn màng co")}
              </SubTd>
            </tr>
          </tbody>
        </table>
      </SubTable>
    </div>
  );
}

export function Bm02LineItemsEditor({ rows, onChange, disabled, validation }: Props) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const theadRef = useRef<HTMLTableSectionElement | null>(null);
  const lineNumbers = rows.map((row) => row.lineNumber);
  const { theadPx, sentinelRefs, pinned } = useBm02StickyStack(scrollRef, theadRef, lineNumbers);
  const [expanded, setExpanded] = useState<Set<number>>(() => new Set());

  const toggleExpanded = (lineNumber: number) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(lineNumber)) next.delete(lineNumber);
      else next.add(lineNumber);
      return next;
    });
  };

  const updateRow = (index: number, patch: Partial<Bm02LineItemDraft>) => {
    onChange(rows.map((row, i) => (i === index ? { ...row, ...patch } : row)));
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
    errorFields: string[] = [],
  ) => (
    <input
      className={`${inputClass} ${extraClass} ${errorFields.some((f) => rowHasError(validation, lineNumber, f)) ? errorClass : ""}`}
      value={value}
      disabled={disabled}
      maxLength={field === "itemName" || field === "paperStructureNote" ? undefined : 32}
      onChange={(e) => updateRow(index, { [field]: e.target.value } as Partial<Bm02LineItemDraft>)}
    />
  );

  const showActions = !disabled;
  const colSpan = mainColSpan(showActions);

  return (
    <div className="space-y-4">
      <div>
        <div
          ref={scrollRef}
          className="max-h-[min(70vh,640px)] overflow-auto rounded border border-[var(--color-border)]"
          aria-label="Bảng quy cách sản phẩm"
          style={
            theadPx > 0
              ? ({ ["--bm02-thead-px" as string]: `${theadPx}px` } as CSSProperties)
              : undefined
          }
        >
          <table className="w-full border-separate border-spacing-0 text-left text-xs">
            <TableMainHead showActions={showActions} theadRef={theadRef} />
            <tbody className="[&>tr.bm02-line-summary:first-child]:border-t-0">
              {rows.map((row, index) => {
                const isOpen = expanded.has(row.lineNumber);
                const isPinned = pinned.has(row.lineNumber);
                return (
                  <Fragment key={row.lineNumber}>
                    <tr
                      className="bm02-line-summary border-b border-[var(--color-border)]"
                      style={theadPx > 0 ? { height: SUMMARY_ROW_H } : undefined}
                      data-pinned={isPinned || undefined}
                    >
                      <Bm02SummaryCells
                        row={row}
                        index={index}
                        stackIndex={index}
                        theadPx={theadPx}
                        isOpen={isOpen}
                        isPinned={isPinned}
                        sentinelRef={(el) => {
                          sentinelRefs.current[index] = el;
                        }}
                        showActions={showActions}
                        rowsCount={rows.length}
                        disabled={disabled}
                        validation={validation}
                        onToggle={() => toggleExpanded(row.lineNumber)}
                        onRemove={() => removeRow(index)}
                        cellInput={cellInput}
                        updateRow={updateRow}
                      />
                    </tr>
                    {isOpen ? (
                      <tr className="border-b border-[var(--color-border)] bg-[#faf7f4]">
                        <td colSpan={colSpan} className="p-0">
                          <ExpandedRowPanel
                            row={row}
                            index={index}
                            disabled={disabled}
                            cellInput={cellInput}
                            updateRow={updateRow}
                          />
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

      {!disabled ? (
        <div className="flex justify-end">
          <CircleIconButton label="Thêm dòng SKU" variant="add" onClick={addRow} />
        </div>
      ) : null}
    </div>
  );
}
