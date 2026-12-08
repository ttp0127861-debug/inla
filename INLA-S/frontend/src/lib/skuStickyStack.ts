/**
 * Dính hàng tóm tắt SKU + SKU đang xem cho bảng QA / R&D (QUO-06/07), cùng mô hình bảng Sales
 * (`Bm02LineItemsView` → `recomputeBm02ScrollState`). Hàm thuần, đo bằng `getBoundingClientRect` do hook truyền vào,
 * để test được không cần layout. Bảng Sales giữ code riêng (regression gate BM02), không dùng file này.
 */
import { bm02StickyStackAnchor, bm02SummaryStickyTopPx } from "./bm02StickyTop";

/** Chiều cao mặc định một hàng tóm tắt khi chưa đo. */
export const SKU_SUMMARY_ROW_PX = 40;

export type SkuRect = { top: number; bottom: number };

export type SkuStickyInput = {
  /** Top (viewport) của khung bảng. */
  containerTop: number;
  /** Đáy vùng nhìn thấy của khung bảng (viewport). */
  containerBottom: number;
  /** Đáy thanh tab báo giá khi đã dính (viewport, `quotePageStickyTopPx`). */
  pageStickyTopPx: number;
  theadPx: number;
  /** Mỗi SKU theo thứ tự bảng: dòng mở không, rect hàng tóm tắt, rect phần chi tiết (null khi đóng). */
  rows: { open: boolean; summary: SkuRect | null; detail: SkuRect | null }[];
  summaryHeights: readonly number[];
};

export type SkuStickyState = { frozenCount: number; activeIndex: number; pinned: number[] };

export function skuSummaryHeightAt(heights: readonly number[], index: number): number {
  return heights[index] ?? SKU_SUMMARY_ROW_PX;
}

/** Top của hàng tóm tắt thứ `index` (theo gốc truyền vào: CSS hoặc viewport) khi đã vào chồng dính: dưới tab + header bảng + các hàng trước. */
export function skuStackTopPx(cssStickyTopPx: number, theadPx: number, heights: readonly number[], index: number): number {
  const prior: number[] = [];
  for (let i = 0; i < index; i += 1) prior.push(skuSummaryHeightAt(heights, i));
  return bm02SummaryStickyTopPx(cssStickyTopPx, theadPx, 0, prior);
}

/**
 * - `frozenCount`: số hàng tóm tắt đầu bảng đã chạm chồng dính (dính lại khi cuộn).
 * - `activeIndex`: SKU đang mở có phần chi tiết nằm ngay dưới chồng dính (SKU đang xem), -1 nếu không có.
 * - `pinned`: hàng đang dính đúng vị trí (có bóng đổ).
 */
export function computeSkuStickyState(input: SkuStickyInput): SkuStickyState {
  const { rows, theadPx, summaryHeights } = input;
  if (theadPx <= 0) return { frozenCount: 0, activeIndex: -1, pinned: [] };

  const anchor = bm02StickyStackAnchor(input.containerTop, input.pageStickyTopPx);
  let stackBottom = anchor + theadPx;
  let frozenCount = 0;
  for (let i = 0; i < rows.length; i += 1) {
    const summary = rows[i].summary;
    if (!summary) break;
    if (summary.top > stackBottom + 1.5) break;
    frozenCount = i + 1;
    stackBottom += skuSummaryHeightAt(summaryHeights, i);
  }

  const contentTop = stackBottom;
  let activeIndex = -1;
  for (let i = 0; i < rows.length; i += 1) {
    const { open, detail } = rows[i];
    if (!open || !detail) continue;
    if (detail.bottom <= contentTop + 2) continue;
    if (detail.top >= input.containerBottom) continue;
    const entered = detail.top <= contentTop + 20;
    const spansContentLine = detail.top <= contentTop && detail.bottom > contentTop;
    if (entered || spansContentLine) {
      activeIndex = i;
      break;
    }
  }

  const pinned: number[] = [];
  for (let i = 0; i < frozenCount; i += 1) {
    const summaryTop = rows[i].summary?.top ?? 0;
    // Vị trí dính tính theo viewport (đáy tab), cùng cách bảng Sales so `getBoundingClientRect`.
    const expected = skuStackTopPx(input.pageStickyTopPx, theadPx, summaryHeights, i);
    if (Math.abs(summaryTop - expected) < 2) pinned.push(i);
  }

  return { frozenCount, activeIndex, pinned };
}
