import type { CloseLineItemInput, LineClosingData } from "../api/quotations";

/**
 * QUO-13 — Sales chốt kết quả báo giá approved (tab «Kết quả», `POST /quotations/{code}/close`).
 * Mỗi SKU EXECUTOR đã báo giá có một checkbox, mặc định tick (won): tick → nhập giá bán thực tế (VNĐ) > 0
 * và ≥ đơn giá EXECUTOR của SKU đó;
 * bỏ tick (lost) → nhập lý do (nhiều dòng, ≤ 4000 ký tự). SKU EXECUTOR từ chối không có kết quả.
 */
export const LOST_REASON_MAX = 4000;

/** «Báo giá lại» (báo giá rejected): lý do gửi lại bắt buộc, ≤ 2000 ký tự sau khi bỏ khoảng trắng hai đầu. */
export const RESUBMIT_REASON_MAX = 2000;

export function resubmitReasonError(reason: string): string | null {
  const trimmed = reason.trim();
  if (!trimmed) return "Nhập lý do gửi lại";
  if (trimmed.length > RESUBMIT_REASON_MAX) return `Lý do gửi lại tối đa ${RESUBMIT_REASON_MAX} ký tự`;
  return null;
}

export type ClosingLine = {
  lineNumber: number;
  itemName: string;
  /** Đơn giá EXECUTOR (VNĐ / thùng). */
  unitPrice: number | null;
  executorRejected: boolean;
  executorRejectionReason: string | null;
};

export type ClosingLineState = {
  lineNumber: number;
  won: boolean;
  actualUnitPrice: string;
  lostReason: string;
};

type LineSource = { lineNumber: number; itemName?: string | null; closingData?: LineClosingData | null };

export function closingLinesFromItems(items: LineSource[]): ClosingLine[] {
  return [...items]
    .sort((a, b) => a.lineNumber - b.lineNumber)
    .map((item) => ({
      lineNumber: item.lineNumber,
      itemName: item.itemName?.trim() || "—",
      unitPrice: item.closingData?.unitPrice ?? null,
      executorRejected: item.closingData?.executorRejected === true,
      executorRejectionReason: item.closingData?.executorRejectionReason ?? null,
    }));
}

/** Form ban đầu: mọi SKU EXECUTOR đã báo giá mặc định won, ô trống. */
export function initialClosingState(lines: ClosingLine[]): ClosingLineState[] {
  return lines
    .filter((l) => !l.executorRejected)
    .map((l) => ({ lineNumber: l.lineNumber, won: true, actualUnitPrice: "", lostReason: "" }));
}

/** «5.100», «5100», «5100,5» → số; trống → null; không phải số → NaN. */
export function parseVndText(text: string): number | null {
  const trimmed = text.trim();
  if (!trimmed) return null;
  const normalized = trimmed.replace(/\s/g, "").replace(/\.(?=\d{3}(\D|$))/g, "").replace(",", ".");
  const n = Number(normalized);
  return Number.isFinite(n) ? n : Number.NaN;
}

/** «5200» → «5.200 VNĐ» (cùng cách hiển thị với backend). */
export const formatVndText = (v: number) => `${v.toLocaleString("vi-VN")} VNĐ`;

/**
 * Lỗi một SKU (không tiền tố dòng) hoặc null.
 * `executorUnitPrice`: đơn giá EXECUTOR của SKU; won thì giá bán thực tế phải ≥ giá này.
 */
export function closingLineError(line: ClosingLineState, executorUnitPrice?: number | null): string | null {
  if (line.won) {
    const price = parseVndText(line.actualUnitPrice);
    if (price == null) return "Nhập giá bán thực tế";
    if (Number.isNaN(price)) return "Giá bán thực tế phải là số";
    if (!(price > 0)) return "Giá bán thực tế phải lớn hơn 0";
    if (price >= 1e16) return "Giá bán thực tế quá lớn";
    if (executorUnitPrice != null && price < executorUnitPrice) {
      return `Giá bán thực tế phải ≥ đơn giá được duyệt. (${formatVndText(executorUnitPrice)})`;
    }
    return null;
  }
  if (!line.lostReason.trim()) return "Nhập lý do lost";
  if (line.lostReason.length > LOST_REASON_MAX) return `Lý do lost tối đa ${LOST_REASON_MAX} ký tự`;
  return null;
}

/** `skuLines`: dòng SKU (`closingLinesFromItems`) để lấy đơn giá EXECUTOR so với giá bán thực tế. */
export function closingFormErrors(lines: ClosingLineState[], skuLines: ClosingLine[] = []): string[] {
  if (lines.length === 0) return ["Báo giá không có SKU nào được EXECUTOR báo giá"];
  const executorPrice = new Map(skuLines.map((l) => [l.lineNumber, l.unitPrice]));
  return lines.flatMap((l) => {
    const err = closingLineError(l, executorPrice.get(l.lineNumber));
    return err ? [`Dòng ${l.lineNumber} — ${err}`] : [];
  });
}

/** Body `POST …/close` (chỉ gọi khi form hợp lệ): won gửi giá, lost gửi lý do. */
export function closingBody(lines: ClosingLineState[]): { lineItems: CloseLineItemInput[] } {
  return {
    lineItems: lines.map((l) =>
      l.won
        ? { lineNumber: l.lineNumber, won: true, actualUnitPrice: parseVndText(l.actualUnitPrice) }
        : { lineNumber: l.lineNumber, won: false, lostReason: l.lostReason.trim() },
    ),
  };
}
