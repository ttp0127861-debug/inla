import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { quoteCssStickyTopPx, quotePageStickyTopPx } from "../../lib/bm02StickyTop";
import { computeSkuStickyState, SKU_SUMMARY_ROW_PX } from "../../lib/skuStickyStack";

/**
 * Đáy thanh tab báo giá khi đã dính: `viewportPx` để so với `getBoundingClientRect`, `cssPx` cho `top` sticky
 * (cùng cách tính với bảng Sales, regression gate BM02 mục 7).
 */
function usePageStickyTops(enabled: boolean): { viewportPx: number; cssPx: number } {
  const [tops, setTops] = useState({ viewportPx: 0, cssPx: 0 });
  useEffect(() => {
    if (!enabled) return;
    const measure = () => {
      const tabBar = document.querySelector<HTMLElement>("[data-quote-sticky-tabs]");
      const main = tabBar?.closest("main");
      const mainTop = main ? main.getBoundingClientRect().top : 0;
      const tabH = tabBar ? tabBar.getBoundingClientRect().height : 0;
      const parsedTop = tabBar ? Number.parseFloat(getComputedStyle(tabBar).top) : 0;
      const viewportPx = quotePageStickyTopPx(mainTop, tabH);
      const cssPx = quoteCssStickyTopPx(tabH, Number.isFinite(parsedTop) ? parsedTop : 0);
      setTops((prev) => (prev.viewportPx === viewportPx && prev.cssPx === cssPx ? prev : { viewportPx, cssPx }));
    };
    measure();
    const tabBar = document.querySelector<HTMLElement>("[data-quote-sticky-tabs]");
    const header = document.querySelector<HTMLElement>("header");
    const ro = new ResizeObserver(measure);
    if (tabBar) ro.observe(tabBar);
    if (header) ro.observe(header);
    window.addEventListener("resize", measure);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [enabled]);
  return enabled ? tops : { viewportPx: 0, cssPx: 0 };
}

const sameList = (a: readonly number[], b: readonly number[]) => a.length === b.length && a.every((v, i) => v === b[i]);

/**
 * Bảng SKU QA / R&D: hàng tóm tắt dính dưới header bảng khi cuộn, SKU đang xem được highlight (như bảng Sales).
 * `lineNumbers` theo thứ tự bảng; `expandedKey` đổi khi mở / đóng dòng. Tắt (`enabled = false`) thì không đo gì.
 */
export function useSkuStickyStack(lineNumbers: readonly number[], expanded: ReadonlySet<number>, enabled: boolean) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const theadRef = useRef<HTMLTableSectionElement | null>(null);
  const summaryRefs = useRef<(HTMLTableRowElement | null)[]>([]);
  const detailRefs = useRef(new Map<number, HTMLElement>());
  const [theadPx, setTheadPx] = useState(0);
  const [summaryHeights, setSummaryHeights] = useState<number[]>([]);
  const [frozenCount, setFrozenCount] = useState(0);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [pinned, setPinned] = useState<number[]>([]);
  const { viewportPx: pageStickyTopPx, cssPx: cssStickyTopPx } = usePageStickyTops(enabled);

  const lineKey = lineNumbers.join(",");
  const expandedKey = lineNumbers.filter((n) => expanded.has(n)).join(",");

  useEffect(() => {
    const thead = theadRef.current;
    if (!enabled || !thead) return;
    const measure = () => setTheadPx(Math.ceil(thead.getBoundingClientRect().height));
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(thead);
    return () => ro.disconnect();
  }, [enabled]);

  useEffect(() => {
    if (!enabled) return;
    const els = summaryRefs.current.slice(0, lineNumbers.length);
    const measureAll = () => {
      const next = els.map((el) => (el ? Math.ceil(el.getBoundingClientRect().height) : SKU_SUMMARY_ROW_PX));
      setSummaryHeights((prev) => (sameList(prev, next) ? prev : next));
    };
    measureAll();
    const ro = new ResizeObserver(measureAll);
    els.forEach((el) => el && ro.observe(el));
    return () => ro.disconnect();
    // lineKey thay cho mảng lineNumbers (mảng mới mỗi render).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, lineKey, theadPx]);

  const sync = useCallback(() => {
    const container = containerRef.current;
    if (!enabled || !container) return;
    const c = container.getBoundingClientRect();
    const rect = (el: Element | null | undefined) => {
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { top: r.top, bottom: r.bottom };
    };
    const order = lineKey ? lineKey.split(",").map(Number) : [];
    const open = new Set(expandedKey ? expandedKey.split(",").map(Number) : []);
    const next = computeSkuStickyState({
      containerTop: c.top,
      containerBottom: Math.min(c.bottom, window.innerHeight),
      pageStickyTopPx,
      theadPx,
      summaryHeights,
      rows: order.map((n, i) => ({
        open: open.has(n),
        // Đo ô đầu: ô mới là phần dính (`position: sticky` trên `td`), hàng `tr` vẫn cuộn theo bảng.
        summary: rect(summaryRefs.current[i]?.firstElementChild ?? summaryRefs.current[i]),
        detail: open.has(n) ? rect(detailRefs.current.get(n)) : null,
      })),
    });
    // Không setState khi không đổi (tránh render liên tục lúc cuộn — regression gate BM02 mục 5).
    setFrozenCount((prev) => (prev === next.frozenCount ? prev : next.frozenCount));
    setActiveIndex((prev) => (prev === next.activeIndex ? prev : next.activeIndex));
    setPinned((prev) => (sameList(prev, next.pinned) ? prev : next.pinned));
  }, [enabled, lineKey, expandedKey, pageStickyTopPx, theadPx, summaryHeights]);

  useLayoutEffect(() => {
    sync();
  }, [sync]);

  // Hàng vừa vào chồng dính chỉ dính sau lần render này: đo lại một lần để biết nó đã nằm đúng chỗ (bóng đổ).
  useEffect(() => {
    if (!enabled) return;
    const raf = requestAnimationFrame(sync);
    return () => cancelAnimationFrame(raf);
  }, [enabled, frozenCount, sync]);

  useEffect(() => {
    const container = containerRef.current;
    if (!enabled || !container) return;
    let raf = 0;
    const onScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(sync);
    };
    const scrollRoot = container.closest("main");
    scrollRoot?.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("scroll", onScroll, { passive: true });
    const ro = new ResizeObserver(onScroll);
    ro.observe(container);
    return () => {
      cancelAnimationFrame(raf);
      scrollRoot?.removeEventListener("scroll", onScroll);
      window.removeEventListener("scroll", onScroll);
      ro.disconnect();
    };
  }, [enabled, sync]);

  const setSummaryRef = useCallback((index: number) => (el: HTMLTableRowElement | null) => {
    summaryRefs.current[index] = el;
  }, []);
  const setDetailRef = useCallback((lineNumber: number) => (el: HTMLElement | null) => {
    if (el) detailRefs.current.set(lineNumber, el);
    else detailRefs.current.delete(lineNumber);
  }, []);

  return {
    containerRef,
    theadRef,
    setSummaryRef,
    setDetailRef,
    theadPx: enabled ? theadPx : 0,
    cssStickyTopPx,
    summaryHeights,
    frozenCount: enabled ? frozenCount : 0,
    activeIndex: enabled ? activeIndex : -1,
    pinned,
  };
}
