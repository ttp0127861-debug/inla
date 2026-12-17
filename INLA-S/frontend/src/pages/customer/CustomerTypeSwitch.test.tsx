import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CustomerFormBody } from "./CustomerPages";

const api = vi.hoisted(() => ({ deactivateContact: vi.fn() }));

const contact = (id: string, fullName: string, isPrimary: boolean) => ({
  id, fullName, jobTitle: null, department: null, phone: "0900000000", email: null, notes: null, isPrimary, status: 1,
});

vi.mock("../../api/customers", async (orig) => ({
  ...(await orig<object>()),
  getCustomer: () =>
    Promise.resolve({
      customer: {
        code: "KH-1", customerType: "business", name: "Công ty A", taxId: "0123456789", phone: "", email: "",
        address: "", province: "", status: 1,
      },
    }),
  listSalesRelations: () => Promise.resolve({ sales: [] }),
  listContacts: () => Promise.resolve({ contacts: [contact("c1", "Người Một", true), contact("c2", "Người Hai", false)] }),
  listCustomers: () => Promise.resolve({ customers: [] }),
  deactivateContact: (...a: unknown[]) => api.deactivateContact(...a),
  customersErrorMessage: (e: unknown) => String(e),
}));
vi.mock("../../api/users", () => ({ listAllUsers: () => Promise.resolve({ users: [] }) }));
vi.mock("../../auth/AuthContext", () => ({ useAuth: () => ({ user: { groups: ["ADMIN"] } }) }));

describe("Sửa khách hàng — đổi loại rồi quay lại", () => {
  afterEach(cleanup);

  it("Cá nhân → Doanh nghiệp khôi phục các liên hệ đã tải", async () => {
    render(
      <MemoryRouter>
        <CustomerFormBody code="KH-1" />
      </MemoryRouter>,
    );
    expect(await screen.findByDisplayValue("Người Một")).toBeTruthy();
    fireEvent.click(screen.getByLabelText(/Cá nhân/));
    expect(screen.queryByDisplayValue("Người Một")).toBeNull();
    fireEvent.click(screen.getByLabelText(/Doanh nghiệp/));
    expect(screen.getByDisplayValue("Người Một")).toBeTruthy();
    expect(screen.getByDisplayValue("Người Hai")).toBeTruthy();
    expect(api.deactivateContact).not.toHaveBeenCalled();
  });
});
