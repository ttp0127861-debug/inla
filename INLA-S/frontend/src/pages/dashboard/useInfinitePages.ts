import { useCallback, useEffect, useRef, useState, type Dispatch, type RefObject, type SetStateAction } from "react";

/** OpenAPI `PageSize` default. Mọi danh sách trên Tổng quan tải đúng số dòng này mỗi lần gọi. */
export const DASHBOARD_PAGE_SIZE = 20;

export type FetchedPage<T> = {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
};

export type InfinitePagesOptions<T> = {
  /** Gọi API cho đúng một trang. Không được tự lặp qua các trang khác. */
  fetchPage: (page: number, pageSize: number) => Promise<FetchedPage<T>>;
  /** Khóa chống trùng dòng khi offset dịch giữa hai lần gọi. */
  getKey: (item: T) => string;
  toErrorMessage: (error: unknown) => string;
  /** Đổi giá trị này để tải lại từ trang 1 (vd. sau khi lưu nháp). */
  reloadKey?: unknown;
  /** true: đổi `reloadKey` thì xóa dòng cũ và shimmer lại (vd. đổi bộ lọc). false: giữ dòng tới khi trang 1 mới về. */
  resetOnReload?: boolean;
  pageSize?: number;
};

export type InfinitePages<T> = {
  rows: T[];
  setRows: Dispatch<SetStateAction<T[]>>;
  total: number;
  initialLoading: boolean;
  loadingMore: boolean;
  error: string | null;
  moreError: string | null;
  hasMore: boolean;
  loadNext: () => void;
  sentinelRef: RefObject<HTMLDivElement | null>;
};

function appendUnique<T>(prev: T[], next: T[], getKey: (item: T) => string): T[] {
  if (next.length === 0) return prev;
  const seen = new Set(prev.map(getKey));
  const extra = next.filter((item) => !seen.has(getKey(item)));
  return extra.length === 0 ? prev : [...prev, ...extra];
}

function pageHasMore<T>(fetched: FetchedPage<T>): boolean {
  // Trang rỗng thì dừng, kể cả khi `total` lệch, để không gọi API vô hạn.
  return fetched.items.length > 0 && fetched.page * fetched.pageSize < fetched.total;
}

/**
 * Phân trang cuộn vô hạn: mở màn chỉ gọi trang 1; trang kế chỉ được gọi khi sentinel ở đáy danh sách
 * lọt vào vùng cuộn (`main`), hoặc khi user bấm «Thử lại». Mỗi lần chạm đáy gọi tối đa một trang.
 */
export function useInfinitePages<T>(options: InfinitePagesOptions<T>): InfinitePages<T> {
  const pageSize = options.pageSize ?? DASHBOARD_PAGE_SIZE;
  const [rows, setRows] = useState<T[]>([]);
  const [total, setTotal] = useState(0);
  const [initialLoading, setInitialLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [moreError, setMoreError] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const sentinelRef = useRef<HTMLDivElement>(null);
  const pageRef = useRef(0);
  const hasMoreRef = useRef(false);
  const inFlightRef = useRef(false);
  /** Tăng khi tải lại hoặc unmount: kết quả của lượt cũ bị bỏ qua. */
  const generationRef = useRef(0);
  // Đổi bộ lọc → xóa dòng cũ ngay trong render, không set state trong effect.
  const [loadedKey, setLoadedKey] = useState(options.reloadKey);
  if (loadedKey !== options.reloadKey) {
    setLoadedKey(options.reloadKey);
    if (options.resetOnReload) {
      setRows([]);
      setTotal(0);
      setHasMore(false);
      setError(null);
      setMoreError(null);
      setInitialLoading(true);
    }
  }
  const optionsRef = useRef(options);
  useEffect(() => {
    optionsRef.current = options;
  });

  useEffect(() => {
    generationRef.current += 1;
    const generation = generationRef.current;
    inFlightRef.current = false;
    hasMoreRef.current = false;
    const { fetchPage, toErrorMessage } = optionsRef.current;
    fetchPage(1, pageSize)
      .then((fetched) => {
        if (generation !== generationRef.current) return;
        setRows(fetched.items);
        setTotal(fetched.total);
        pageRef.current = fetched.page;
        const more = pageHasMore(fetched);
        hasMoreRef.current = more;
        setHasMore(more);
        setError(null);
        setMoreError(null);
      })
      .catch((loadError: unknown) => {
        if (generation !== generationRef.current) return;
        setError(toErrorMessage(loadError));
      })
      .finally(() => {
        if (generation === generationRef.current) setInitialLoading(false);
      });
    return () => {
      generationRef.current += 1;
    };
  }, [options.reloadKey, pageSize]);

  const loadNext = useCallback(() => {
    if (inFlightRef.current || !hasMoreRef.current) return;
    const generation = generationRef.current;
    const nextPage = pageRef.current + 1;
    const { fetchPage, getKey, toErrorMessage } = optionsRef.current;
    inFlightRef.current = true;
    setLoadingMore(true);
    fetchPage(nextPage, pageSize)
      .then((fetched) => {
        if (generation !== generationRef.current) return;
        setRows((prev) => appendUnique(prev, fetched.items, getKey));
        setTotal(fetched.total);
        pageRef.current = fetched.page;
        const more = pageHasMore(fetched);
        hasMoreRef.current = more;
        setHasMore(more);
        setMoreError(null);
      })
      .catch((loadError: unknown) => {
        if (generation !== generationRef.current) return;
        setMoreError(toErrorMessage(loadError));
      })
      .finally(() => {
        if (generation === generationRef.current) inFlightRef.current = false;
        setLoadingMore(false);
      });
  }, [pageSize]);

  useEffect(() => {
    const node = sentinelRef.current;
    if (!node || !hasMore || initialLoading) return;
    const root = node.closest("main");
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        loadNext();
      },
      { root: root instanceof HTMLElement ? root : null },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [hasMore, initialLoading, loadNext]);

  return { rows, setRows, total, initialLoading, loadingMore, error, moreError, hasMore, loadNext, sentinelRef };
}
