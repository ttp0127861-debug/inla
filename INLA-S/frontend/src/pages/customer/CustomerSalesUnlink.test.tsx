import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CustomerContext, CustomerSalesPage, type CustomerCtx } from "./CustomerPages";

const api = vi.hoisted(() => ({ removeSalesRelation: vi.fn(), listSalesRelations: vi.fn() }));

vi.mock("../../api/customers", async (orig) => ({
  ...(await orig<object>()),
  removeSalesRelation: (...a: unknown[]) => api.removeSalesRelation(...a),
  listSalesRelations: (...a: unknown[]) => api.listSalesRelations(...a),
  addSalesRelation: vi.fn(),
  customersErrorMessage: (e: unknown) => String(e),
}));
vi.mock("../../api/users", () => ({
  listAllUsers: () =>
    Promise.resolve({
      users: [{ username: "s1", email: "s1@x.vn", name: "Sales Một", role: "SALES", enabled: true }],
    }),
}));
vi.mock("../../auth/AuthContext", () => ({ useAuth: () => ({ user: { groups: ["ADMIN"] } }) }));

function renderPage() {
  const ctx = { customer: {}, reload: vi.fn(), isAdmin: true } as unknown as CustomerCtx;
  return render(
    <MemoryRouter initialEntries={["/customers/KH-1/sales"]}>
      <CustomerContext.Provider value={ctx}>
        <Routes>
          <Route path="/customers/:code/sales" element={<CustomerSalesPage />} />
        </Routes>
      </CustomerContext.Provider>
    </MemoryRouter>,
  );
}

describe("CustomerSalesPage — xác nhận gỡ liên kết", () => {
  beforeEach(() => {
    api.removeSalesRelation.mockReset().mockResolvedValue(undefined);
    api.listSalesRelations
      .mockReset()
      .mockResolvedValue({ sales: [{ salesUsername: "s1", status: "active", createdAt: "2026-01-01T00:00:00Z" }] });
  });
  afterEach(cleanup);

  it("bấm gỡ chỉ mở hộp xác nhận; Hủy không gọi API", async () => {
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Gỡ liên kết" }));
    expect(screen.getByText("Xác nhận gỡ liên kết")).toBeTruthy();
    expect(screen.getByText(/Gỡ Sales Một khỏi khách hàng KH-1/)).toBeTruthy();
    expect(api.removeSalesRelation).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Hủy" }));
    expect(screen.queryByText("Xác nhận gỡ liên kết")).toBeNull();
    expect(api.removeSalesRelation).not.toHaveBeenCalled();
  });

  it("xác nhận gọi đúng một lần, tải lại và đóng hộp", async () => {
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Gỡ liên kết" }));
    const buttons = screen.getAllByRole("button", { name: "Gỡ liên kết" });
    fireEvent.click(buttons[buttons.length - 1]!);
    await waitFor(() => expect(screen.queryByText("Xác nhận gỡ liên kết")).toBeNull());
    expect(api.removeSalesRelation).toHaveBeenCalledTimes(1);
    expect(api.removeSalesRelation).toHaveBeenCalledWith("KH-1", "s1");
    expect(api.listSalesRelations).toHaveBeenCalledTimes(2);
  });
});
