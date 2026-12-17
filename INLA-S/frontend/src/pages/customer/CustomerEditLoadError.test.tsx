import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CustomerEditPage } from "./CustomerPages";

const api = vi.hoisted(() => ({ getCustomer: vi.fn() }));

vi.mock("../../api/customers", async (orig) => ({
  ...(await orig<object>()),
  getCustomer: (...a: unknown[]) => api.getCustomer(...a),
  listSalesRelations: () => Promise.resolve({ sales: [] }),
  listContacts: () => Promise.resolve({ contacts: [] }),
  listCustomers: () => Promise.resolve({ customers: [] }),
  customersErrorMessage: () => "Lỗi tải",
}));
vi.mock("../../api/users", () => ({ listAllUsers: () => Promise.resolve({ users: [] }) }));
vi.mock("../../auth/AuthContext", () => ({ useAuth: () => ({ user: { groups: ["ADMIN"] } }) }));

describe("CustomerEditPage — tải lỗi", () => {
  beforeEach(() => api.getCustomer.mockReset().mockRejectedValue(new Error("x")));
  afterEach(cleanup);

  it("không render form/nút Lưu, có Thử lại gọi lại API", async () => {
    render(
      <MemoryRouter initialEntries={["/customers/KH-1/edit"]}>
        <Routes>
          <Route path="/customers/:code/edit" element={<CustomerEditPage />} />
        </Routes>
      </MemoryRouter>,
    );
    const retry = await screen.findByRole("button", { name: "Thử lại" });
    expect(screen.queryByRole("button", { name: /Lưu/ })).toBeNull();
    expect(screen.queryByRole("textbox")).toBeNull();
    fireEvent.click(retry);
    await waitFor(() => expect(api.getCustomer).toHaveBeenCalledTimes(2));
  });
});
