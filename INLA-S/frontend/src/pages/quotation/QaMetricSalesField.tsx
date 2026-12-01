import type { ReactNode } from "react";
import type { LineItem, QuotationLineItemSales } from "../../api/quotations";
import { FieldSalesInfoButton } from "../../components/ui/FieldSalesInfoButton";
import { PrintOnlyFieldLabel } from "../../components/ui/formControlChrome";
import { resolveFieldIcon } from "../../components/ui/fieldIcons";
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
  onChange?: (value: string) => void;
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
  onChange,
}: QaMetricSalesFieldProps) {
  const salesText = salesReferenceForQaField(fieldKey, sales, line);
  const resolvedIcon = resolveFieldIcon({ icon, label });
  const showAsterisk = Boolean(required && requiredInside && !value.trim() && !viewOnly);
  const display = value.trim() || "—";

  const inner = viewOnly ? (
    <span className="inline-flex max-w-full flex-wrap items-center gap-1.5 text-left">
      <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center text-[#6b7280]" aria-hidden>
        {resolvedIcon}
      </span>
      <span className="text-base font-medium leading-5 text-[#111827]">{display}</span>
      <span className={unitClass}>{unitSuffix}</span>
      <FieldSalesInfoButton fieldLabel={label} salesValue={salesText} valueUnitSuffix={unitSuffix} />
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
      <FieldSalesInfoButton fieldLabel={label} salesValue={salesText} valueUnitSuffix={unitSuffix} />
      {showAsterisk ? (
        <span className="font-semibold text-[var(--color-semantic-error)]" aria-hidden>
          *
        </span>
      ) : null}
    </span>
  );

  return (
    <div className="form-field w-full text-left">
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