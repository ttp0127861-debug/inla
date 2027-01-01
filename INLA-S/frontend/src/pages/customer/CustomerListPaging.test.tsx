import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CustomerHistoryPage, CustomerListPage } from "./CustomerPages";

const api = vi.hoisted(() => ({ listCustomers: vi.fn(), listCustomerHistory: vi.fn() }));

vi.mock("../../api/customers", async (orig) => ({
  ...(await orig<object>()),
  listCustomers: (...a: unknown[]) => api.listCustomers(...a),
  listCustomerHistory: (...a: unknown[]) => api.listCustomerHistory(...a),
}));
vi.mock("../../auth/AuthContext", () => ({ useAuth: () => ({ user: { groups: ["ADMIN"] } }) }));

type Params = { page: number; pageSize: number; q?: string };

function pageNumbers({ page, pageSize }: Params, total: number) {
  const start = (page - 1) * pageSize;
  return Array.from({ length: Math.min(pageSize, total - start) }, (_, i) => start + i + 1);
}

function customers(params: Params, total: number) {
  return {
    customers: pageNumbers(params, total).map((n) => ({
      code: `KH-${n}`,
      name: `Khách ${n}`,
      customerType: "business",
      taxId: String(n),
      // Đủ 3 tỉnh để không kích hoạt tải thêm cho bộ lọc Tỉnh/Thành phố.
      province: `Tỉnh ${n % 3}`,
      status: 1,
    })),
    page: params.page,
    pageSize: params.pageSize,
    total,
  };
}

describe("Phân trang danh sách và lịch sử khách hàng", () => {
  let reachBottom: () => void = () => {};

  beforeEach(() => {
    api.listCustomers.mockReset();
    api.listCustomerHistory.mockReset();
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

  it("danh sách total 150: tải page=2, hiện đúng tổng; lọc thì về trang 1", async () => {
    api.listCustomers.mockImplementation((p: Params) => Promise.resolve(customers(p, p.q ? 1 : 150)));
    render(
      <MemoryRouter>
        <CustomerListPage />
      </MemoryRouter>,
    );
    await screen.findByText("Hiển thị 100 / tổng 150 khách hàng");

    await act(async () => reachBottom());

    expect(api.listCustomers).toHaveBeenLastCalledWith(expect.objectContaining({ page: 2, pageSize: 100 }));
    expect(screen.getByText("Hiển thị 150 / tổng 150 khách hàng")).toBeTruthy();
    expect(screen.getByText("Khách 150")).toBeTruthy();
    expect(screen.queryByTestId("customer-list-more")).toBeNull();

    fireEvent.change(screen.getByPlaceholderText("Tên KH, MST, SĐT, email..."), { target: { value: "a" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Lọc" }));
    });

    expect(api.listCustomers).toHaveBeenLastCalledWith(expect.objectContaining({ q: "a", page: 1 }));
    expect(screen.getByText("Hiển thị 1 / tổng 1 khách hàng")).toBeTruthy();
    expect(screen.queryByText("Khách 150")).toBeNull();
  });

  it("lịch sử total 60: tải page=2 và hiện đúng tổng", async () => {
    api.listCustomerHistory.mockImplementation((_code: string, p: Params) =>
      Promise.resolve({
        snapshots: pageNumbers(p, 60).map((n) => ({
          version: 61 - n,
          snapshotAt: "2026-12-01T00:00:00Z",
          customerType: "business",
          contacts: [],
        })),
        page: p.page,
        pageSize: p.pageSize,
        total: 60,
      }),
    );
    render(
      <MemoryRouter initialEntries={["/customers/KH-1/history"]}>
        <Routes>
          <Route path="/customers/:code/history" element={<CustomerHistoryPage />} />
        </Routes>
      </MemoryRouter>,
    );
    await screen.findByText("Hiển thị 50 / tổng 60 phiên bản");

    await act(async () => reachBottom());

    expect(api.listCustomerHistory).toHaveBeenLastCalledWith("KH-1", { page: 2, pageSize: 50 });
    expect(screen.getByText("Hiển thị 60 / tổng 60 phiên bản")).toBeTruthy();
    expect(screen.getByText("Phiên bản 1")).toBeTruthy();
  });

  it("lịch sử tải lỗi: chỉ hiện thông báo lỗi, không hiện trạng thái rỗng", async () => {
    api.listCustomerHistory.mockRejectedValue(new Error("boom"));
    render(
      <MemoryRouter initialEntries={["/customers/KH-1/history"]}>
        <Routes>
          <Route path="/customers/:code/history" element={<CustomerHistoryPage />} />
        </Routes>
      </MemoryRouter>,
    );

    await screen.findByText("Không thể hoàn tất thao tác. Vui lòng thử lại.");
    expect(screen.queryByText("Chưa có phiên bản lịch sử.")).toBeNull();
  });
});
