import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SaleQuoteForm } from "./SaleQuoteForm";

const mockNavigate = vi.fn();
const getQuotation = vi.fn();
const listCustomers = vi.fn();
const pendingDraftSaveFor = vi.hoisted(() => vi.fn());

vi.mock("../../../lib/draftSaveQueue", () => ({
  pendingDraftSaveFor: (code: string) => pendingDraftSaveFor(code),
}));

vi.mock("react-router-dom", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react-router-dom")>();
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

vi.mock("../../../auth/AuthContext", () => ({
  useAuth: () => ({
    user: { groups: ["SALES"], username: "sales.user", userId: "uid-1" },
  }),
}));

vi.mock("../../../api/customers", () => ({
  listCustomers: (...args: unknown[]) => listCustomers(...args),
  listContacts: vi.fn().mockResolvedValue({ contacts: [] }),
  getCustomer: vi.fn(),
  customersErrorMessage: (e: unknown) => String(e),
}));

vi.mock("../../../api/quotations", () => ({
  createQuotation: vi.fn(),
  getQuotation: (...args: unknown[]) => getQuotation(...args),
  submitQuotation: vi.fn(),
  updateQuotationDraft: vi.fn(),
  quotationsErrorMessage: (e: unknown) => String(e),
  QuotationsApiError: class QuotationsApiError extends Error {},
}));

vi.mock("../quotationListUi", () => ({
  useQuotationApiNavigation: () => () => false,
}));

vi.mock("../Bm02LineItemsEditor", () => ({
  Bm02LineItemsSkeleton: () => <div>Skeleton</div>,
}));

vi.mock("../LineItemsEditor", () => ({
  LineItemsEditor: () => <div data-testid="line-items-editor" />,
}));

describe("SaleQuoteForm", () => {
  beforeEach(() => {
    mockNavigate.mockReset();
    getQuotation.mockReset();
    pendingDraftSaveFor.mockReset();
    pendingDraftSaveFor.mockReturnValue(null);
    listCustomers.mockResolvedValue({ customers: [] });
  });

  afterEach(() => {
    cleanup();
  });

  it("create mode shows page title Tạo báo giá mới", () => {
    render(
      <MemoryRouter>
        <SaleQuoteForm mode="create" />
      </MemoryRouter>,
    );
    expect(screen.getByRole("heading", { name: "Tạo báo giá mới" })).toBeInTheDocument();
  });

  it("hides sales submit actions until customer is chosen", () => {
    render(
      <MemoryRouter>
        <SaleQuoteForm mode="create" />
      </MemoryRouter>,
    );
    expect(screen.queryByRole("button", { name: "Lưu & xử lý" })).not.toBeInTheDocument();
    expect(screen.getByText("Chọn khách hàng để nhập yêu cầu báo giá.")).toBeInTheDocument();
  });

  it("does not show quotation code or customer request number fields", () => {
    render(
      <MemoryRouter>
        <SaleQuoteForm mode="create" />
      </MemoryRouter>,
    );
    expect(screen.queryByText("Mã báo giá")).not.toBeInTheDocument();
    expect(screen.queryByText("Mã số yêu cầu báo giá")).not.toBeInTheDocument();
  });

  it("edit hydrate does not show quotation code or customer request number fields", () => {
    getQuotation.mockReturnValue(new Promise(() => {}));
    render(
      <MemoryRouter initialEntries={["/quotations/QUO-261201-963-01/edit"]}>
        <Routes>
          <Route path="/quotations/:code/edit" element={<SaleQuoteForm mode="edit" />} />
        </Routes>
      </MemoryRouter>,
    );
    expect(screen.queryByText("Mã báo giá")).not.toBeInTheDocument();
    expect(screen.queryByText("Mã số yêu cầu báo giá")).not.toBeInTheDocument();
    expect(screen.getByText("QUO-261201-963-01 · Bản nháp")).toBeInTheDocument();
  });

  it("edit chờ job Lưu nháp của mã xong rồi mới nạp báo giá", async () => {
    let finish: () => void = () => {};
    pendingDraftSaveFor.mockReturnValue(new Promise<void>((resolve) => (finish = resolve)));
    getQuotation.mockReturnValue(new Promise(() => {}));
    render(
      <MemoryRouter initialEntries={["/quotations/QUO-261201-963-01/edit"]}>
        <Routes>
          <Route path="/quotations/:code/edit" element={<SaleQuoteForm mode="edit" />} />
        </Routes>
      </MemoryRouter>,
    );
    expect(await screen.findByText("Đang lưu bản nháp… Vui lòng chờ.")).toBeInTheDocument();
    expect(getQuotation).not.toHaveBeenCalled();
    await act(async () => finish());
    await waitFor(() => expect(getQuotation).toHaveBeenCalledTimes(1));
    expect(getQuotation).toHaveBeenCalledWith("QUO-261201-963-01");
    expect(screen.queryByText("Đang lưu bản nháp… Vui lòng chờ.")).not.toBeInTheDocument();
  });

  it("edit mode redirects to view when quotation is not draft", async () => {
    getQuotation.mockResolvedValue({
      quotation: {
        workflowStatus: "submitted",
        customerId: "c1",
        contactId: "p1",
        customerCode: "",
        clonedFromSnapshotId: null,
        currentCycleId: "cycle-1",
      },
      salesData: {},
      lineItems: [],
    });
    render(
      <MemoryRouter initialEntries={["/quotations/QUO-261201-963-01/edit"]}>
        <Routes>
          <Route path="/quotations/:code/edit" element={<SaleQuoteForm mode="edit" />} />
        </Routes>
      </MemoryRouter>,
    );
    await vi.waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith("/quotations/QUO-261201-963-01", { replace: true });
    });
  });
});