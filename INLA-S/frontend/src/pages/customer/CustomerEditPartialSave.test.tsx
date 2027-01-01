import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CustomerEditPage } from "./CustomerPages";

const api = vi.hoisted(() => ({
  addSalesRelation: vi.fn(),
  createContact: vi.fn(),
  updateContact: vi.fn(),
  updateCustomer: vi.fn(),
}));

const customer = {
  code: "KH-1", name: "Cty A", customerType: "business", status: 1, taxId: "0101234567",
  phone: "0900000009", email: "a@x.vn", addressLine: "1 Đường A", province: "Hà Nội", website: "", notes: "",
};
const contact = {
  id: "c0", fullName: "Người Cũ", jobTitle: "", department: "", phone: "0900000001",
  email: "", notes: "", isPrimary: true, status: 1,
};

vi.mock("../../api/customers", async (orig) => ({
  ...(await orig<object>()),
  getCustomer: () => Promise.resolve({ customer }),
  listSalesRelations: () => Promise.resolve({ sales: [] }),
  listContacts: () => Promise.resolve({ contacts: [contact] }),
  listCustomers: () => Promise.resolve({ customers: [] }),
  updateCustomer: (...a: unknown[]) => api.updateCustomer(...a),
  addSalesRelation: (...a: unknown[]) => api.addSalesRelation(...a),
  createContact: (...a: unknown[]) => api.createContact(...a),
  updateContact: (...a: unknown[]) => api.updateContact(...a),
  customersErrorMessage: (e: unknown) => String(e),
}));
vi.mock("../../api/users", () => ({
  listAllUsers: () =>
    Promise.resolve({
      users: [{ username: "sb", email: "sb@x.vn", name: "Sales B", role: "SALES", enabled: true }],
    }),
}));
vi.mock("../../auth/AuthContext", () => ({ useAuth: () => ({ user: { groups: ["ADMIN"] } }) }));

describe("Sửa khách hàng — lưu lỗi giữa chừng rồi lưu lại", () => {
  beforeEach(() => {
    api.addSalesRelation.mockReset().mockResolvedValue(undefined);
    api.updateCustomer.mockReset().mockResolvedValue({ customer });
    api.updateContact.mockReset().mockResolvedValue({ contact });
    api.createContact
      .mockReset()
      .mockResolvedValueOnce({ contact: { ...contact, id: "c1" } })
      .mockRejectedValueOnce(new Error("trùng sđt"))
      .mockResolvedValue({ contact: { ...contact, id: "c2" } });
  });
  afterEach(cleanup);

  it("không gọi lại addSalesRelation / createContact đã thành công", async () => {
    render(
      <MemoryRouter initialEntries={["/customers/KH-1/edit"]}>
        <Routes>
          <Route path="/customers/:code/edit" element={<CustomerEditPage />} />
          <Route path="*" element={<p>done</p>} />
        </Routes>
      </MemoryRouter>,
    );
    await screen.findByText(/Cập nhật khách hàng/);
    fireEvent.click(await screen.findByText("Sales B"));
    fireEvent.click(screen.getByRole("button", { name: /Thêm người liên hệ/ }));
    fireEvent.click(screen.getByRole("button", { name: /Thêm người liên hệ/ }));
    const names = screen.getAllByPlaceholderText("Nhập họ và tên");
    const phones = screen.getAllByPlaceholderText("Nhập số điện thoại");
    [1, 2].forEach((i) => {
      fireEvent.change(names[i]!, { target: { value: `Mới ${i}` } });
      fireEvent.change(phones[i + 1]!, { target: { value: `090000000${i + 1}` } });
    });
    const save = () => fireEvent.click(screen.getByRole("button", { name: /Lưu thay đổi/ }));
    save();
    await waitFor(() => expect(api.createContact).toHaveBeenCalledTimes(2));
    await waitFor(() => expect((screen.getByRole("button", { name: /Lưu thay đổi/ }) as HTMLButtonElement).disabled).toBe(false));
    save();
    await waitFor(() => expect(api.createContact).toHaveBeenCalledTimes(3));
    expect(api.addSalesRelation).toHaveBeenCalledTimes(1);
    expect(api.updateContact.mock.calls.some((c) => c[1] === "c1")).toBe(true);
  });

  it("email liên hệ sai định dạng: đánh đỏ ô email, không gửi request nào", async () => {
    render(
      <MemoryRouter initialEntries={["/customers/KH-1/edit"]}>
        <Routes>
          <Route path="/customers/:code/edit" element={<CustomerEditPage />} />
        </Routes>
      </MemoryRouter>,
    );
    fireEvent.click(await screen.findByText("Sales B"));
    // Ô [0] là email khách hàng, ô [1] là email người liên hệ.
    fireEvent.change(screen.getAllByPlaceholderText("Nhập địa chỉ email")[1]!, { target: { value: "an@congty" } });
    fireEvent.click(screen.getByRole("button", { name: /Lưu thay đổi/ }));
    expect(await screen.findByText("Email không hợp lệ.")).toBeTruthy();
    expect(api.updateCustomer).not.toHaveBeenCalled();
    expect(api.addSalesRelation).not.toHaveBeenCalled();
    expect(api.updateContact).not.toHaveBeenCalled();
    expect(api.createContact).not.toHaveBeenCalled();
  });

  it("Tỉnh/Thành ngoài danh mục: báo lỗi tại ô, không gọi API", async () => {
    render(
      <MemoryRouter initialEntries={["/customers/KH-1/edit"]}>
        <Routes>
          <Route path="/customers/:code/edit" element={<CustomerEditPage />} />
        </Routes>
      </MemoryRouter>,
    );
    fireEvent.click(await screen.findByText("Sales B"));
    fireEvent.change(screen.getByPlaceholderText("Nhập Tỉnh/Thành phố"), { target: { value: "TP HCM" } });
    fireEvent.click(screen.getByRole("button", { name: /Lưu thay đổi/ }));
    expect(await screen.findByText("Chọn Tỉnh/Thành phố trong danh sách.")).toBeTruthy();
    expect(api.updateCustomer).not.toHaveBeenCalled();
    expect(api.addSalesRelation).not.toHaveBeenCalled();
  });
});
