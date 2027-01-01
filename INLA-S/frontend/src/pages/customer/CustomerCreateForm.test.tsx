import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CustomerCreateForm } from "./CustomerCreateForm";

const api = vi.hoisted(() => ({
  createCustomer: vi.fn(),
  listContacts: vi.fn(),
}));
const customer = { id: "c1", code: "KH-000001", name: "Công ty A", status: 1 };

vi.mock("../../api/customers", () => ({
  addSalesRelation: vi.fn(),
  createCustomer: (...a: unknown[]) => api.createCustomer(...a),
  listContacts: (...a: unknown[]) => api.listContacts(...a),
  listCustomers: () => Promise.resolve({ customers: [] }),
  customersErrorMessage: (e: unknown) => String(e),
  CustomersApiError: class CustomersApiError extends Error {},
}));
vi.mock("../../api/users", () => ({ listAllUsers: () => Promise.resolve({ users: [] }) }));
vi.mock("../../auth/AuthContext", () => ({
  useAuth: () => ({ user: { groups: ["SALES"], role: "SALES", username: "s" } }),
}));

function fillAndSave(withContact: boolean) {
  fireEvent.change(screen.getByPlaceholderText("Nhập tên khách hàng"), { target: { value: "Công ty A" } });
  fireEvent.change(screen.getByPlaceholderText("Nhập mã số thuế"), { target: { value: "0123456789" } });
  for (const input of screen.getAllByPlaceholderText("Nhập số điện thoại")) {
    fireEvent.change(input, { target: { value: "0901234567" } });
  }
  fireEvent.change(screen.getByPlaceholderText("Nhập Tỉnh/Thành phố"), { target: { value: "Hà Nội" } });
  if (withContact) {
    fireEvent.change(screen.getAllByLabelText(/Họ và tên/)[0]!, { target: { value: "Nguyễn Văn A" } });
  }
  fireEvent.click(screen.getByRole("button", { name: /^Lưu/ }));
}

describe("CustomerCreateForm — contact primary sau khi tạo", () => {
  beforeEach(() => {
    api.createCustomer.mockReset().mockResolvedValue({ customer });
    api.listContacts.mockReset();
  });
  afterEach(cleanup);

  it("embedded có contact: onSuccess nhận id contact primary", async () => {
    api.listContacts.mockResolvedValue({
      contacts: [
        { id: "ct-2", status: 1, isPrimary: false },
        { id: "ct-1", status: 1, isPrimary: true },
      ],
    });
    const onSuccess = vi.fn();
    render(<CustomerCreateForm embedded onSuccess={onSuccess} onCancel={() => {}} />);
    fillAndSave(true);
    await waitFor(() => expect(onSuccess).toHaveBeenCalledWith(customer, "ct-1"));
    expect(api.listContacts).toHaveBeenCalledWith("KH-000001");
  });

  it("không có primary thì lấy contact active đầu tiên", async () => {
    api.listContacts.mockResolvedValue({
      contacts: [
        { id: "ct-0", status: 0, isPrimary: false },
        { id: "ct-3", status: 1, isPrimary: false },
      ],
    });
    const onSuccess = vi.fn();
    render(<CustomerCreateForm embedded onSuccess={onSuccess} onCancel={() => {}} />);
    fillAndSave(true);
    await waitFor(() => expect(onSuccess).toHaveBeenCalledWith(customer, "ct-3"));
  });

  it("listContacts lỗi: vẫn onSuccess(customer, undefined)", async () => {
    api.listContacts.mockRejectedValue(new Error("boom"));
    const onSuccess = vi.fn();
    render(<CustomerCreateForm embedded onSuccess={onSuccess} onCancel={() => {}} />);
    fillAndSave(true);
    await waitFor(() => expect(onSuccess).toHaveBeenCalledWith(customer, undefined));
  });

  it("không embedded: không gọi listContacts", async () => {
    const onSuccess = vi.fn();
    render(<CustomerCreateForm onSuccess={onSuccess} onCancel={() => {}} />);
    fillAndSave(true);
    await waitFor(() => expect(onSuccess).toHaveBeenCalledWith(customer, undefined));
    expect(api.listContacts).not.toHaveBeenCalled();
  });
});

describe("CustomerCreateForm — Tỉnh/Thành ngoài danh mục", () => {
  beforeEach(() => {
    api.createCustomer.mockReset();
  });
  afterEach(cleanup);

  it("báo lỗi tại ô, không gọi API", () => {
    render(<CustomerCreateForm onSuccess={() => {}} onCancel={() => {}} />);
    fireEvent.change(screen.getByPlaceholderText("Nhập Tỉnh/Thành phố"), { target: { value: "TP HCM" } });
    fireEvent.click(screen.getByRole("button", { name: /^Lưu/ }));
    expect(screen.getByText("Chọn Tỉnh/Thành phố trong danh sách.")).toBeTruthy();
    expect(api.createCustomer).not.toHaveBeenCalled();
  });
});

describe("CustomerCreateForm — khách Cá nhân", () => {
  beforeEach(() => {
    api.createCustomer.mockReset().mockResolvedValue({ customer });
    api.listContacts.mockReset().mockResolvedValue({ contacts: [{ id: "ct-1", status: 1, isPrimary: true }] });
  });
  afterEach(cleanup);

  it("nhập được liên hệ chính và gửi kèm khi tạo", async () => {
    const onSuccess = vi.fn();
    render(<CustomerCreateForm embedded onSuccess={onSuccess} onCancel={() => {}} />);
    fireEvent.click(screen.getByLabelText(/Cá nhân/));
    fillAndSave(true);
    await waitFor(() => expect(onSuccess).toHaveBeenCalledWith(customer, "ct-1"));
    expect(api.createCustomer.mock.calls[0]![0].contacts).toEqual([
      expect.objectContaining({ fullName: "Nguyễn Văn A", phone: "0901234567", isPrimary: true }),
    ]);
  });

  it("vẫn lưu được khi không nhập liên hệ", async () => {
    const onSuccess = vi.fn();
    render(<CustomerCreateForm onSuccess={onSuccess} onCancel={() => {}} />);
    fireEvent.click(screen.getByLabelText(/Cá nhân/));
    fireEvent.change(screen.getByPlaceholderText("Nhập tên khách hàng"), { target: { value: "Anh A" } });
    fireEvent.change(screen.getByPlaceholderText("Nhập mã số thuế"), { target: { value: "0123456789" } });
    fireEvent.change(screen.getByPlaceholderText("Nhập Tỉnh/Thành phố"), { target: { value: "Hà Nội" } });
    fireEvent.click(screen.getByRole("button", { name: /^Lưu/ }));
    await waitFor(() => expect(onSuccess).toHaveBeenCalled());
    expect(api.createCustomer.mock.calls[0]![0].contacts).toEqual([]);
  });
});
