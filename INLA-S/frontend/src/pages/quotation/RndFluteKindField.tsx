import type { ReactNode } from "react";
import type { LineItem, QuotationLineItemSales } from "../../api/quotations";
import { FieldSalesInfoButton } from "../../components/ui/FieldSalesInfoButton";
import { PrintOnlyFieldLabel } from "../../components/ui/formControlChrome";
import { resolveFieldIcon } from "../../components/ui/fieldIcons";
import { ViewOnlyFieldValueLoading } from "../../components/ui/ViewOnlyField";
import { salesReferenceForFluteKind } from "../../lib/qaSalesFieldReference";

const editShell =
  "inline-flex max-w-full items-center gap-1.5 rounded-[4px] border border-[#d1d5db] bg-white px-2 py-1 text-sm text-[#111827] hover:border-[#9ca3af] focus-within:border-[var(--color-action-primary)] focus-within:shadow-[0_0_0_3px_var(--color-input-ring)]";
const inputClass =
  "min-w-[4rem] max-w-full flex-1 border-0 bg-transparent px-0 text-sm leading-[21px] text-[#111827] outline-none";

type RndFluteKindFieldProps = {
  value: string;
  icon?: ReactNode;
  viewOnly?: boolean;
  sales?: QuotationLineItemSales | null;
  line?: LineItem | null;
  onChange?: (value: string) => void;
  /** `data-testid` của ô nhập; khi chỉ xem gắn vào phần chữ hiển thị; khi đang tải gắn vào khung bọc (SIT). */
  testId?: string;
  /** Dòng đang tải: shimmer thay ô nhập, ⓘ hiện nhưng chưa bấm được (như `QaSalesField`). */
  loading?: boolean;
};

const LABEL = "Loại sóng";

/** Loại sóng (BM03) + ⓘ Sales — cùng pattern với `QaMetricSalesField`. */
export function RndFluteKindField({ value, icon, viewOnly, sales, line, onChange, testId, loading = false }: RndFluteKindFieldProps) {
  const salesText = salesReferenceForFluteKind(sales, line);
  const resolvedIcon = resolveFieldIcon({ icon, label: LABEL });
  if (loading) {
    return (
      <div className="flex min-w-0 w-full items-center gap-1" data-testid={testId} aria-busy>
        <div className="min-w-0 flex-1">
          <ViewOnlyFieldValueLoading label={LABEL} icon={icon} />
        </div>
        <FieldSalesInfoButton fieldLabel={LABEL} salesValue={salesText} testId={testId ? `${testId}-info` : undefined} disabled />
      </div>
    );
  }
  const display = value.trim() || "—";

  const inner = viewOnly ? (
    <span className="inline-flex max-w-full flex-wrap items-center gap-1.5 text-left">
      <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center text-[#6b7280]" aria-hidden>
        {resolvedIcon}
      </span>
      <span className="text-base font-medium leading-5 text-[#111827]" data-testid={testId}>
        {display}
      </span>
      <FieldSalesInfoButton fieldLabel={LABEL} salesValue={salesText} testId={testId ? `${testId}-info` : undefined} />
    </span>
  ) : (
    <span className={`relative ${editShell}`}>
      <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center text-[#6b7280]" aria-hidden>
        {resolvedIcon}
      </span>
      <input
        className={inputClass}
        value={value}
        aria-label={LABEL}
        data-testid={testId}
        onChange={(event) => onChange?.(event.target.value)}
      />
      <FieldSalesInfoButton fieldLabel={LABEL} salesValue={salesText} testId={testId ? `${testId}-info` : undefined} />
    </span>
  );

  return (
    <div className="form-field w-full text-left">
      <PrintOnlyFieldLabel label={LABEL} />
      <span className="block w-full text-left">{inner}</span>
    </div>
  );
}