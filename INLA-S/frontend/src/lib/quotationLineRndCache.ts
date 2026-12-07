import { getQuotationLineItemRnd, type RndLineDataRow } from "../api/quotations";

function cacheKey(quotationCode: string, lineNumber: number): string {
  return `${quotationCode}:${lineNumber}`;
}

const rndCache = new Map<string, RndLineDataRow>();
const inFlight = new Map<string, Promise<RndLineDataRow>>();

let perLineEndpointAvailable: boolean | null = null;

export function peekQuotationLineRnd(quotationCode: string, lineNumber: number): RndLineDataRow | undefined {
  return rndCache.get(cacheKey(quotationCode, lineNumber));
}

export function serverSupportsPerLineRndFetch(): boolean {
  return perLineEndpointAvailable === true;
}

export function shouldAttemptPerLineRndFetch(): boolean {
  return perLineEndpointAvailable !== false;
}

export function markPerLineRndUnsupported(): void {
  perLineEndpointAvailable = false;
}

export function fetchQuotationLineRndCached(quotationCode: string, lineNumber: number): Promise<RndLineDataRow> {
  const key = cacheKey(quotationCode, lineNumber);
  const hit = rndCache.get(key);
  if (hit) return Promise.resolve(hit);

  let pending = inFlight.get(key);
  if (!pending) {
    pending = getQuotationLineItemRnd(quotationCode, lineNumber)
      .then((row) => {
        perLineEndpointAvailable = true;
        rndCache.set(key, row);
        inFlight.delete(key);
        return row;
      })
      .catch((err) => {
        inFlight.delete(key);
        if (err && typeof err === "object" && "status" in err && (err as { status: number }).status === 404) {
          perLineEndpointAvailable = false;
        }
        throw err;
      });
    inFlight.set(key, pending);
  }
  return pending;
}

/** Sau `PUT /quotations/{code}/rnd` thành công: cache = dữ liệu server vừa trả, để form dựng lại đúng bản đã lưu. */
export function primeQuotationLineRndCache(quotationCode: string, lineNumber: number, row: RndLineDataRow): void {
  rndCache.set(cacheKey(quotationCode, lineNumber), row);
}

export function clearQuotationLineRndCache(quotationCode?: string): void {
  if (!quotationCode) {
    rndCache.clear();
    inFlight.clear();
    return;
  }
  const prefix = `${quotationCode}:`;
  for (const key of [...rndCache.keys()]) {
    if (key.startsWith(prefix)) rndCache.delete(key);
  }
  for (const key of [...inFlight.keys()]) {
    if (key.startsWith(prefix)) inFlight.delete(key);
  }
}