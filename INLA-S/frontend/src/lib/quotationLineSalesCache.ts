import { getQuotationLineItemSales, type QuotationLineItemSales } from "../api/quotations";

function cacheKey(quotationCode: string, lineNumber: number): string {
  return `${quotationCode}:${lineNumber}`;
}

const salesCache = new Map<string, QuotationLineItemSales>();
const inFlight = new Map<string, Promise<QuotationLineItemSales>>();

export function peekQuotationLineSales(quotationCode: string, lineNumber: number): QuotationLineItemSales | undefined {
  return salesCache.get(cacheKey(quotationCode, lineNumber));
}

/** GET `.../line-items/{n}/sales` — một lần / dòng / báo giá; dùng chung Sales BM02 và tab QA. */
export function fetchQuotationLineSalesCached(quotationCode: string, lineNumber: number): Promise<QuotationLineItemSales> {
  const key = cacheKey(quotationCode, lineNumber);
  const hit = salesCache.get(key);
  if (hit) return Promise.resolve(hit);

  let pending = inFlight.get(key);
  if (!pending) {
    pending = getQuotationLineItemSales(quotationCode, lineNumber)
      .then((sales) => {
        // Cache đã bị xóa trong lúc tải: không ghi lại dữ liệu cũ.
        if (inFlight.get(key) === pending) {
          salesCache.set(key, sales);
          inFlight.delete(key);
        }
        return sales;
      })
      .catch((err) => {
        if (inFlight.get(key) === pending) inFlight.delete(key);
        throw err;
      });
    inFlight.set(key, pending);
  }
  return pending;
}

export function clearQuotationLineSalesCache(quotationCode?: string): void {
  if (!quotationCode) {
    salesCache.clear();
    inFlight.clear();
    return;
  }
  const prefix = `${quotationCode}:`;
  for (const key of [...salesCache.keys()]) {
    if (key.startsWith(prefix)) salesCache.delete(key);
  }
  for (const key of [...inFlight.keys()]) {
    if (key.startsWith(prefix)) inFlight.delete(key);
  }
}