import { getQuotationLineItemSales, type QuotationAttachment, type QuotationLineItemSales } from "../api/quotations";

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
        salesCache.set(key, sales);
        inFlight.delete(key);
        return sales;
      })
      .catch((err) => {
        inFlight.delete(key);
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

/** Đồng bộ danh sách file đã lưu vào entry cache của dòng (nếu có) sau khi tải lên/xóa. */
export function patchQuotationLineSalesAttachments(
  quotationCode: string,
  lineNumber: number,
  attachments: QuotationAttachment[],
): void {
  const key = cacheKey(quotationCode, lineNumber);
  const hit = salesCache.get(key);
  if (hit) salesCache.set(key, { ...hit, attachments });
  // GET đang bay có thể trả dữ liệu cũ: bỏ để lần sau tải lại.
  inFlight.delete(key);
}
