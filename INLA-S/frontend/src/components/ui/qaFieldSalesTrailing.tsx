import type { ReactNode } from "react";
import { FieldSalesInfoButton } from "./FieldSalesInfoButton";

/** ⓘ Sales cạnh field QA; `disabled` khi dòng đang tải (hiện nhưng chưa bấm được). */
export function qaFieldSalesTrailing(fieldLabel: string, salesValue: string, disabled = false): ReactNode {
  return <FieldSalesInfoButton fieldLabel={fieldLabel} salesValue={salesValue} disabled={disabled} />;
}
