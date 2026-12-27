import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { Link, MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CustomerQuotesPage } from "./CustomerPages";

const api = vi.hoisted(() => ({ listCustomerQuotations: vi.fn() }));

vi.mock("../../api/quotations", async (orig) => ({
  ...(await orig<object>()),
  listCustomerQuotations: (...a: unknown[]) => api.listCustomerQuotations(...a),
}));
vi.mock("../../auth/AuthContext", () => ({ useAuth: () => ({ user: { groups: ["ADMIN"] } }) }));

function quote(n: number) {
  return {
    code: `QUO-261201-001-${String(n).padStart(3, "0")}`,
    workflowStatus: "approved",
    businessOutcome: "not_updated",
    salesOwnerUsername: "s1",
    createdAt: "2026-12-01T00:00:00Z",
  };
}

function listed(page: number, total: number) {
  const count = Math.min(50, total - (page - 1) * 50);
  return {
    quotations: Array.from({ length: count }, (_, i) => quote((page - 1) * 50 + i + 1)),
    page,
    pageSize: 50,
    total,
  };
}

function renderPage() {
  return render(
    <MemoryRouter initialEntries={["/customers/KH-1/quotes"]}>
      <Link to="/customers/KH-2/quotes">sang KH-2</Link>
      <Routes>
        <Route path="/customers/:code/quotes" element={<CustomerQuotesPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("CustomerQuotesPage — phân trang", () => {
  let reachBottom: () => void = () => {};

  beforeEach(() => {
    api.listCustomerQuotations.mockReset();
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        constructor(callback: (entries: { isIntersecting: boolean }[]) => void) {
          reachBottom = () => callback([{ isIntersecting: true }]);
        }
        observe() {}
        disconnect() {}
      },
    );
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("total 80: cuộn tới đáy gọi page=2 và hiện đủ 80 dòng", async () => {
    api.listCustomerQuotations.mockImplementation((_code: string, p: { page: number }) =>
      Promise.resolve(listed(p.page, 80)),
    );
    renderPage();
    await screen.findByText("QUO-261201-001-050");
    expect(screen.getByTestId("customer-quotes-more")).toBeTruthy();
    expect(screen.queryByText("QUO-261201-001-051")).toBeNull();

    await act(async () => reachBottom());

    expect(api.listCustomerQuotations).toHaveBeenLastCalledWith("KH-1", { page: 2, pageSize: 50 });
    expect(screen.getByText("QUO-261201-001-080")).toBeTruthy();
    expect(screen.getAllByRole("row")).toHaveLength(81);
    expect(screen.queryByTestId("customer-quotes-more")).toBeNull();
  });

  it("đổi khách: xóa dòng và lỗi cũ, tải lại từ trang 1", async () => {
    api.listCustomerQuotations.mockRejectedValueOnce(new Error("boom"));
    renderPage();
    await screen.findByText(/Không thể hoàn tất thao tác/);

    api.listCustomerQuotations.mockResolvedValue(listed(1, 1));
    await act(async () => {
      fireEvent.click(screen.getByText("sang KH-2"));
    });

    expect(api.listCustomerQuotations).toHaveBeenLastCalledWith("KH-2", { page: 1, pageSize: 50 });
    expect(screen.getByText("QUO-261201-001-001")).toBeTruthy();
    expect(screen.queryByText(/Không thể hoàn tất thao tác/)).toBeNull();
  });
});
