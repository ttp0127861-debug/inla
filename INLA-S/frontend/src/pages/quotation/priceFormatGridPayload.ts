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

type Prices = Record<number, { unitPrice: string; lineRemark: string }>;

function rawUnitPrice(item: LineItem, prices: Prices): string {
  const raw = prices[item.lineNumber]?.unitPrice;
  if (raw !== undefined) return raw;
  return item.unitPrice != null ? String(item.unitPrice) : "";
}

function parseUnitPrice(raw: string): number | null {
  if (raw.trim() === "") return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

export function missingUnitPriceLines(items: LineItem[], prices: Prices): LineItem[] {
  return items.filter((item) => parseUnitPrice(rawUnitPrice(item, prices)) === null);
}

export function consolidationLinePayload(items: LineItem[], prices: Prices) {
  return items.map((item) => {
    const unitPrice = parseUnitPrice(rawUnitPrice(item, prices));
    return {
      ...(item.id ? { id: item.id } : {}),
      lineNumber: item.lineNumber,
      ...(unitPrice !== null ? { unitPrice } : {}),
      lineRemark: prices[item.lineNumber]?.lineRemark?.trim() || null,
    };
  });
}
