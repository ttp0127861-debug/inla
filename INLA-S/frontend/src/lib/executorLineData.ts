import type {
  ExecutorConsolidationData,
  ExecutorLineDataRow,
  ExecutorSaveRequest,
  LineItem,
} from "../api/quotations";

/**
 * QUO-08 — form Tổng hợp của EXECUTOR (đơn giá theo SKU, từ chối SKU, phần chung).
 * Lưu không kiểm luật (chỉ khi form khác bản đã lưu). Hoàn thành kiểm chặt như backend (`lineItemExecutor.js`).
 */

export const EXECUTOR_TEXT_MAX = 4000;
export const EXECUTOR_SHORT_TEXT_MAX = 500;

/** Một SKU trên form (chuỗi như người dùng gõ). */
export type ExecutorLineState = {
  lineNumber: number;
  unitPrice: string;
  lineRemark: string;
  rejected: boolean;
  rejectionReason: string;
};

/** Phần chung của chu kỳ (`quotation_executor_consolidation`). */
export type ExecutorHeaderState = {
  vatRate: string;
  paymentTerms: string;
  deliveryTerms: string;
  consolidationNote: string;
};

const text = (v: string | null | undefined) => v ?? "";
const numText = (v: number | null | undefined) => (v == null ? "" : String(v));

/** Dòng form từ dữ liệu đã lưu (detail `lineItems[].executionData` hoặc `GET …/executor`). */
export function executorLineFromSaved(
  lineNumber: number,
  saved?: Pick<ExecutorLineDataRow, "unitPrice" | "lineRemark" | "rejected" | "rejectionReason"> | null,
): ExecutorLineState {
  return {
    lineNumber,
    unitPrice: numText(saved?.unitPrice),
    lineRemark: text(saved?.lineRemark),
    rejected: saved?.rejected === true,
    rejectionReason: text(saved?.rejectionReason),
  };
}

export function executorLinesFromItems(items: LineItem[]): ExecutorLineState[] {
  return [...items]
    .sort((a, b) => a.lineNumber - b.lineNumber)
    .map((item) => {
      // Landing (`GET /quotations/{code}`) đặt giá / từ chối / Remark của EXECUTOR trong `closingData`.
      const c = item.closingData;
      return executorLineFromSaved(item.lineNumber, {
        unitPrice: item.unitPrice ?? c?.unitPrice ?? null,
        lineRemark: item.lineRemark ?? c?.lineRemark ?? null,
        rejected: item.rejected === true || c?.executorRejected === true,
        rejectionReason: item.rejectionReason ?? c?.executorRejectionReason ?? null,
      });
    });
}

export function executorHeaderFromSaved(data: ExecutorConsolidationData | null | undefined): ExecutorHeaderState {
  return {
    vatRate: data?.vatRate != null ? String(data.vatRate) : "10",
    paymentTerms: text(data?.paymentTerms),
    deliveryTerms: text(data?.deliveryTerms),
    consolidationNote: text(data?.consolidationNote),
  };
}

/** Đơn giá tối đa 15 chữ số (backend `NUMERIC_LIMIT` = 1e16). */
export const EXECUTOR_PRICE_MAX_DIGITS = 15;

/**
 * Ô «Price (VNĐ)» của EXECUTOR chỉ nhận chữ số 0–9: gõ hay dán chữ, «e», dấu, khoảng trắng đều bị bỏ
 * (dán «1.500.000 VNĐ» → «1500000»), cắt ở {@link EXECUTOR_PRICE_MAX_DIGITS} chữ số.
 */
export function executorPriceInput(raw: string): string {
  return raw.replace(/\D/g, "").slice(0, EXECUTOR_PRICE_MAX_DIGITS);
}

/** Chuỗi số → số (dấu phẩy thập phân thành chấm); rỗng → null; không phải số → NaN. */
export function parseMoneyText(raw: string): number | null {
  const t = raw.trim().replace(",", ".");
  if (t === "") return null;
  return Number(t);
}

const blankToNull = (v: string) => (v.trim() === "" ? null : v.trim());

/** Số cho chữ ký: số hợp lệ → số; chữ không phải số giữ nguyên (vẫn khác bản đã lưu). */
function moneySig(raw: string): number | string | null {
  const n = parseMoneyText(raw);
  return n == null || Number.isFinite(n) ? n : raw.trim();
}

/** Chữ ký so dirty: cùng cách chuẩn hóa với payload gửi đi. */
export function executorLineSignature(line: ExecutorLineState): string {
  return JSON.stringify([
    moneySig(line.unitPrice),
    blankToNull(line.lineRemark),
    line.rejected,
    blankToNull(line.rejectionReason),
  ]);
}

export function executorHeaderSignature(h: ExecutorHeaderState): string {
  return JSON.stringify([
    moneySig(h.vatRate),
    blankToNull(h.paymentTerms),
    blankToNull(h.deliveryTerms),
    blankToNull(h.consolidationNote),
  ]);
}

