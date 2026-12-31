import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CustomerContactsPage, CustomerDetailPage, CustomerShellRoute } from "./CustomerPages";

const api = vi.hoisted(() => ({ listContacts: vi.fn() }));
const customer = {
  code: "KH-1", name: "Anh A", customerType: "individual", status: 1, taxId: "0101234567",
  phone: null, email: null, addressLine: null, province: "Hà Nội",
};

vi.mock("../../api/customers", async (orig) => ({
  ...(await orig<object>()),
  getCustomer: () => Promise.resolve({ customer }),
  listContacts: (...a: unknown[]) => api.listContacts(...a),
}));
vi.mock("../../auth/AuthContext", () => ({ useAuth: () => ({ user: { groups: ["SALES"] } }) }));

function renderDetail() {
  render(
    <MemoryRouter initialEntries={["/customers/KH-1"]}>
      <Routes>
        <Route path="/customers/:code" element={<CustomerShellRoute />}>
          <Route index element={<CustomerDetailPage />} />
          <Route path="contacts/new" element={<CustomerContactsPage modal />} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );
}

describe("Khách Cá nhân — thiếu người liên hệ chính", () => {
  afterEach(cleanup);

  it("báo thiếu và nút thêm mở form với «Liên hệ chính» chọn sẵn", async () => {
    api.listContacts.mockResolvedValue({ contacts: [] });
    renderDetail();
    fireEvent.click(await screen.findByRole("button", { name: "Thêm người liên hệ chính" }));
    expect(await screen.findByDisplayValue("Liên hệ chính")).toBeTruthy();
  });

  it("đã có liên hệ chính thì không báo", async () => {
    api.listContacts.mockReset().mockResolvedValue({ contacts: [{ id: "c1", isPrimary: true, status: 1 }] });
    renderDetail();
    await waitFor(() => expect(api.listContacts).toHaveBeenCalled());
    expect(screen.queryByRole("button", { name: "Thêm người liên hệ chính" })).toBeNull();
  });
});
