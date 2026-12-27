import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CustomerFormBody } from "./CustomerPages";

const api = vi.hoisted(() => ({
  customerType: "business",
  deactivateContact: vi.fn(),
  updateCustomer: vi.fn(),
  updateContact: vi.fn(),
}));

const contact = (id: string, fullName: string, isPrimary: boolean) => ({
  id, fullName, jobTitle: null, department: null, phone: "0900000000", email: null, notes: null, isPrimary, status: 1,
});

vi.mock("../../api/customers", async (orig) => ({
  ...(await orig<object>()),
  getCustomer: () =>
    Promise.resolve({
      customer: {
        code: "KH-1", customerType: api.customerType, name: "Công ty A", taxId: "0123456789", phone: "", email: "",
        address: "", province: "Hà Nội", status: 1,
      },
    }),
  listSalesRelations: () => Promise.resolve({ sales: [] }),
  listContacts: () => Promise.resolve({ contacts: [contact("c1", "Người Một", true), contact("c2", "Người Hai", false)] }),
  listCustomers: () => Promise.resolve({ customers: [] }),
  deactivateContact: (...a: unknown[]) => api.deactivateContact(...a),
  updateCustomer: (...a: unknown[]) => api.updateCustomer(...a),
  updateContact: (...a: unknown[]) => api.updateContact(...a),
  customersErrorMessage: (e: unknown) => String(e),
}));
vi.mock("../../api/users", () => ({ listAllUsers: () => Promise.resolve({ users: [] }) }));
vi.mock("../../auth/AuthContext", () => ({ useAuth: () => ({ user: { groups: ["ADMIN"] } }) }));

describe("Sửa khách hàng — đổi loại rồi quay lại", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    api.customerType = "business";
  });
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

  it("khách Cá nhân chuyển sang Doanh nghiệp giữ liên hệ cũ và lưu không ngưng liên hệ nào", async () => {
    api.customerType = "individual";
    api.updateCustomer.mockResolvedValue({ customer: { code: "KH-1" } });
    api.updateContact.mockResolvedValue({});
    render(
      <MemoryRouter>
        <CustomerFormBody code="KH-1" />
      </MemoryRouter>,
    );
    fireEvent.click(await screen.findByLabelText(/Doanh nghiệp/));
    expect(screen.getByDisplayValue("Người Một")).toBeTruthy();
    expect(screen.getByDisplayValue("Người Hai")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Lưu thay đổi" }));
    fireEvent.click(screen.getByRole("button", { name: "Tiếp tục lưu" }));
    await waitFor(() => expect(api.updateContact).toHaveBeenCalledTimes(2));
    expect(api.deactivateContact).not.toHaveBeenCalled();
  });
});
