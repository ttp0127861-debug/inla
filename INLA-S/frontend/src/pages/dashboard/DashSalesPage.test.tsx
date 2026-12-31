import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AuthUser } from "../../auth/cognito";
import type { QuotationTableRow } from "../../lib/quotationMappers";
import { DashSalesPage } from "./DashboardPages";

const auth = { user: null as AuthUser | null };
const listQuotations = vi.hoisted(() => vi.fn());
const observers = vi.hoisted(() => [] as MockObserver[]);
const fetchOperationsReport = vi.hoisted(() => vi.fn());
const fetchBusinessReport = vi.hoisted(() => vi.fn());
const listTaskInbox = vi.hoisted(() => vi.fn());
const operationsTotal = vi.hoisted(() => ({ value: 0 }));

vi.mock("../../auth/AuthContext", () => ({
  useAuth: () => ({ user: auth.user }),
}));

vi.mock("../../api/reports", () => ({
  fetchOperationsReport: (params: unknown) => {
    return fetchOperationsReport(params) ?? Promise.resolve({ total: operationsTotal.value, byWorkflowStatus: [] });
  },
  fetchBusinessReport: (params: unknown) => {
    return fetchBusinessReport(params) ?? Promise.resolve({ sent: 0, won: 0, lost: 0, winRate: null });
  },
}));

vi.mock("../../api/quotations", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../api/quotations")>();
  return {
    ...actual,
    listQuotations: (params: { page?: number; pageSize?: number }) => listQuotations(params),
    listTaskInbox: (params: unknown) => listTaskInbox(params),
  };
});

class MockObserver {
  constructor(readonly callback: IntersectionObserverCallback) {
    observers.push(this);
  }
  observe() {}
  unobserve() {}
  disconnect() {}
  takeRecords() {
    return [];
  }
}

function userSales(): AuthUser {
  return {
    email: "sales@example.com",
    username: "sales",
    name: "Sales",
    initials: "S",
    groups: ["SALES"],
    role: "SALES",
    level: "",
  };
}

function row(code: string): QuotationTableRow {
  return {
    code,
    salesOwnerUsername: "sales@example.com",
    customerId: null,
    contactId: null,
    customerSnapshotId: null,
    contactSnapshotId: null,
    clonedFromSnapshotId: null,
    workflowStatus: "draft",
    businessOutcome: "not_updated",
    currentCycleId: null,
    createdAt: "2020-01-01T00:00:00.000Z",
    createdBy: null,
    cancelledAt: null,
    cancelledBy: null,
    customerName: "Khách",
  };
}

function page(quotations: QuotationTableRow[], pageNumber: number, total: number) {
  return { quotations, page: pageNumber, pageSize: 20, total };
}

function renderSales() {
  auth.user = userSales();
  render(
    <MemoryRouter>
      <main>
        <DashSalesPage />
      </main>
    </MemoryRouter>,
  );
}

/** Observer được tạo trong useEffect (sau khi DOM đã có link) — chờ nó xuất hiện thay vì giả định đã có. */
async function intersectSentinel() {
  await waitFor(() => expect(observers.length).toBeGreaterThan(0));
  const observer = observers.at(-1)!;
  act(() => {
    observer.callback(
      [{ isIntersecting: true } as IntersectionObserverEntry],
      observer as unknown as IntersectionObserver,
    );
  });
}

afterEach(() => {
  cleanup();
  listQuotations.mockReset();
  fetchOperationsReport.mockReset();
  fetchBusinessReport.mockReset();
  listTaskInbox.mockReset();
  observers.length = 0;
  operationsTotal.value = 0;
  vi.unstubAllGlobals();
});

