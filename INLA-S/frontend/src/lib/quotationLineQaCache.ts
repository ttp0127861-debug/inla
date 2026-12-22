import { getQuotationLineItemQa, type QaLineDataRow } from "../api/quotations";

function cacheKey(quotationCode: string, lineNumber: number): string {
  return `${quotationCode}:${lineNumber}`;
}

const qaCache = new Map<string, QaLineDataRow>();
const inFlight = new Map<string, Promise<QaLineDataRow>>();

let perLineEndpointAvailable: boolean | null = null;

export function peekQuotationLineQa(quotationCode: string, lineNumber: number): QaLineDataRow | undefined {
  return qaCache.get(cacheKey(quotationCode, lineNumber));
}

/** Chưa bị 404 — vẫn thử GET khi expand (trạng thái ban đầu = thử). */
export function shouldAttemptPerLineQaFetch(): boolean {
  return perLineEndpointAvailable !== false;
}

export function markPerLineQaUnsupported(): void {
  perLineEndpointAvailable = false;
}

export function fetchQuotationLineQaCached(quotationCode: string, lineNumber: number): Promise<QaLineDataRow> {
  const key = cacheKey(quotationCode, lineNumber);
  const hit = qaCache.get(key);
  if (hit) return Promise.resolve(hit);

  let pending = inFlight.get(key);
  if (!pending) {
    pending = getQuotationLineItemQa(quotationCode, lineNumber)
      .then((row) => {
        perLineEndpointAvailable = true;
        // Cache đã bị xóa trong lúc tải: không ghi lại dữ liệu cũ.
        if (inFlight.get(key) === pending) {
          qaCache.set(key, row);
          inFlight.delete(key);
        }
        return row;
      })
      .catch((err) => {
        if (inFlight.get(key) === pending) inFlight.delete(key);
        if (err && typeof err === "object" && "status" in err && (err as { status: number }).status === 404) {
          perLineEndpointAvailable = false;
        }
        throw err;
      });
    inFlight.set(key, pending);
  }
  return pending;
}

/** Sau `PUT /quotations/{code}/qa` thành công: cache = dữ liệu server vừa trả, để form dựng lại đúng bản đã lưu. */
export function primeQuotationLineQaCache(quotationCode: string, lineNumber: number, row: QaLineDataRow): void {
  qaCache.set(cacheKey(quotationCode, lineNumber), row);
}

export function clearQuotationLineQaCache(quotationCode?: string): void {
  if (!quotationCode) {
    qaCache.clear();
    inFlight.clear();
    return;
  }
  const prefix = `${quotationCode}:`;
  for (const key of [...qaCache.keys()]) {
    if (key.startsWith(prefix)) qaCache.delete(key);
  }
  for (const key of [...inFlight.keys()]) {
    if (key.startsWith(prefix)) inFlight.delete(key);
  }
}