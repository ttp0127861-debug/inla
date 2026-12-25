import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { QuoteInlineContactDrawer } from "./QuoteInlineContactDrawer";
import { QuoteInlineCustomerDrawer } from "./QuoteInlineCustomerDrawer";

const api = vi.hoisted(() => ({ createCustomer: vi.fn(), createContact: vi.fn() }));

vi.mock("../../api/customers", () => ({
  addSalesRelation: vi.fn(),
  createContact: (...a: unknown[]) => api.createContact(...a),
  createCustomer: (...a: unknown[]) => api.createCustomer(...a),
  listContacts: vi.fn(),
  listCustomers: () => Promise.resolve({ customers: [] }),
  customersErrorMessage: (e: unknown) => String(e),
  CustomersApiError: class CustomersApiError extends Error {},
}));
vi.mock("../../api/users", () => ({ listAllUsers: () => Promise.resolve({ users: [] }) }));
vi.mock("../../auth/AuthContext", () => ({
  useAuth: () => ({ user: { groups: ["SALES"], role: "SALES", username: "s" } }),
}));

const onClose = vi.fn();
const confirm = vi.fn();

const drawers = [
  {
    name: "khách hàng",
    field: "Nhập tên khách hàng",
    renderDrawer: () =>
      render(<QuoteInlineCustomerDrawer open formKey={1} onClose={onClose} onCreated={() => {}} />),
  },
  {
    name: "liên hệ",
    field: null,
    renderDrawer: () =>
      render(
        <QuoteInlineContactDrawer
          open
          formKey={1}
          customerCode="KH-000001"
          existingContacts={[]}
          existingContactCount={0}
          onClose={onClose}
          onCreated={() => {}}
        />,
      ),
  },
];

const closers = {
  nền: () => fireEvent.click(screen.getByRole("presentation")),
  "×": () => fireEvent.click(screen.getByRole("button", { name: "Đóng" })),
  Hủy: () => fireEvent.click(screen.getByRole("button", { name: "Hủy" })),
};

describe.each(drawers)("Drawer tạo $name — đóng", ({ field, renderDrawer }) => {
  beforeEach(() => {
    onClose.mockReset();
    confirm.mockReset().mockReturnValue(false);
    vi.stubGlobal("confirm", confirm);
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  const type = () => {
    const input =
      typeof field === "string" ? screen.getByPlaceholderText(field) : screen.getAllByLabelText(/Họ và tên/)[0]!;
    fireEvent.change(input, { target: { value: "Nguyễn Văn A" } });
  };

  it.each(Object.entries(closers))("form trống: %s đóng ngay", (_, close) => {
    renderDrawer();
    close();
    expect(confirm).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it.each(Object.entries(closers))("đã nhập: %s hỏi trước khi đóng", (_, close) => {
    renderDrawer();
    type();
    close();
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();

    confirm.mockReturnValue(true);
    close();
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe("Drawer tạo liên hệ — đang lưu", () => {
  afterEach(cleanup);

  it("không đóng bằng nền hay ×", () => {
    onClose.mockReset();
    api.createContact.mockReturnValue(new Promise(() => {}));
    drawers[1]!.renderDrawer();
    const fill = (label: RegExp, value: string) =>
      fireEvent.change(screen.getByLabelText(label), { target: { value } });
    fill(/Họ và tên/, "Nguyễn Văn A");
    fill(/Chức vụ/, "Trưởng phòng");
    fill(/Phòng ban/, "Mua hàng");
    fill(/Số điện thoại/, "0901234567");
    fill(/Email/, "a@example.com");
    fireEvent.click(screen.getByRole("button", { name: /^Lưu/ }));
    expect(api.createContact).toHaveBeenCalled();

    closers.nền();
    closers["×"]();
    expect(onClose).not.toHaveBeenCalled();
  });
});
