import type { ReactNode } from "react";
import type { LineItem, QuotationLineItemSales } from "../../api/quotations";
import { FieldSalesInfoButton } from "../../components/ui/FieldSalesInfoButton";
import { PrintOnlyFieldLabel } from "../../components/ui/formControlChrome";
import { resolveFieldIcon } from "../../components/ui/fieldIcons";
import { SkeletonBar } from "../../components/ui/Skeleton";
import { salesReferenceForQaField, type QaSalesFieldKey } from "../../lib/qaSalesFieldReference";

const unitClass = "shrink-0 text-[10px] text-[var(--color-text-muted)]";
const editShell =
  "inline-flex max-w-full items-center gap-1.5 rounded-[4px] border border-[#d1d5db] bg-white px-2 py-1 text-sm text-[#111827] hover:border-[#9ca3af] focus-within:border-[var(--color-action-primary)] focus-within:shadow-[0_0_0_3px_var(--color-input-ring)]";
const inputClass =
  "w-[5.5rem] min-w-[4rem] max-w-[8rem] border-0 bg-transparent px-0 text-sm leading-[21px] text-[#111827] outline-none";

type QaMetricSalesFieldProps = {
  fieldKey: QaSalesFieldKey;
  label: string;
  value: string;
  unitSuffix: string;
  icon?: ReactNode;
  viewOnly?: boolean;
  required?: boolean;
  requiredInside?: boolean;
  sales?: QuotationLineItemSales | null;
  line?: LineItem | null;
  /** `false`: không có ⓘ Sales (vd. Góc trượt). Mặc định có. */
  salesInfo?: boolean;
  /** Đơn vị nối sau giá trị Sales trong ⓘ. Mặc định = `unitSuffix`; `""` khi ⓘ đã tự mô tả (vd. TC chống thấm). */
  salesUnitSuffix?: string;
  onChange?: (value: string) => void;
  /** `data-testid` của khung field (SIT). */
  testId?: string;
  /** Dòng đang tải: shimmer thay giá trị/ô nhập, ⓘ hiện nhưng chưa bấm được. */
  loading?: boolean;
};

/** Hàng canh trái: icon → value → đơn vị → ⓘ (cột grid 50% giữ nguyên). */
export function QaMetricSalesField({
  fieldKey,
  label,
  value,
  unitSuffix,
  icon,
  viewOnly,
  required,
  requiredInside,
  sales,
  line,
  salesInfo = true,
  salesUnitSuffix,
  onChange,
  testId,
  loading = false,
}: QaMetricSalesFieldProps) {
  const salesText = salesReferenceForQaField(fieldKey, sales, line);
  const resolvedIcon = resolveFieldIcon({ icon, label });
  const showAsterisk = Boolean(required && requiredInside && !value.trim() && !viewOnly);
  const display = value.trim() || "—";

  const inner = loading ? (
    <span className="inline-flex max-w-full items-center gap-1.5 text-left">
      <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center text-[#6b7280]" aria-hidden>
        {resolvedIcon}
      </span>
      <SkeletonBar preset="bar" className="h-5" />
      <span className={unitClass}>{unitSuffix}</span>
      {salesInfo ? (
        <FieldSalesInfoButton fieldLabel={label} salesValue={salesText} valueUnitSuffix={salesUnitSuffix ?? unitSuffix} disabled />
      ) : null}
    </span>
  ) : viewOnly ? (
    <span className="inline-flex max-w-full flex-wrap items-center gap-1.5 text-left">
      <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center text-[#6b7280]" aria-hidden>
        {resolvedIcon}
      </span>
      <span className="text-base font-medium leading-5 text-[#111827]">{display}</span>
      <span className={unitClass}>{unitSuffix}</span>
      {salesInfo ? <FieldSalesInfoButton fieldLabel={label} salesValue={salesText} valueUnitSuffix={salesUnitSuffix ?? unitSuffix} /> : null}
    </span>
  ) : (
    <span className={`relative ${editShell}`}>
      <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center text-[#6b7280]" aria-hidden>
        {resolvedIcon}
      </span>
      <input
        className={inputClass}
        value={value}
        aria-label={label}
        aria-required={required || undefined}
        onChange={(event) => onChange?.(event.target.value)}
      />
      <span className={unitClass}>{unitSuffix}</span>
      {salesInfo ? <FieldSalesInfoButton fieldLabel={label} salesValue={salesText} valueUnitSuffix={salesUnitSuffix ?? unitSuffix} /> : null}
      {showAsterisk ? (
        <span className="font-semibold text-[var(--color-semantic-error)]" aria-hidden>
          *
        </span>
      ) : null}
    </span>
  );

  return (
    <div className="form-field w-full text-left" data-testid={testId}>
      <PrintOnlyFieldLabel label={label} />
      <span className="block w-full text-left">{inner}</span>
    </div>
  );
}

/** Sales BM02: Bục dùng (kgf/cm²), Nén dùng (kgf). */
export const QA_BURST_COMPRESSION_UNIT = "(kgf/cm²)";
export const QA_COMPRESSION_UNIT = "(kgf)";
export const QA_WEIGHT_UNIT = "(g)";
export const QA_EDGE_CRUSH_UNIT = "(kgf/10cm)";
export const QA_SLIP_ANGLE_UNIT = "(độ)";
/** Sales BM02: TC chống thấm đơn vị giây (s). */
export const QA_MOISTURE_TC_UNIT = "(s)";