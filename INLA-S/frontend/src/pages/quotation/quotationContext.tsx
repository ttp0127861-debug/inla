import { createContext, useContext } from "react";
import { useParams } from "react-router-dom";
import { type QuotationDetailResponse } from "../../api/quotations";
import { isQuotationCode } from "../../lib/quotationCode";

export function useQuotationCode(): string | null {
  const { code } = useParams();
  const decoded = code ? decodeURIComponent(code) : "";
  if (!isQuotationCode(decoded)) return null;
  return decoded;
}

export function quoteHref(code: string, segment?: string): string {
  const base = `/quotations/${encodeURIComponent(code)}`;
  return segment ? `${base}/${segment}` : base;
}

export type QuotationCtx = {
  code: string;
  detail: QuotationDetailResponse | null;
  loading: boolean;
  error: string | null;
  reload: () => Promise<void>;
  applyDetail: (next: QuotationDetailResponse) => void;
};

export const QuotationContext = createContext<QuotationCtx | null>(null);

export function useQuotationContext(): QuotationCtx {
  const ctx = useContext(QuotationContext);
  if (!ctx) throw new Error("QuotationContext missing");
  return ctx;
}

/** Detail sau khi QuotationLayout đã fetch xong; null trong lúc đầu tab tự render skeleton của màn đó. */
export function useQuotationDetailWhenReady(): QuotationDetailResponse | null {
  const { detail, loading } = useQuotationContext();
  if (loading || detail == null) return null;
  return detail;
}

/** Chỉ gọi khi chắc chắn đã có detail (con của tab đã qua guard). */
export function useQuotationDetail(): QuotationDetailResponse {
  const { detail } = useQuotationContext();
  if (detail == null) {
    throw new Error("Quotation detail is not loaded");
  }
  return detail;
}

