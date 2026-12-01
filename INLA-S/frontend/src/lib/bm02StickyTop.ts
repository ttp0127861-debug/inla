/**
 * Viewport Y of the stuck quote-tab bottom.
 * The tab uses `-top-8` to cover `main`'s `py-8`, so this is `main.top + tab height`
 * and must not add padding again. A missing tab height falls back to 48.
 * Compare this with `getBoundingClientRect()` only. It is not a CSS `top`.
 */
export function quotePageStickyTopPx(mainTopPx: number, tabBarHeightPx: number): number {
  const mainTop = Number.isFinite(mainTopPx) ? Math.round(mainTopPx) : 0;
  const tabH = Number.isFinite(tabBarHeightPx) ? Math.round(tabBarHeightPx) : 0;
  return mainTop + (tabH > 0 ? tabH : 48);
}

/**
 * CSS `top` for the layer that sits on the quote-tab bottom.
 * Sticky insets share the tab's scrollport space (`main`), so this is
 * `tab height + tab's own top` (the negative padding cancel), never a viewport Y.
 * A missing tab height falls back to 48. The result is never negative.
 */
export function quoteCssStickyTopPx(tabBarHeightPx: number, tabStickyTopPx: number): number {
  const tabH = Number.isFinite(tabBarHeightPx) ? Math.round(tabBarHeightPx) : 0;
  const tabTop = Number.isFinite(tabStickyTopPx) ? Math.round(tabStickyTopPx) : 0;
  return Math.max(0, (tabH > 0 ? tabH : 48) + tabTop);
}

/**
 * Freeze line in the same viewport coordinates as `containerTop`.
 * `pageStickyTopPx` is the tab bottom, not the tab height alone.
 */
export function bm02StickyStackAnchor(containerTopPx: number, pageStickyTopPx: number): number {
  return Math.max(containerTopPx, pageStickyTopPx);
}

/**
 * CSS `top` of a summary row once it joins the freeze stack.
 * Row 0 sits under the tabs and the column head. Later rows stack beneath it.
 */
export function bm02SummaryStickyTopPx(
  cssStickyTopPx: number,
  theadPx: number,
  chromeBelowHeadPx: number,
  priorSummaryHeightsPx: readonly number[] = [],
): number {
  const n = (value: number) => (Number.isFinite(value) ? value : 0);
  let top = n(cssStickyTopPx) + n(theadPx) + n(chromeBelowHeadPx);
  for (const height of priorSummaryHeightsPx) top += n(height);
  return top;
}
