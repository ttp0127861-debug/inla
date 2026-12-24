import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SaleQuoteForm } from "./SaleQuoteForm";

const listContacts = vi.hoisted(() => vi.fn());
const createContact = vi.hoisted(() => vi.fn());
const enqueueDraftSave = vi.hoisted(() => vi.fn());
const newCustomer = {
  id: "c-new",
  code: "KH-000001",
  name: "Công ty Mới",
  taxId: "0123456789",
  phone: "",
  addressLine: "",
  status: 1,
};

vi.mock("../../../lib/draftSaveQueue", () => ({
  pendingDraftSaveFor: () => null,
  enqueueDraftSave,
}));
vi.mock("../../../auth/AuthContext", () => ({
  useAuth: () => ({ user: { groups: ["SALES"], username: "s", userId: "u", email: "s@x.vn" } }),
}));
vi.mock("../../../api/customers", () => ({
  listCustomers: () => Promise.resolve({ customers: [] }),
  listContacts: (...args: unknown[]) => listContacts(...args),
  getCustomer: vi.fn(),
  createContact: (...args: unknown[]) => createContact(...args),
  customersErrorMessage: (e: unknown) => String(e),
}));
vi.mock("../../../api/quotations", () => ({
  createQuotation: vi.fn(),
  getQuotation: vi.fn(),
  submitQuotation: vi.fn(),
  updateQuotationDraft: vi.fn(),
  quotationsErrorMessage: (e: unknown) => String(e),
  QuotationsApiError: class QuotationsApiError extends Error {},
}));
vi.mock("../quotationListUi", () => ({ useQuotationApiNavigation: () => () => false }));
vi.mock("../Bm02LineItemsEditor", () => ({ Bm02LineItemsSkeleton: () => <div>Skeleton</div> }));
vi.mock("../LineItemsEditor", () => ({ LineItemsEditor: () => <div /> }));
vi.mock("../QuoteInlineCustomerDrawer", () => ({
  QuoteInlineCustomerDrawer: (props: {
    open: boolean;
    onCreated: (c: typeof newCustomer, primaryContactId?: string) => void;
  }) =>
    props.open ? (
      <div>
        <button onClick={() => props.onCreated(newCustomer, "ct-1")}>created-with-contact</button>
        <button onClick={() => props.onCreated(newCustomer)}>created-no-contact</button>
      </div>
    ) : null,
}));

async function openDrawer() {
  render(
    <MemoryRouter>
      <SaleQuoteForm mode="create" />
    </MemoryRouter>,
  );
  fireEvent.click(await screen.findByRole("button", { name: /Tạo khách hàng mới/ }));
}

describe("SaleQuoteForm — tạo KH từ drawer", () => {
  beforeEach(() => {
    listContacts.mockReset();
    createContact.mockReset();
    enqueueDraftSave.mockReset();
  });
  afterEach(cleanup);

  it("chọn KH mới và gán contact primary", async () => {
    listContacts.mockResolvedValue({
      contacts: [
        { id: "ct-1", fullName: "Người Một", status: 1, isPrimary: true },
        { id: "ct-2", fullName: "Người Hai", status: 1, isPrimary: false },
      ],
    });
    await openDrawer();
    fireEvent.click(await screen.findByText("created-with-contact"));
    await waitFor(() => expect(listContacts).toHaveBeenCalledWith("KH-000001"));
    expect(screen.getByDisplayValue(/Công ty Mới/)).toBeInTheDocument();
    await waitFor(() =>
      expect((screen.getByRole("combobox", { name: /Người liên hệ/ }) as HTMLSelectElement).value).toBe("ct-1"),
    );
  });

  it("listContacts lỗi: báo lỗi + «Thử lại», không mở được drawer liên hệ cho đến khi tải được", async () => {
    listContacts.mockRejectedValueOnce(new Error("network")).mockResolvedValue({
      contacts: [{ id: "ct-1", fullName: "Người Một", status: 1, isPrimary: true }],
    });
    await openDrawer();
    fireEvent.click(await screen.findByText("created-no-contact"));
    expect(await screen.findByRole("alert")).toHaveTextContent("Không tải được danh sách người liên hệ.");
    expect(screen.queryByRole("button", { name: "Thêm người liên hệ" })).not.toBeInTheDocument();
    expect(screen.queryByText(/Chưa có người liên hệ/)).not.toBeInTheDocument();
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Thử lại" }));
    fireEvent.click(await screen.findByRole("button", { name: "Thêm người liên hệ" }));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.queryByText(/Chưa có người liên hệ/)).not.toBeInTheDocument();
    expect(screen.getByRole("checkbox")).not.toBeChecked();
  });

  it("đang tải liên hệ: chưa cho mở drawer liên hệ", async () => {
    listContacts.mockReturnValue(new Promise(() => {}));
    await openDrawer();
    fireEvent.click(await screen.findByText("created-no-contact"));
    expect(await screen.findByText("Đang tải người liên hệ…")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Thêm người liên hệ" })).not.toBeInTheDocument();
  });

  it("tạo liên hệ xong nhưng tải lại lỗi: ô hiện đúng người mới và lưu đúng contactId", async () => {
    const oldContact = { id: "ct-1", customerId: "c-new", fullName: "Người Một", status: 1, isPrimary: true };
    listContacts.mockResolvedValueOnce({ contacts: [oldContact] }).mockRejectedValue(new Error("network"));
    createContact.mockResolvedValue({
      contact: { ...oldContact, id: "ct-2", fullName: "Người Hai", isPrimary: false },
    });
    await openDrawer();
    fireEvent.click(await screen.findByText("created-no-contact"));
    fireEvent.click(await screen.findByRole("button", { name: "Thêm người liên hệ" }));
    fireEvent.change(screen.getByPlaceholderText("Nhập họ và tên"), { target: { value: "Người Hai" } });
    fireEvent.change(screen.getByPlaceholderText("Nhập số điện thoại"), { target: { value: "0900000000" } });
    fireEvent.click(screen.getByRole("button", { name: "Lưu" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Không tải được danh sách người liên hệ.");
    const select = screen.getByRole("combobox", { name: /Người liên hệ/ }) as HTMLSelectElement;
    expect(select.value).toBe("ct-2");
    expect(select.selectedOptions[0]).toHaveTextContent("Người Hai");
    expect(screen.queryByRole("button", { name: "Thêm người liên hệ" })).not.toBeInTheDocument();

    // «Thử lại» vẫn lỗi: không được làm mất người vừa tạo khỏi ô chọn.
    fireEvent.click(screen.getByRole("button", { name: "Thử lại" }));
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(listContacts).toHaveBeenCalledTimes(3);
    expect((screen.getByRole("combobox", { name: /Người liên hệ/ }) as HTMLSelectElement).value).toBe("ct-2");

    fireEvent.click(screen.getByRole("button", { name: "Lưu nháp" }));
    expect(enqueueDraftSave).toHaveBeenCalledWith(
      expect.objectContaining({ body: expect.objectContaining({ contactId: "ct-2" }) }),
    );
  });

  it("KH không có contact vẫn được chọn", async () => {
    listContacts.mockResolvedValue({ contacts: [] });
    await openDrawer();
    fireEvent.click(await screen.findByText("created-no-contact"));
    await waitFor(() => expect(screen.getByDisplayValue(/Công ty Mới/)).toBeInTheDocument());
    expect((screen.getByRole("combobox", { name: /Người liên hệ/ }) as HTMLSelectElement).value).toBe("");
  });
});
