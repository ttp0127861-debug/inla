import type { ComponentProps } from "react";
import type { LineItem, QuotationLineItemSales } from "../../api/quotations";
import { FieldSalesInlineHint } from "../../components/ui/FieldSalesInfoButton";
import { qaFieldSalesTrailing } from "../../components/ui/qaFieldSalesTrailing";
import { EditableOrViewField, ViewOnlyFieldValueLoading } from "../../components/ui/ViewOnlyField";
import { salesReferenceForQaField, type QaSalesFieldKey } from "../../lib/qaSalesFieldReference";

type FieldProps = Omit<ComponentProps<typeof EditableOrViewField>, "trailing">;

type QaSalesFieldProps = FieldProps & {
  fieldKey: QaSalesFieldKey;
  sales?: QuotationLineItemSales | null;
  line?: LineItem | null;
  /** Dòng đang tải: shimmer thay giá trị/ô nhập, ⓘ hiện nhưng chưa bấm được. */
  loading?: boolean;
};

/** `testId` gắn vào khung bọc field (SIT), không vào ô nhập. */
export function QaSalesField({ fieldKey, sales, line, viewOnly, label, testId, loading = false, ...rest }: QaSalesFieldProps) {
  const salesText = salesReferenceForQaField(fieldKey, sales, line);
  const fieldLabel = typeof label === "string" ? label : "";
  if (loading) {
    return (
      <div className="flex min-w-0 w-full items-center gap-1" data-testid={testId}>
        <div className="min-w-0 flex-1">
          <ViewOnlyFieldValueLoading label={fieldLabel} icon={rest.icon} />
        </div>
        {qaFieldSalesTrailing(fieldLabel, salesText, true)}
      </div>
    );
  }
  return (
    <div className="min-w-0 w-full" data-testid={testId}>
      <EditableOrViewField
        {...rest}
        label={label}
        viewOnly={viewOnly}
        trailing={qaFieldSalesTrailing(fieldLabel, salesText)}
      />
      {!viewOnly ? <FieldSalesInlineHint salesValue={salesText} /> : null}
    </div>
  );
}
