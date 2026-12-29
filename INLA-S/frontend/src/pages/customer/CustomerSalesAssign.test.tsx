import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CustomerCreateForm } from "./CustomerCreateForm";
import { CustomerContext, CustomerEditPage, CustomerSalesPage, type CustomerCtx } from "./CustomerPages";

const api = vi.hoisted(() => ({ addSalesRelation: vi.fn(), createCustomer: vi.fn() }));

const customer = {
  code: "KH-1", name: "Cty A", customerType: "individual", status: 1, taxId: "0101234567",
  phone: "0900000009", email: "a@x.vn", addressLine: "1 Đường A", province: "Hà Nội", website: "", notes: "",
};

vi.mock("../../api/customers", async (orig) => ({
  ...(await orig<object>()),
  getCustomer: () => Promise.resolve({ customer }),
  createCustomer: (...a: unknown[]) => api.createCustomer(...a),
  updateCustomer: () => Promise.resolve({ customer }),
  listSalesRelations: () => Promise.resolve({ sales: [] }),
  listContacts: () => Promise.resolve({ contacts: [] }),
  listCustomers: () => Promise.resolve({ customers: [] }),
  addSalesRelation: (...a: unknown[]) => api.addSalesRelation(...a),
}));
vi.mock("../../api/users", () => ({
  listAllUsers: () =>
    Promise.resolve({
      users: [
        {
          username: "3f2b8c1e-9a4d-4e6f-8b2a-1c5d7e9f0a3b",
          email: "Sales.B@x.vn",
          name: "Sales B",
          role: "SALES",
          enabled: true,
        },
        {
          username: "lead",
          email: "lead@x.vn",
          name: "Trưởng nhóm",
          role: "DIRECTOR",
          roles: ["DIRECTOR", "SALES"],
          enabled: true,
        },
      ],
    }),
}));
vi.mock("../../auth/AuthContext", () => ({ useAuth: () => ({ user: { groups: ["ADMIN"] } }) }));

async function expectAssignedByEmail() {
  await waitFor(() => expect(api.addSalesRelation).toHaveBeenCalledWith("KH-1", "sales.b@x.vn"));
  expect(api.addSalesRelation).toHaveBeenCalledTimes(1);
}

async function fillCreateFormAndSave() {
  fireEvent.change(screen.getByPlaceholderText("Nhập tên khách hàng"), { target: { value: "Cty A" } });
  fireEvent.change(screen.getByPlaceholderText("Nhập mã số thuế"), { target: { value: "0101234567" } });
  for (const input of screen.getAllByPlaceholderText("Nhập số điện thoại")) {
    fireEvent.change(input, { target: { value: "0901234567" } });
  }
  fireEvent.change(screen.getByPlaceholderText("Nhập Tỉnh/Thành phố"), { target: { value: "Hà Nội" } });
  fireEvent.change(screen.getAllByLabelText(/Họ và tên/)[0]!, { target: { value: "Nguyễn Văn A" } });
  const checkbox = (await screen.findByRole("checkbox", { name: "Sales B" })) as HTMLInputElement;
  fireEvent.click(checkbox);
  expect(checkbox.checked).toBe(true);
  fireEvent.click(screen.getByRole("button", { name: /^Lưu/ }));
}

describe("Gán Sales gửi email, không gửi username (UUID)", () => {
  beforeEach(() => {
    api.addSalesRelation.mockReset().mockResolvedValue(undefined);
    api.createCustomer.mockReset().mockResolvedValue({ customer });
  });
  afterEach(cleanup);

  it("liệt kê tài khoản có SALES không đứng đầu ở cả ba màn", async () => {
    const ctx = { customer: {}, reload: vi.fn(), isAdmin: true } as unknown as CustomerCtx;
    render(<CustomerCreateForm onSuccess={() => {}} onCancel={() => {}} />);
    expect(await screen.findByRole("checkbox", { name: "Trưởng nhóm" })).toBeTruthy();
    cleanup();
    render(
      <MemoryRouter initialEntries={["/customers/KH-1/edit"]}>
        <Routes>
          <Route path="/customers/:code/edit" element={<CustomerEditPage />} />
        </Routes>
      </MemoryRouter>,
    );
    expect(await screen.findByRole("checkbox", { name: "Trưởng nhóm" })).toBeTruthy();
    cleanup();
    render(
      <MemoryRouter initialEntries={["/customers/KH-1/sales"]}>
        <CustomerContext.Provider value={ctx}>
          <Routes>
            <Route path="/customers/:code/sales" element={<CustomerSalesPage />} />
          </Routes>
        </CustomerContext.Provider>
      </MemoryRouter>,
    );
    expect(await screen.findByRole("option", { name: "Trưởng nhóm" })).toBeTruthy();
  });

  it("form tạo khách", async () => {
    render(<CustomerCreateForm onSuccess={() => {}} onCancel={() => {}} />);
    await fillCreateFormAndSave();
    await expectAssignedByEmail();
  });

  it("form tạo khách: gán lỗi vẫn onSuccess một lần kèm notice, không tạo lại", async () => {
    api.addSalesRelation.mockRejectedValue(new Error("boom"));
    const onSuccess = vi.fn();
    render(<CustomerCreateForm onSuccess={onSuccess} onCancel={() => {}} />);
    await fillCreateFormAndSave();
    await waitFor(() => expect(onSuccess).toHaveBeenCalled());
    expect(onSuccess).toHaveBeenCalledTimes(1);
    expect(onSuccess).toHaveBeenCalledWith(customer, undefined, {
      notice: expect.stringContaining("chưa gán được Sales: Sales B."),
    });
    expect(api.createCustomer).toHaveBeenCalledTimes(1);
  });

  it("form sửa khách", async () => {
    render(
      <MemoryRouter initialEntries={["/customers/KH-1/edit"]}>
        <Routes>
          <Route path="/customers/:code/edit" element={<CustomerEditPage />} />
          <Route path="*" element={<p>done</p>} />
        </Routes>
      </MemoryRouter>,
    );
    const checkbox = (await screen.findByRole("checkbox", { name: "Sales B" })) as HTMLInputElement;
    fireEvent.click(checkbox);
    expect(checkbox.checked).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: /Lưu thay đổi/ }));
    await expectAssignedByEmail();
  });

  it("tab Sales", async () => {
    const ctx = { customer: {}, reload: vi.fn(), isAdmin: true } as unknown as CustomerCtx;
    render(
      <MemoryRouter initialEntries={["/customers/KH-1/sales"]}>
        <CustomerContext.Provider value={ctx}>
          <Routes>
            <Route path="/customers/:code/sales" element={<CustomerSalesPage />} />
          </Routes>
        </CustomerContext.Provider>
      </MemoryRouter>,
    );
    const option = (await screen.findByRole("option", { name: "Sales B" })) as HTMLOptionElement;
    fireEvent.change(screen.getByRole("combobox"), { target: { value: option.value } });
    fireEvent.click(screen.getByRole("button", { name: /Thêm Sales liên quan/ }));
    await expectAssignedByEmail();
  });
});
