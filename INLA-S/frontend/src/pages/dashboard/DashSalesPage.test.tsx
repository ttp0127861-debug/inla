import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AuthUser } from "../../auth/cognito";
import type { QuotationTableRow } from "../../lib/quotationMappers";
import { DashSalesPage } from "./DashboardPages";

const auth = { user: null as AuthUser | null };
const listQuotations = vi.hoisted(() => vi.fn());
const observers = vi.hoisted(() => [] as MockObserver[]);

vi.mock("../../auth/AuthContext", () => ({
  useAuth: () => ({ user: auth.user }),
}));

vi.mock("../../api/reports", () => ({
  fetchOperationsReport: () => Promise.resolve({ total: 0, byWorkflowStatus: [] }),
  fetchBusinessReport: () => Promise.resolve({ sent: 0, won: 0, lost: 0, winRate: null, totalWonValue: 0 }),
}));

vi.mock("../../api/quotations", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../api/quotations")>();
  return {
    ...actual,
    listQuotations: (params: { page?: number; pageSize?: number }) => listQuotations(params),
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
  observers.length = 0;
  vi.unstubAllGlobals();
});

describe("DashSalesPage quotation list", () => {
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