/** Từ chối SKU: bỏ đơn giá (SKU từ chối không có giá). Bỏ từ chối: xóa lý do. */
export function setLineRejected(line: ExecutorLineState, rejected: boolean): ExecutorLineState {
  return rejected
    ? { ...line, rejected: true, unitPrice: "" }
    : { ...line, rejected: false, rejectionReason: "" };
}

/** Luật một SKU khi Hoàn thành (cùng câu với backend), hoặc `null`. */
export function executorLineError(line: ExecutorLineState): string | null {
  if (line.rejected) {
    if (!line.rejectionReason.trim()) return "Nhập lý do từ chối";
    if (line.rejectionReason.trim().length > EXECUTOR_TEXT_MAX) return `Lý do từ chối tối đa ${EXECUTOR_TEXT_MAX} ký tự`;
    if (parseMoneyText(line.unitPrice) != null) return "SKU đã từ chối không được có đơn giá";
    return null;
  }
  const price = parseMoneyText(line.unitPrice);
  if (price == null) return "Nhập đơn giá";
  if (!Number.isFinite(price) || price <= 0) return "Đơn giá phải lớn hơn 0";
  if (line.lineRemark.trim().length > EXECUTOR_TEXT_MAX) return `Remark tối đa ${EXECUTOR_TEXT_MAX} ký tự`;
  return null;
}

/** Lỗi đơn giá của SKU chưa từ chối (để tô đỏ ô Price trên hàng SKU); null khi giá hợp lệ hoặc SKU đã từ chối. */
export function executorPriceError(line: ExecutorLineState): string | null {
  if (line.rejected) return null;
  const price = parseMoneyText(line.unitPrice);
  if (price == null) return "Nhập đơn giá";
  if (!Number.isFinite(price) || price <= 0) return "Đơn giá phải lớn hơn 0";
  return null;
}

export function executorHeaderErrors(h: ExecutorHeaderState): string[] {
  const out: string[] = [];
  const vat = parseMoneyText(h.vatRate);
  if (vat == null || !Number.isFinite(vat) || vat < 0 || vat > 100) out.push("Thuế VAT phải từ 0 đến 100");
  if (h.paymentTerms.trim().length > EXECUTOR_SHORT_TEXT_MAX) out.push(`Điều khoản thanh toán tối đa ${EXECUTOR_SHORT_TEXT_MAX} ký tự`);
  if (h.deliveryTerms.trim().length > EXECUTOR_SHORT_TEXT_MAX) out.push(`Điều kiện giao hàng tối đa ${EXECUTOR_SHORT_TEXT_MAX} ký tự`);
  if (h.consolidationNote.trim().length > EXECUTOR_TEXT_MAX) out.push(`Ghi chú tổng hợp tối đa ${EXECUTOR_TEXT_MAX} ký tự`);
  return out;
}

/** Mọi lỗi chặn Hoàn thành (phần chung trước, rồi «Dòng n — …»). Rỗng = form hợp lệ. */
export function executorCompleteErrors(header: ExecutorHeaderState, lines: ExecutorLineState[]): string[] {
  const out = executorHeaderErrors(header);
  if (lines.length === 0) out.push("Báo giá chưa có SKU");
  for (const line of lines) {
    const err = executorLineError(line);
    if (err) out.push(`Dòng ${line.lineNumber} — ${err}`);
  }
  return out;
}

/**
 * Lỗi kiểu dữ liệu chặn Lưu (Lưu không kiểm luật nghiệp vụ, nhưng không gửi chữ vào ô số — server trả 400).
 */
export function executorSaveTypeErrors(header: ExecutorHeaderState, lines: ExecutorLineState[]): string[] {
  const out: string[] = [];
  const vat = parseMoneyText(header.vatRate);
  if (vat != null && !Number.isFinite(vat)) out.push("Thuế VAT phải là số");
  for (const line of lines) {
    const price = parseMoneyText(line.unitPrice);
    if (price != null && !Number.isFinite(price)) out.push(`Dòng ${line.lineNumber} — Đơn giá phải là số`);
  }
  return out;
}

/** Body PUT: phần chung + mọi dòng; dòng trong `dirty` gửi đủ field, dòng khác `includesExecutorDetail: false`. */
export function executorSaveBody(
  header: ExecutorHeaderState,
  lines: ExecutorLineState[],
  dirty: Iterable<number>,
): ExecutorSaveRequest {
  const detail = new Set(dirty);
  return {
    vatRate: parseMoneyText(header.vatRate),
    paymentTerms: blankToNull(header.paymentTerms),
    deliveryTerms: blankToNull(header.deliveryTerms),
    consolidationNote: blankToNull(header.consolidationNote),
    lineItems: [...lines]
      .sort((a, b) => a.lineNumber - b.lineNumber)
      .map((line) =>
        detail.has(line.lineNumber)
          ? {
              lineNumber: line.lineNumber,
              includesExecutorDetail: true,
              unitPrice: line.rejected ? null : parseMoneyText(line.unitPrice),
              lineRemark: blankToNull(line.lineRemark),
              rejected: line.rejected,
              rejectionReason: line.rejected ? blankToNull(line.rejectionReason) : null,
            }
          : { lineNumber: line.lineNumber, includesExecutorDetail: false },
      ),
  };
}
