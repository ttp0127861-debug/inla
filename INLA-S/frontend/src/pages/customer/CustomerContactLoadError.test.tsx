import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CustomerContactsPage } from "./CustomerPages";

const api = vi.hoisted(() => ({ getContact: vi.fn(), updateContact: vi.fn() }));
const contact = {
  id: "c1", fullName: "Nguyễn Văn A", jobTitle: "Trưởng phòng", department: "Mua hàng",
  email: "a@example.com", phone: "0901234567", notes: "Gọi buổi sáng", isPrimary: true, status: 1,
};

vi.mock("../../api/customers", async (orig) => ({
  ...(await orig<object>()),
  getContact: (...a: unknown[]) => api.getContact(...a),
  updateContact: (...a: unknown[]) => api.updateContact(...a),
  listContacts: () => Promise.resolve({ contacts: [] }),
  customersErrorMessage: () => "Lỗi tải",
}));
vi.mock("../../auth/AuthContext", () => ({ useAuth: () => ({ user: { groups: ["SALES"] } }) }));

describe("Sửa người liên hệ — tải lỗi", () => {
  afterEach(cleanup);

  it("không render form/nút Lưu; Thử lại thành công thì form đủ dữ liệu", async () => {
    api.getContact.mockRejectedValueOnce(new Error("x")).mockResolvedValue({ contact });
    render(
      <MemoryRouter initialEntries={["/customers/KH-1/contacts/c1/edit"]}>
        <Routes>
          <Route path="/customers/:code/contacts/:contactId/edit" element={<CustomerContactsPage modal />} />
        </Routes>
      </MemoryRouter>,
    );
    const retry = await screen.findByRole("button", { name: "Thử lại" });
    expect(screen.getByText("Lỗi tải")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Lưu/ })).toBeNull();
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(api.updateContact).not.toHaveBeenCalled();

    fireEvent.click(retry);
    for (const value of [
      contact.fullName, contact.jobTitle, contact.department, contact.email,
      contact.phone, contact.notes, "Liên hệ chính",
    ]) {
      expect(await screen.findByDisplayValue(value)).toBeTruthy();
    }
    expect(screen.getByRole("button", { name: /Lưu/ })).toBeTruthy();
    expect(api.getContact).toHaveBeenCalledTimes(2);
  });
});
