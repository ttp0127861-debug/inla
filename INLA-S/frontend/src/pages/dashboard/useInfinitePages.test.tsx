import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { InfiniteListFooter } from "./InfiniteListFooter";
import { DASHBOARD_PAGE_SIZE, useInfinitePages, type FetchedPage } from "./useInfinitePages";

type Row = { id: string };

const observers: MockObserver[] = [];

class MockObserver {
  readonly observed: Element[] = [];
  disconnected = false;
  constructor(
    readonly callback: IntersectionObserverCallback,
    readonly options?: IntersectionObserverInit,
  ) {
    observers.push(this);
  }
  observe(node: Element) {
    this.observed.push(node);
  }
  unobserve() {}
  disconnect() {
    this.disconnected = true;
  }
  takeRecords() {
    return [];
  }
}

function liveObserver(): MockObserver | undefined {
  return observers.filter((observer) => !observer.disconnected).at(-1);
}

function fire(isIntersecting: boolean) {
  const observer = liveObserver();
  if (!observer) throw new Error("no live IntersectionObserver");
  act(() => {
    observer.callback(
      [{ isIntersecting } as IntersectionObserverEntry],
      observer as unknown as IntersectionObserver,
    );
  });
}

function rows(from: number, count: number): Row[] {
  return Array.from({ length: count }, (_, i) => ({ id: `R${from + i}` }));
}

function page(items: Row[], pageNumber: number, total: number): FetchedPage<Row> {
  return { items, page: pageNumber, pageSize: DASHBOARD_PAGE_SIZE, total };
}

