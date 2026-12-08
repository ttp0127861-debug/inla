import { describe, expect, it } from "vitest";
import { computeSkuStickyState, skuStackTopPx } from "./skuStickyStack";

const base = { containerTop: -500, containerBottom: 800, pageStickyTopPx: 113, theadPx: 34, summaryHeights: [37, 37, 37] };
const row = (open: boolean, top: number, detail?: [number, number]) => ({
  open,
  summary: { top, bottom: top + 37 },
  detail: detail ? { top: detail[0], bottom: detail[1] } : null,
});

describe("computeSkuStickyState (bảng SKU QA / R&D)", () => {
  it("chưa đo header bảng → không dính, không highlight", () => {
    expect(computeSkuStickyState({ ...base, theadPx: 0, rows: [row(true, 100, [137, 900])] })).toEqual({
      frozenCount: 0,
      activeIndex: -1,
      pinned: [],
    });
  });

  it("hàng tóm tắt chạm đáy header → dính; SKU có chi tiết ngay dưới chồng dính được highlight", () => {
    // Dòng 1 đã dính ở 147 (113 + 34), chi tiết dòng 1 đã cuộn qua; dòng 2 dính ở 184, chi tiết đang xem.
    const state = computeSkuStickyState({
      ...base,
      rows: [row(true, 147, [-900, -60]), row(true, 184, [221, 1100]), row(true, 1103, [1140, 2000])],
    });
    expect(state).toEqual({ frozenCount: 2, activeIndex: 1, pinned: [0, 1] });
  });

  it("đầu trang: hàng 1 nằm sát header (chưa cuộn) chưa có bóng; SKU mở đầu tiên được highlight", () => {
    const state = computeSkuStickyState({
      ...base,
      containerTop: 345,
      rows: [row(true, 379, [416, 1300]), row(false, 1300)],
    });
    expect(state).toEqual({ frozenCount: 1, activeIndex: 0, pinned: [] });
  });

  it("SKU đóng không bao giờ là SKU đang xem", () => {
    const state = computeSkuStickyState({ ...base, rows: [row(false, 147), row(false, 184)] });
    expect(state.frozenCount).toBe(2);
    expect(state.activeIndex).toBe(-1);
  });

  it("top dính của hàng thứ n = tab + header + các hàng trước", () => {
    expect(skuStackTopPx(17, 34, [37, 40], 0)).toBe(51);
    expect(skuStackTopPx(17, 34, [37, 40], 2)).toBe(128);
    expect(skuStackTopPx(17, 34, [], 1)).toBe(91);
  });
});
