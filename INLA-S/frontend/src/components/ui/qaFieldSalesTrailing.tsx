import type { ReactNode } from "react";
import { FieldSalesInfoButton } from "./FieldSalesInfoButton";

export function qaFieldSalesTrailing(fieldLabel: string, salesValue: string): ReactNode {
  return <FieldSalesInfoButton fieldLabel={fieldLabel} salesValue={salesValue} />;
}