/** Trả về promise điều khiển được để kiểm tra trạng thái lúc request đang chạy. */
function deferred<T>() {
  let resolve: (value: T) => void = () => {};
  let reject: (reason: unknown) => void = () => {};
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function Harness({
  fetchPage,
  reloadKey,
  resetOnReload,
}: {
  fetchPage: (page: number, pageSize: number) => Promise<FetchedPage<Row>>;
  reloadKey?: unknown;
  resetOnReload?: boolean;
}) {
  const list = useInfinitePages<Row>({
    fetchPage,
    getKey: (row) => row.id,
    toErrorMessage: (error) => (error instanceof Error ? error.message : "lỗi"),
    reloadKey,
    resetOnReload,
  });
  return (
    <main data-testid="scroll-root">
      {list.initialLoading ? <p>Đang tải</p> : null}
      {list.error ? <p role="alert">{list.error}</p> : null}
      <ul>
        {list.rows.map((row) => (
          <li key={row.id}>{row.id}</li>
        ))}
      </ul>
      <p data-testid="total">{list.total}</p>
      <InfiniteListFooter
        sentinelRef={list.sentinelRef}
        hasMore={list.hasMore}
        loadingMore={list.loadingMore}
        moreError={list.moreError}
        onRetry={list.loadNext}
        testId="more"
      />
    </main>
  );
}

beforeEach(() => {
  vi.stubGlobal("IntersectionObserver", MockObserver);
});

afterEach(() => {
  cleanup();
  observers.length = 0;
  vi.unstubAllGlobals();
});

describe("useInfinitePages", () => {
  it("calls the API exactly once, for page 1 with 20 rows, when the screen opens", async () => {
    const fetchPage = vi.fn().mockResolvedValue(page(rows(1, 20), 1, 100));
    render(<Harness fetchPage={fetchPage} />);

    await screen.findByText("R20");
    expect(fetchPage).toHaveBeenCalledTimes(1);
    expect(fetchPage).toHaveBeenCalledWith(1, 20);
    expect(screen.getAllByRole("listitem")).toHaveLength(20);
    expect(screen.getByTestId("total")).toHaveTextContent("100");
  });

  it("does not fetch the next page until the bottom sentinel becomes visible", async () => {
    const fetchPage = vi.fn().mockResolvedValue(page(rows(1, 20), 1, 100));
    render(<Harness fetchPage={fetchPage} />);
    await screen.findByText("R20");
    await waitFor(() => expect(liveObserver()).toBeDefined());

    fire(false);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(fetchPage).toHaveBeenCalledTimes(1);
  });

  it("observes the sentinel inside the scrolling <main>", async () => {
    const fetchPage = vi.fn().mockResolvedValue(page(rows(1, 20), 1, 100));
    render(<Harness fetchPage={fetchPage} />);
    await waitFor(() => expect(liveObserver()).toBeDefined());

    const observer = liveObserver()!;
    expect(observer.options?.root).toBe(screen.getByTestId("scroll-root"));
    expect(observer.observed).toEqual([screen.getByTestId("more")]);
  });

  it("fetches exactly the next page when the user scrolls to the bottom, and appends it", async () => {
    const fetchPage = vi.fn((pageNumber: number) =>
      Promise.resolve(page(rows((pageNumber - 1) * 20 + 1, 20), pageNumber, 100)),
    );
    render(<Harness fetchPage={fetchPage} />);
    await screen.findByText("R20");
    await waitFor(() => expect(liveObserver()).toBeDefined());

    fire(true);
    await screen.findByText("R40");
    expect(fetchPage).toHaveBeenCalledTimes(2);
    expect(fetchPage).toHaveBeenLastCalledWith(2, 20);
    expect(screen.getAllByRole("listitem")).toHaveLength(40);

    fire(true);
    await screen.findByText("R60");
    expect(fetchPage).toHaveBeenCalledTimes(3);
    expect(fetchPage).toHaveBeenLastCalledWith(3, 20);
  });

  it("sends only one request while a page is in flight, even if the sentinel fires again", async () => {
    const page2 = deferred<FetchedPage<Row>>();
    const fetchPage = vi.fn((pageNumber: number) =>
      pageNumber === 1 ? Promise.resolve(page(rows(1, 20), 1, 100)) : page2.promise,
    );
    render(<Harness fetchPage={fetchPage} />);
    await screen.findByText("R20");
    await waitFor(() => expect(liveObserver()).toBeDefined());

    fire(true);
    fire(true);
    fire(true);
    expect(fetchPage).toHaveBeenCalledTimes(2);
    expect(screen.getByRole("status")).toHaveTextContent("Đang tải thêm");
    expect(screen.getAllByRole("listitem")).toHaveLength(20);

    await act(async () => page2.resolve(page(rows(21, 20), 2, 100)));
    expect(screen.getAllByRole("listitem")).toHaveLength(40);
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("stops at the last page: no sentinel and no further request", async () => {
    const fetchPage = vi.fn((pageNumber: number) =>
      Promise.resolve(page(rows((pageNumber - 1) * 20 + 1, pageNumber === 1 ? 20 : 5), pageNumber, 25)),
    );
    render(<Harness fetchPage={fetchPage} />);
    await screen.findByText("R20");
    await waitFor(() => expect(liveObserver()).toBeDefined());

    fire(true);
    await screen.findByText("R25");
    await waitFor(() => expect(screen.queryByTestId("more")).not.toBeInTheDocument());
    expect(liveObserver()).toBeUndefined();
    expect(fetchPage).toHaveBeenCalledTimes(2);
  });

  it("shows no sentinel when page 1 already holds every row", async () => {
    const fetchPage = vi.fn().mockResolvedValue(page(rows(1, 7), 1, 7));
    render(<Harness fetchPage={fetchPage} />);
    await screen.findByText("R7");

    expect(screen.queryByTestId("more")).not.toBeInTheDocument();
    expect(observers).toHaveLength(0);
    expect(fetchPage).toHaveBeenCalledTimes(1);
  });

  it("stops when a page comes back empty even if total still claims more rows", async () => {
    const fetchPage = vi.fn((pageNumber: number) =>
      Promise.resolve(pageNumber === 1 ? page(rows(1, 20), 1, 100) : page([], 2, 100)),
    );
    render(<Harness fetchPage={fetchPage} />);
    await screen.findByText("R20");
    await waitFor(() => expect(liveObserver()).toBeDefined());

    fire(true);
    await waitFor(() => expect(screen.queryByTestId("more")).not.toBeInTheDocument());
    expect(fetchPage).toHaveBeenCalledTimes(2);
  });

  it("skips rows already shown when the offset shifts between pages", async () => {
    const fetchPage = vi.fn((pageNumber: number) =>
      Promise.resolve(pageNumber === 1 ? page(rows(1, 20), 1, 40) : page(rows(20, 20), 2, 40)),
    );
    render(<Harness fetchPage={fetchPage} />);
    await screen.findByText("R20");
    await waitFor(() => expect(liveObserver()).toBeDefined());

    fire(true);
    await screen.findByText("R39");
    expect(screen.getAllByText("R20")).toHaveLength(1);
    expect(screen.getAllByRole("listitem")).toHaveLength(39);
  });

  it("keeps loaded rows when the next page fails, and «Thử lại» refetches that same page", async () => {
    let failPage2 = true;
    const fetchPage = vi.fn((pageNumber: number) => {
      if (pageNumber === 1) return Promise.resolve(page(rows(1, 20), 1, 40));
      if (failPage2) return Promise.reject(new Error("Mất kết nối"));
      return Promise.resolve(page(rows(21, 20), 2, 40));
    });
    render(<Harness fetchPage={fetchPage} />);
    await screen.findByText("R20");
    await waitFor(() => expect(liveObserver()).toBeDefined());

    fire(true);
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Mất kết nối");
    expect(screen.getAllByRole("listitem")).toHaveLength(20);

    failPage2 = false;
    act(() => screen.getByRole("button", { name: "Thử lại" }).click());
    await screen.findByText("R40");
    expect(fetchPage).toHaveBeenCalledTimes(3);
    expect(fetchPage.mock.calls.map(([n]) => n)).toEqual([1, 2, 2]);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("shows the error and never sets up scrolling when page 1 fails", async () => {
    const fetchPage = vi.fn().mockRejectedValue(new Error("Không thể load"));
    render(<Harness fetchPage={fetchPage} />);

    expect(await screen.findByRole("alert")).toHaveTextContent("Không thể load");
    expect(screen.queryByText("Đang tải")).not.toBeInTheDocument();
    expect(screen.queryByTestId("more")).not.toBeInTheDocument();
    expect(observers).toHaveLength(0);
    expect(fetchPage).toHaveBeenCalledTimes(1);
  });

  it("reloads from page 1 when reloadKey changes and drops a page still in flight", async () => {
    const stalePage2 = deferred<FetchedPage<Row>>();
    let generation = 1;
    const fetchPage = vi.fn((pageNumber: number) => {
      if (pageNumber === 2) return stalePage2.promise;
      return Promise.resolve(page(generation === 1 ? rows(1, 20) : rows(101, 20), 1, 40));
    });
    const { rerender } = render(<Harness fetchPage={fetchPage} reloadKey={1} />);
    await screen.findByText("R20");
    await waitFor(() => expect(liveObserver()).toBeDefined());
    fire(true);
    expect(fetchPage).toHaveBeenCalledTimes(2);

    generation = 2;
    rerender(<Harness fetchPage={fetchPage} reloadKey={2} />);
    await screen.findByText("R120");
    expect(fetchPage).toHaveBeenCalledTimes(3);
    expect(fetchPage).toHaveBeenLastCalledWith(1, 20);

    await act(async () => stalePage2.resolve(page(rows(21, 20), 2, 40)));
    expect(screen.queryByText("R21")).not.toBeInTheDocument();
    expect(screen.getAllByRole("listitem")).toHaveLength(20);
  });

  it("keeps old rows while reloading by default, but clears them at once with resetOnReload", async () => {
    const next = deferred<FetchedPage<Row>>();
    const fetchPage = vi.fn((_page: number) =>
      fetchPage.mock.calls.length === 1 ? Promise.resolve(page(rows(1, 20), 1, 40)) : next.promise,
    );
    const { rerender } = render(<Harness fetchPage={fetchPage} reloadKey="a" />);
    await screen.findByText("R20");

    rerender(<Harness fetchPage={fetchPage} reloadKey="b" />);
    expect(screen.getAllByRole("listitem")).toHaveLength(20);
    expect(screen.queryByText("Đang tải")).not.toBeInTheDocument();

    rerender(<Harness fetchPage={fetchPage} reloadKey="c" resetOnReload />);
    expect(screen.queryAllByRole("listitem")).toHaveLength(0);
    expect(screen.getByText("Đang tải")).toBeInTheDocument();
    expect(screen.queryByTestId("more")).not.toBeInTheDocument();

    await act(async () => next.resolve(page(rows(501, 3), 1, 3)));
    expect(screen.getAllByRole("listitem")).toHaveLength(3);
    expect(screen.queryByText("Đang tải")).not.toBeInTheDocument();
  });

  it("does not refetch on a re-render that keeps the same reloadKey", async () => {
    const fetchPage = vi.fn().mockResolvedValue(page(rows(1, 20), 1, 100));
    const { rerender } = render(<Harness fetchPage={fetchPage} reloadKey="a" />);
    await screen.findByText("R20");

    rerender(<Harness fetchPage={vi.fn().mockResolvedValue(page([], 1, 0))} reloadKey="a" />);
    rerender(<Harness fetchPage={fetchPage} reloadKey="a" />);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(fetchPage).toHaveBeenCalledTimes(1);
  });

  it("disconnects the observer on unmount", async () => {
    const fetchPage = vi.fn().mockResolvedValue(page(rows(1, 20), 1, 100));
    const { unmount } = render(<Harness fetchPage={fetchPage} />);
    await waitFor(() => expect(liveObserver()).toBeDefined());

    unmount();
    expect(liveObserver()).toBeUndefined();
  });
});
