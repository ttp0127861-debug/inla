import { describe, expect, it } from "vitest";
import {
  bm02StickyStackAnchor,
  bm02SummaryStickyTopPx,
  quoteCssStickyTopPx,
  quotePageStickyTopPx,
} from "./bm02StickyTop";

describe("quote page sticky top", () => {
  it("places the stick line at the bottom of the tabs, under the header", () => {
    expect(quotePageStickyTopPx(64, 48)).toBe(112);
  });

  it("uses 48 when the tab bar has not been measured", () => {
    expect(quotePageStickyTopPx(64, 0)).toBe(112);
    expect(quotePageStickyTopPx(0, 0)).toBe(48);
  });

  it("ignores a non-finite measurement", () => {
    expect(quotePageStickyTopPx(Number.NaN, Number.NaN)).toBe(48);
  });
});

describe("active summary freeze position", () => {
  const headerPx = 64;
  const tabHeightPx = 48;
  const mainPaddingPx = 32;

  it("pins the row under the tabs, not a header-height below them", () => {
    const cssTop = quoteCssStickyTopPx(tabHeightPx, -mainPaddingPx);
    const viewportLine = quotePageStickyTopPx(headerPx, tabHeightPx);

    expect(cssTop).toBe(tabHeightPx - mainPaddingPx);
    expect(viewportLine).toBe(headerPx + tabHeightPx);
    expect(headerPx + mainPaddingPx + cssTop).toBe(viewportLine);
  });

  it("places the first active summary directly under the column head", () => {
    const theadPx = 40;
    const cssTop = quoteCssStickyTopPx(tabHeightPx, -mainPaddingPx);
    const summaryCssTop = bm02SummaryStickyTopPx(cssTop, theadPx, 0);

    expect(summaryCssTop).toBe(cssTop + theadPx);
    expect(headerPx + mainPaddingPx + summaryCssTop).toBe(headerPx + tabHeightPx + theadPx);
  });

  it("keeps later frozen rows stacked under the active one", () => {
    const cssTop = quoteCssStickyTopPx(tabHeightPx, -mainPaddingPx);
    expect(bm02SummaryStickyTopPx(cssTop, 40, 16, [36])).toBe(cssTop + 40 + 16 + 36);
  });

  it("uses the tab height when the tab is not pulled up by padding", () => {
    expect(quoteCssStickyTopPx(tabHeightPx, 0)).toBe(tabHeightPx);
  });

  it("falls back to 48 and never returns a negative inset", () => {
    expect(quoteCssStickyTopPx(0, 0)).toBe(48);
    expect(quoteCssStickyTopPx(20, -mainPaddingPx)).toBe(0);
    expect(quoteCssStickyTopPx(Number.NaN, Number.NaN)).toBe(48);
  });
});

describe("bm02 sticky stack anchor", () => {
  it("keeps the freeze line at the tab bottom when the table has scrolled into the header", () => {
    expect(bm02StickyStackAnchor(40, 112)).toBe(112);
  });

  it("follows the table while the table is still below the tabs", () => {
    expect(bm02StickyStackAnchor(400, 112)).toBe(400);
  });
});