describe("DashSalesPage quotation list", () => {
  it("opens with exactly three requests: one list page of 20 and the two report summaries", async () => {
    vi.stubGlobal("IntersectionObserver", MockObserver);
    listQuotations.mockResolvedValue(page(Array.from({ length: 20 }, (_, i) => row(`QUO-261201-${100 + i}-01`)), 1, 644));

    renderSales();
    await screen.findByRole("link", { name: "QUO-261201-119-01" });
    await waitFor(() => expect(observers.length).toBeGreaterThan(0));
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(listQuotations).toHaveBeenCalledTimes(1);
    expect(listQuotations).toHaveBeenCalledWith({ page: 1, pageSize: 20 });
    expect(fetchOperationsReport).toHaveBeenCalledTimes(1);
    expect(fetchBusinessReport).toHaveBeenCalledTimes(1);
    expect(listTaskInbox).not.toHaveBeenCalled();
    expect(screen.getByTestId("sales-quote-list-more")).toBeInTheDocument();
  });

  it("phụ đề tổng quan nói rõ là số của riêng Sales, gồm nháp, không ghi «toàn bộ công ty»", async () => {
    vi.stubGlobal("IntersectionObserver", MockObserver);
    operationsTotal.value = 5;
    listQuotations.mockResolvedValue(page([row("QUO-261201-963-01")], 1, 1));

    renderSales();
    await screen.findByRole("link", { name: "QUO-261201-963-01" });

    expect(screen.getByText("Báo giá của bạn trong 30 ngày qua (gồm nháp)")).toBeInTheDocument();
    expect(screen.queryByText(/toàn bộ công ty/i)).not.toBeInTheDocument();
  });

  it("does not ask for page 2 when the sentinel reports it is not visible", async () => {
    vi.stubGlobal("IntersectionObserver", MockObserver);
    listQuotations.mockResolvedValue(page([row("QUO-261201-963-01")], 1, 40));

    renderSales();
    await screen.findByRole("link", { name: "QUO-261201-963-01" });
    await waitFor(() => expect(observers.length).toBeGreaterThan(0));
    const observer = observers.at(-1)!;
    act(() => {
      observer.callback([{ isIntersecting: false } as IntersectionObserverEntry], observer as unknown as IntersectionObserver);
    });

    expect(listQuotations).toHaveBeenCalledTimes(1);
  });

  it("stops after the last page: no sentinel and no request beyond total", async () => {
    vi.stubGlobal("IntersectionObserver", MockObserver);
    listQuotations.mockImplementation((params: { page?: number }) =>
      Promise.resolve(
        params.page === 2 ? page([row("QUO-261201-963-02")], 2, 21) : page([row("QUO-261201-963-01")], 1, 21),
      ),
    );

    renderSales();
    await screen.findByRole("link", { name: "QUO-261201-963-01" });
    await intersectSentinel();
    await screen.findByRole("link", { name: "QUO-261201-963-02" });

    await waitFor(() => expect(screen.queryByTestId("sales-quote-list-more")).not.toBeInTheDocument());
    expect(listQuotations).toHaveBeenCalledTimes(2);
  });

  it("keeps loaded rows when page 2 fails and retries the same page on «Thử lại»", async () => {
    vi.stubGlobal("IntersectionObserver", MockObserver);
    let failPage2 = true;
    listQuotations.mockImplementation((params: { page?: number }) => {
      if (params.page === 2) {
        return failPage2 ? Promise.reject(new Error("x")) : Promise.resolve(page([row("QUO-261201-963-02")], 2, 40));
      }
      return Promise.resolve(page([row("QUO-261201-963-01")], 1, 40));
    });

    renderSales();
    await screen.findByRole("link", { name: "QUO-261201-963-01" });
    await intersectSentinel();
    const more = screen.getByTestId("sales-quote-list-more");
    expect(await within(more).findByRole("alert")).toHaveTextContent("Không tải được dữ liệu. Vui lòng thử lại sau.");
    expect(screen.getByRole("link", { name: "QUO-261201-963-01" })).toBeInTheDocument();

    failPage2 = false;
    act(() => within(more).getByRole("button", { name: "Thử lại" }).click());
    expect(await screen.findByRole("link", { name: "QUO-261201-963-02" })).toBeInTheDocument();
    expect(listQuotations.mock.calls.map(([p]) => p.page)).toEqual([1, 2, 2]);
  });

  it("loads 20 rows per request and keeps them while the next page loads", async () => {
    vi.stubGlobal("IntersectionObserver", MockObserver);
    let resolvePage2: (value: ReturnType<typeof page>) => void = () => {};
    const page2 = new Promise<ReturnType<typeof page>>((resolve) => {
      resolvePage2 = resolve;
    });
    listQuotations.mockImplementation((params: { page?: number }) => {
      if (params.page === 2) return page2;
      return Promise.resolve(page([row("QUO-261201-963-01")], 1, 40));
    });

    renderSales();

    expect(await screen.findByRole("link", { name: "QUO-261201-963-01" })).toBeInTheDocument();
    expect(screen.getByText("Báo giá của bạn")).toBeInTheDocument();
    expect(listQuotations).toHaveBeenCalledTimes(1);
    expect(listQuotations).toHaveBeenCalledWith({ page: 1, pageSize: 20 });

    await intersectSentinel();
    await intersectSentinel();

    expect(await screen.findByRole("status")).toHaveTextContent("Đang tải thêm");
    expect(screen.getByRole("link", { name: "QUO-261201-963-01" })).toBeInTheDocument();
    expect(listQuotations).toHaveBeenCalledTimes(2);
    expect(listQuotations).toHaveBeenLastCalledWith({ page: 2, pageSize: 20 });

    resolvePage2(page([row("QUO-261201-963-02")], 2, 40));

    expect(await screen.findByRole("link", { name: "QUO-261201-963-02" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "QUO-261201-963-01" })).toBeInTheDocument();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("shows the sales list in API order without sorting by createdAt", async () => {
    vi.stubGlobal("IntersectionObserver", MockObserver);
    const older = { ...row("QUO-200101-963-01"), createdAt: "2020-01-01T00:00:00.000Z" };
    const newer = { ...row("QUO-260601-963-01"), createdAt: "2026-06-01T00:00:00.000Z" };
    listQuotations.mockResolvedValue(page([older, newer], 1, 2));

    renderSales();

    const table = await screen.findByRole("table");
    expect(within(table).getAllByRole("link").map((link) => link.textContent)).toEqual(["QUO-200101-963-01", "QUO-260601-963-01"]);
  });

  it("tải lại trang 1 khi có inla:draft-saved và gỡ listener khi unmount", async () => {
    vi.stubGlobal("IntersectionObserver", MockObserver);
    listQuotations.mockResolvedValue(page([row("QUO-261201-963-01")], 1, 1));
    renderSales();
    await screen.findByRole("link", { name: "QUO-261201-963-01" });
    expect(listQuotations).toHaveBeenCalledTimes(1);

    act(() => {
      window.dispatchEvent(new CustomEvent("inla:draft-saved", { detail: { code: "X" } }));
    });
    await waitFor(() => expect(listQuotations).toHaveBeenCalledTimes(2));
    expect(listQuotations).toHaveBeenLastCalledWith({ page: 1, pageSize: 20 });

    cleanup();
    window.dispatchEvent(new CustomEvent("inla:draft-saved", { detail: { code: "X" } }));
    expect(listQuotations).toHaveBeenCalledTimes(2);
  });
});

describe("DashSalesPage KPI khi API lỗi hoặc treo", () => {
  const tile = (label: string) => screen.getByText(label).closest("article")!;

  it.each([
    ["lỗi", () => Promise.reject(new Error("500"))],
    ["treo", () => new Promise(() => {})],
  ])("báo cáo vận hành %s: ô «đang xử lý» không hiện 0, các ô kinh doanh vẫn đúng", async (kind, operations) => {
    fetchOperationsReport.mockImplementation(operations);
    fetchBusinessReport.mockResolvedValue({ sent: 4, won: 3, lost: 1, winRate: 0.75 });
    listQuotations.mockResolvedValue(page([], 1, 0));

    renderSales();

    await waitFor(() => expect(within(tile("Đã gửi khách hàng")).getByText("4")).toBeInTheDocument());
    const inProgress = tile("Báo giá đang xử lý");
    if (kind === "lỗi") await waitFor(() => expect(within(inProgress).getByText("—")).toBeInTheDocument());
    else expect(inProgress).toHaveAttribute("aria-busy", "true");
    expect(within(inProgress).queryByText("0")).not.toBeInTheDocument();
  });

  it("báo cáo kinh doanh lỗi: ba ô kinh doanh hiện «—», ô «đang xử lý» vẫn đúng", async () => {
    fetchOperationsReport.mockResolvedValue({
      total: 7,
      byWorkflowStatus: [{ workflowStatus: "qa_rnd_review", count: 7 }],
    });
    fetchBusinessReport.mockRejectedValue(new Error("500"));
    listQuotations.mockResolvedValue(page([], 1, 0));

    renderSales();

    await waitFor(() => expect(within(tile("Đã gửi khách hàng")).getByText("—")).toBeInTheDocument());
    expect(within(tile("Thành công (Won)")).getByText("—")).toBeInTheDocument();
    expect(within(tile("Thất bại (Lost)")).getByText("—")).toBeInTheDocument();
    expect(within(tile("Báo giá đang xử lý")).getByText("7")).toBeInTheDocument();
  });
});
