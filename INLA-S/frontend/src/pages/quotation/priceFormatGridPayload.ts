import type { LineItem } from "../../api/quotations";

export function pricesFromLineItems(items: LineItem[]): Record<number, { unitPrice: string; lineRemark: string }> {
  return Object.fromEntries(
    items.map((item) => [
      item.lineNumber,
      {
        unitPrice: item.unitPrice != null ? String(item.unitPrice) : "",
        lineRemark: item.lineRemark ?? "",
      },
    ]),
  );
}

export function consolidationLinePayload(
  items: LineItem[],
  prices: Record<number, { unitPrice: string; lineRemark: string }>,
) {
  return items.map((item) => ({
    ...(item.id ? { id: item.id } : {}),
    lineNumber: item.lineNumber,
    unitPrice: Number(prices[item.lineNumber]?.unitPrice ?? item.unitPrice ?? 0),
    lineRemark: prices[item.lineNumber]?.lineRemark?.trim() || null,
  }));
}
