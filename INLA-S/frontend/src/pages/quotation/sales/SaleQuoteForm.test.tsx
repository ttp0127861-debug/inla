import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SaleQuoteForm } from "./SaleQuoteForm";

const mockNavigate = vi.fn();
const getQuotation = vi.fn();
const listCustomers = vi.fn();
const pendingDraftSaveFor = vi.hoisted(() => vi.fn());
const enqueueDraftSave = vi.hoisted(() => vi.fn());
const createQuotation = vi.hoisted(() => vi.fn());
const submitQuotation = vi.hoisted(() => vi.fn());
const updateQuotationDraft = vi.hoisted(() => vi.fn());
const getCustomer = vi.hoisted(() => vi.fn());
const listContacts = vi.hoisted(() => vi.fn());
const getQuotationLineItemSales = vi.hoisted(() => vi.fn());
const showToast = vi.hoisted(() => vi.fn());

vi.mock("../../../components/ui/toast", () => ({
  showToast: (...args: unknown[]) => showToast(...args),
}));

vi.mock("../../../lib/draftSaveQueue", () => ({
  supersedeDraftSaves: vi.fn(),
  pendingDraftSaveFor: (code: string) => pendingDraftSaveFor(code),
  enqueueDraftSave: (job: unknown) => enqueueDraftSave(job),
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
    user: { groups: ["SALES"], username: "sales.user", userId: "uid-1", email: "sales.user@x.vn" },
  }),
}));

vi.mock("../../../api/customers", () => ({
  listCustomers: (...args: unknown[]) => listCustomers(...args),
  listContacts: (...args: unknown[]) => listContacts(...args),
  getCustomer: (...args: unknown[]) => getCustomer(...args),
  customersErrorMessage: (e: unknown) => String(e),
}));

vi.mock("../../../api/quotations", () => ({
  createQuotation: (...args: unknown[]) => createQuotation(...args),
  getQuotation: (...args: unknown[]) => getQuotation(...args),
  submitQuotation: (...args: unknown[]) => submitQuotation(...args),
  updateQuotationDraft: (...args: unknown[]) => updateQuotationDraft(...args),
  getQuotationLineItemSales: (...args: unknown[]) => getQuotationLineItemSales(...args),
  quotationsErrorMessage: (e: unknown) => String(e),
  isCustomerNotAssignedError: (e: unknown) => (e as { code?: string } | null)?.code === "CUSTOMER_NOT_ASSIGNED",
  customerNotAssignedToastMessage: (name: string) => `Khách hàng ${name} đã không gán cho bạn. Liên hệ admin để biết chi tiết.`,
  QuotationsApiError: class QuotationsApiError extends Error {
    status: number;
    constructor(status: number, message = "x") {
      super(message);
      this.status = status;
    }
  },
}));

vi.mock("../../../lib/lineItems", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../lib/lineItems")>()),
  validateLineItemDrafts: () => [],
}));

vi.mock("../quotationListUi", () => ({
  useQuotationApiNavigation: () => () => false,
}));

vi.mock("../Bm02LineItemsEditor", () => ({
  Bm02LineItemsSkeleton: () => <div>Skeleton</div>,
}));

vi.mock("../LineItemsEditor", () => ({
  LineItemsEditor: (props: {
    rows: { itemName: string; quantity: string }[];
    onChange: (rows: unknown[]) => void;
  }) => (
    <div data-testid="line-items-editor">
      <button onClick={() => props.onChange(props.rows.map((r) => ({ ...r, itemName: "" })).map((r) => ({ ...r, quantity: "5" })))}>
        set-qty-ok
      </button>
      <button
        onClick={() =>
          props.onChange(
            props.rows.map((r) => ({
              ...r,
              quantity: "0",
              itemName: "a".repeat(600),
              printColorCount: "8",
              salesDetailLoaded: true,
            })),
          )
        }
      >
        set-out-of-range
      </button>
      <button onClick={() => props.onChange([])}>remove-all-lines</button>
      <button
        onClick={() =>
          props.onChange(
            props.rows.map((r, i) =>
              i === 0
                ? {
                    ...r,
                    attachments: {
                      existing: [],
                      removedStorageKeys: [],
                      staged: [
                        {
                          key: "s1",
                          file: new File(["x"], "anh.png", { type: "image/png" }),
                          fileName: "anh.png",
                          mimeType: "image/png",
                          size: 1,
                          previewUrl: "",
                        },
                      ],
                    },
                  }
                : r,
            ),
          )
        }
      >
        stage-file
      </button>
    </div>
  ),
}));

describe("SaleQuoteForm", () => {
  beforeEach(() => {
    mockNavigate.mockReset();
    getQuotation.mockReset();
    pendingDraftSaveFor.mockReset();
    pendingDraftSaveFor.mockReturnValue(null);
    listCustomers.mockResolvedValue({ customers: [] });
    enqueueDraftSave.mockReset();
    createQuotation.mockReset();
    submitQuotation.mockReset();
    updateQuotationDraft.mockReset();
    getCustomer.mockReset();
    listContacts.mockReset();
    listContacts.mockResolvedValue({ contacts: [] });
    getQuotationLineItemSales.mockReset();
    showToast.mockReset();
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

  describe("nhãn «Sao chép từ» (CLN)", () => {
    const CLONED_FROM = "QUO-261201-963-001";
    const SNAPSHOT_UUID = "11111111-2222-3333-4444-555555555555";
    const renderEdit = (clonedFromCode: string | null) => {
      getQuotation.mockResolvedValue({
        quotation: {
          workflowStatus: "draft",
          customerId: "c1",
          contactId: "p1",
          customerCode: "",
          clonedFromSnapshotId: SNAPSHOT_UUID,
          clonedFromCode,
          currentCycleId: "cy",
          salesOwnerUsername: "sales.user@x.vn",
        },
        lineItems: [{ lineNumber: 1, itemName: "Thùng A", quantity: 1000, layerCount: 3, fluteType: "B" }],
      });
      render(
        <MemoryRouter initialEntries={["/quotations/QUO-261201-963-01/edit"]}>
          <Routes>
            <Route path="/quotations/:code/edit" element={<SaleQuoteForm mode="edit" />} />
          </Routes>
        </MemoryRouter>,
      );
    };

    it("bản nháp là bản sao: hiện nhãn «Sao chép từ» kèm mã báo giá nguồn, không hiện UUID", async () => {
      renderEdit(CLONED_FROM);
      await screen.findByTestId("line-items-editor");
      expect(await screen.findByText("Sao chép từ")).toBeInTheDocument();
      expect(screen.getByText(CLONED_FROM)).toBeInTheDocument();
      expect(screen.queryByText(SNAPSHOT_UUID)).not.toBeInTheDocument();
    });

    it("bản nháp thường (không có clonedFromCode): không hiện nhãn «Sao chép từ»", async () => {
      renderEdit(null);
      await screen.findByTestId("line-items-editor");
      expect(screen.queryByText("Sao chép từ")).not.toBeInTheDocument();
    });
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

  describe("tải nháp lỗi (chế độ sửa)", () => {
    const draft = {
      quotation: {
        code: "QUO-260101-001-001",
        workflowStatus: "draft",
        salesOwnerUsername: "sales.user@x.vn",
        customerId: "c1",
        customerCode: "KH001",
        contactId: "ct1",
        clonedFromCode: "QUO-251231-001-001",
      },
      lineItems: [{ lineNumber: 1, itemName: "Thùng A", quantity: 1000, layerCount: 3, fluteType: "B" }],
    };
    const customer = { id: "c1", code: "KH001", name: "Công ty A", status: 1 };

    function renderEdit() {
      listContacts.mockResolvedValue({ contacts: [{ id: "ct1", fullName: "Liên hệ A", status: 1 }] });
      render(
        <MemoryRouter initialEntries={["/quotations/QUO-260101-001-001/edit"]}>
          <Routes>
            <Route path="/quotations/:code/edit" element={<SaleQuoteForm mode="edit" />} />
          </Routes>
        </MemoryRouter>,
      );
    }

    it("không render form và nút gửi; «Thử lại» nạp đúng nháp", async () => {
      getQuotation.mockRejectedValueOnce(Object.assign(new Error("500"), { status: 500 })).mockResolvedValue(draft);
      getCustomer.mockResolvedValue({ customer });
      renderEdit();

      const retry = await screen.findByTestId("quote-load-retry");
      expect(screen.getByTestId("quote-error")).toBeTruthy();
      expect(screen.queryByTestId("quote-submit")).toBeNull();
      expect(screen.queryByTestId("quote-save-draft")).toBeNull();
      expect(screen.queryByTestId("quote-customer")).toBeNull();

      fireEvent.click(retry);

      expect(await screen.findByText("QUO-251231-001-001")).toBeTruthy();
      expect(await screen.findByText("Liên hệ A")).toBeTruthy();
      expect(screen.getByTestId("quote-submit")).toBeTruthy();
      expect(screen.queryByTestId("quote-load-retry")).toBeNull();
      expect(screen.queryByTestId("quote-error")).toBeNull();
      expect(updateQuotationDraft).not.toHaveBeenCalled();
    });

    it("chỉ getCustomer lỗi: «Tải lại khách hàng» nạp lại, giữ liên hệ của nháp", async () => {
      getQuotation.mockResolvedValue(draft);
      getCustomer.mockRejectedValueOnce(new Error("500")).mockResolvedValue({ customer });
      renderEdit();

      fireEvent.click(await screen.findByTestId("quote-customer-retry"));

      expect(await screen.findByText("Liên hệ A")).toBeTruthy();
      expect(getCustomer).toHaveBeenLastCalledWith("KH001");
      expect(screen.queryByTestId("quote-customer-retry")).toBeNull();
      expect(screen.queryByTestId("quote-error")).toBeNull();
    });
  });

  describe("Lưu nháp vào hàng đợi", () => {
    const customer = { id: "c1", code: "KH-1", name: "Khách", status: 1 };
    const contact = { id: "p1", status: 1, isPrimary: true };

    async function renderCreate() {
      getCustomer.mockResolvedValue({ customer });
      listContacts.mockResolvedValue({ contacts: [contact] });
      render(
        <MemoryRouter>
          <SaleQuoteForm mode="create" initialCustomerCode="KH-1" />
        </MemoryRouter>,
      );
      await screen.findByTestId("line-items-editor");
      await waitFor(() => expect(listContacts).toHaveBeenCalled());
    }

    function draftButton() {
      return screen.getByRole("button", { name: "Lưu nháp" });
    }

    it("tạo mới: enqueue create một lần, chuyển trang khi API còn treo, không gọi createQuotation", async () => {
      createQuotation.mockReturnValue(new Promise(() => {}));
      await renderCreate();
      fireEvent.click(screen.getByText("set-qty-ok"));
      await waitFor(() => expect(draftButton()).toBeEnabled());
      fireEvent.click(draftButton());
      expect(enqueueDraftSave).toHaveBeenCalledTimes(1);
      const job = enqueueDraftSave.mock.calls[0]![0];
      expect(job.mode).toBe("create");
      expect(job.code).toBeNull();
      expect(job.uploads).toEqual([]);
      expect(job.deletes).toEqual([]);
      expect(job.body.lineItems[0].attachments).toEqual([]);
      expect(job.body.lineItems).toHaveLength(1);
      expect(mockNavigate).toHaveBeenCalledWith("/dashboard");
      expect(createQuotation).not.toHaveBeenCalled();
      expect(screen.queryByText("Đã lưu nháp.")).not.toBeInTheDocument();
      expect(screen.queryByText(/Phiên bản đã thay đổi/)).not.toBeInTheDocument();
    });

    it("dòng thiếu field (Tên SP trống) vẫn enqueue", async () => {
      await renderCreate();
      fireEvent.click(screen.getByText("set-qty-ok"));
      await waitFor(() => expect(draftButton()).toBeEnabled());
      fireEvent.click(draftButton());
      expect(enqueueDraftSave).toHaveBeenCalledTimes(1);
    });

    it("bấm Lưu nháp 2 lần liền (trước khi rời trang): chỉ enqueue 1 job, không trùng nháp", async () => {
      await renderCreate();
      fireEvent.click(screen.getByText("set-qty-ok"));
      await waitFor(() => expect(draftButton()).toBeEnabled());
      fireEvent.click(draftButton());
      fireEvent.click(draftButton());
      expect(enqueueDraftSave).toHaveBeenCalledTimes(1);
      expect(mockNavigate).toHaveBeenCalledTimes(1);
    });

    it("SL = 0, số màu 8, Tên SP 600 ký tự: vẫn enqueue và gửi nguyên giá trị", async () => {
      await renderCreate();
      fireEvent.click(screen.getByText("set-out-of-range"));
      await waitFor(() => expect(draftButton()).toBeEnabled());
      fireEvent.click(draftButton());
      expect(enqueueDraftSave).toHaveBeenCalledTimes(1);
      const line = enqueueDraftSave.mock.calls[0]![0].body.lineItems[0];
      expect(line.quantity).toBe(0);
      expect(line.printColorCount).toBe(8);
      expect(line.itemName).toBe("a".repeat(600));
      expect(mockNavigate).toHaveBeenCalledWith("/dashboard");
      expect(screen.queryByTestId("quote-error")).not.toBeInTheDocument();
    });

    it("0 dòng: Lưu nháp vẫn enqueue với lineItems rỗng; Lưu & xử lý vẫn khóa", async () => {
      await renderCreate();
      fireEvent.click(screen.getByText("remove-all-lines"));
      await waitFor(() => expect(draftButton()).toBeEnabled());
      expect(screen.getByRole("button", { name: "Lưu & xử lý" })).toBeDisabled();
      fireEvent.click(draftButton());
      expect(enqueueDraftSave).toHaveBeenCalledTimes(1);
      expect(enqueueDraftSave.mock.calls[0]![0].body.lineItems).toEqual([]);
      expect(mockNavigate).toHaveBeenCalledWith("/dashboard");
    });

    it("chưa chọn người liên hệ: Lưu nháp khóa dù form đã đổi, không enqueue", async () => {
      getCustomer.mockResolvedValue({ customer });
      listContacts.mockResolvedValue({
        contacts: [contact, { id: "p2", status: 1, isPrimary: false }],
      });
      render(
        <MemoryRouter>
          <SaleQuoteForm mode="create" initialCustomerCode="KH-1" />
        </MemoryRouter>,
      );
      await screen.findByTestId("line-items-editor");
      await waitFor(() => expect(listContacts).toHaveBeenCalled());
      fireEvent.click(screen.getByText("set-out-of-range"));
      expect(draftButton()).toBeDisabled();
      fireEvent.click(draftButton());
      expect(enqueueDraftSave).not.toHaveBeenCalled();
      expect(mockNavigate).not.toHaveBeenCalled();
    });

    it("chọn file ở màn tạo mới: không gọi createQuotation, form dirty, Lưu nháp gửi attachments + uploads", async () => {
      await renderCreate();
      fireEvent.click(screen.getByText("stage-file"));
      await waitFor(() => expect(draftButton()).toBeEnabled());
      expect(createQuotation).not.toHaveBeenCalled();
      fireEvent.click(draftButton());
      expect(createQuotation).not.toHaveBeenCalled();
      const job = enqueueDraftSave.mock.calls[0]![0];
      expect(job.mode).toBe("create");
      expect(job.body.lineItems[0].attachments).toEqual([{ fileName: "anh.png", mimeType: "image/png", size: 1 }]);
      expect(job.uploads).toMatchObject([{ lineNumber: 1, fileName: "anh.png", contentType: "image/png" }]);
      expect(job.deletes).toEqual([]);
    });

    it("Lưu & xử lý (SS-H1): tạo xong mà submit lỗi, bấm lại không POST nháp trùng mà cập nhật rồi submit cùng mã", async () => {
      createQuotation.mockResolvedValue({ quotation: { code: "QUO-261205-001-001" } });
      submitQuotation.mockRejectedValueOnce(new Error("submit-fail")).mockResolvedValueOnce({ quotation: { code: "QUO-261205-001-001" } });
      updateQuotationDraft.mockResolvedValue({ quotation: { code: "QUO-261205-001-001" } });
      await renderCreate();
      fireEvent.click(screen.getByText("set-qty-ok"));
      const submit = () => screen.getByRole("button", { name: "Lưu & xử lý" });
      await waitFor(() => expect(submit()).toBeEnabled());
      fireEvent.click(submit());
      expect(await screen.findByText("Error: submit-fail")).toBeInTheDocument();
      await waitFor(() => expect(submit()).toBeEnabled());
      fireEvent.click(submit());
      await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith("/quotations/QUO-261205-001-001"));
      expect(createQuotation).toHaveBeenCalledTimes(1);
      expect(typeof createQuotation.mock.calls[0]![0].clientRequestId).toBe("string");
      expect(updateQuotationDraft).toHaveBeenCalledTimes(1);
      expect(updateQuotationDraft.mock.calls[0]![0]).toBe("QUO-261205-001-001");
      expect(updateQuotationDraft.mock.calls[0]![1]).not.toHaveProperty("clientRequestId");
      expect(submitQuotation).toHaveBeenCalledTimes(2);
      expect(submitQuotation.mock.calls.map((c) => c[0])).toEqual(["QUO-261205-001-001", "QUO-261205-001-001"]);
    });

    it("Lưu & xử lý (SS-H6): trong lúc submit còn treo, «Lưu & xử lý» và Hủy bị khóa, không gửi lần hai", async () => {
      createQuotation.mockResolvedValue({ quotation: { code: "QUO-261205-001-006" } });
      let finish!: (v: unknown) => void;
      submitQuotation.mockReturnValue(new Promise((r) => (finish = r)));
      await renderCreate();
      fireEvent.click(screen.getByText("set-qty-ok"));
      const submit = () => screen.getByRole("button", { name: "Lưu & xử lý" });
      await waitFor(() => expect(submit()).toBeEnabled());
      fireEvent.click(submit());
      await waitFor(() => expect(submitQuotation).toHaveBeenCalledTimes(1));
      await waitFor(() => expect(submit()).toBeDisabled());
      for (const cancel of screen.getAllByRole("button", { name: "Hủy" })) expect(cancel).toBeDisabled();
      fireEvent.click(submit());
      finish({ quotation: { code: "QUO-261205-001-006" } });
      await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith("/quotations/QUO-261205-001-006"));
      expect(createQuotation).toHaveBeenCalledTimes(1);
      expect(submitQuotation).toHaveBeenCalledTimes(1);
    });

    it("Lưu & xử lý (SS-A5): bấm đúp trong cùng một tick chỉ gọi create/submit một lần", async () => {
      createQuotation.mockResolvedValue({ quotation: { code: "QUO-261205-001-001" } });
      submitQuotation.mockResolvedValue({ quotation: { code: "QUO-261205-001-001" } });
      await renderCreate();
      fireEvent.click(screen.getByText("set-qty-ok"));
      const submit = () => screen.getByRole("button", { name: "Lưu & xử lý" });
      await waitFor(() => expect(submit()).toBeEnabled());
      const button = submit();
      // Hai click trong cùng một act: React chưa kịp render lại nút disabled,
      // nên chỉ cờ ref mới chặn được lần gọi thứ hai.
      act(() => {
        button.click();
        button.click();
      });
      await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith("/quotations/QUO-261205-001-001"));
      expect(createQuotation).toHaveBeenCalledTimes(1);
      expect(submitQuotation).toHaveBeenCalledTimes(1);
    });

    it("Lưu & xử lý (SS-H7): lần 1 submit lỗi mạng, lần 2 PUT 409 mà báo giá đã không còn nháp → sang màn xem", async () => {
      const { QuotationsApiError } = await import("../../../api/quotations");
      createQuotation.mockResolvedValue({ quotation: { code: "QUO-261205-001-003" } });
      submitQuotation.mockRejectedValueOnce(new Error("network"));
      updateQuotationDraft.mockRejectedValue(new QuotationsApiError(409));
      getQuotation.mockResolvedValue({ quotation: { code: "QUO-261205-001-003", workflowStatus: "submitted" } });
      await renderCreate();
      fireEvent.click(screen.getByText("set-qty-ok"));
      const submit = () => screen.getByRole("button", { name: "Lưu & xử lý" });
      await waitFor(() => expect(submit()).toBeEnabled());
      fireEvent.click(submit());
      expect(await screen.findByText("Error: network")).toBeInTheDocument();
      expect(mockNavigate).not.toHaveBeenCalled();
      await waitFor(() => expect(submit()).toBeEnabled());
      fireEvent.click(submit());
      await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith("/quotations/QUO-261205-001-003"));
      expect(updateQuotationDraft).toHaveBeenCalledTimes(1);
      expect(getQuotation).toHaveBeenCalledWith("QUO-261205-001-003");
    });

    it("Lưu & xử lý (SS-F5): quan hệ Sales–khách đã bị gỡ (submit 400 CUSTOMER_NOT_ASSIGNED) → toast có tên khách, không banner, ở lại form", async () => {
      const { QuotationsApiError } = await import("../../../api/quotations");
      createQuotation.mockResolvedValue({ quotation: { code: "QUO-261205-001-005" } });
      submitQuotation.mockRejectedValueOnce(Object.assign(new QuotationsApiError(400, "not assigned"), { code: "CUSTOMER_NOT_ASSIGNED" }));
      await renderCreate();
      fireEvent.click(screen.getByText("set-qty-ok"));
      const submit = () => screen.getByRole("button", { name: "Lưu & xử lý" });
      await waitFor(() => expect(submit()).toBeEnabled());
      fireEvent.click(submit());
      await waitFor(() =>
        expect(showToast).toHaveBeenCalledWith("Khách hàng Khách đã không gán cho bạn. Liên hệ admin để biết chi tiết.", "error"),
      );
      expect(screen.queryByTestId("quote-error")).not.toBeInTheDocument();
      expect(mockNavigate).not.toHaveBeenCalled();
      await waitFor(() => expect(submit()).toBeEnabled());
    });

    it("Lưu & xử lý (SS-H3): đã gửi submit, PUT 409 mà báo giá vẫn nháp → hiện banner lỗi", async () => {
      const { QuotationsApiError } = await import("../../../api/quotations");
      createQuotation.mockResolvedValue({ quotation: { code: "QUO-261205-001-004" } });
      submitQuotation.mockRejectedValueOnce(new Error("network"));
      updateQuotationDraft.mockRejectedValue(new QuotationsApiError(409, "conflict-msg"));
      getQuotation.mockResolvedValue({ quotation: { code: "QUO-261205-001-004", workflowStatus: "draft" } });
      await renderCreate();
      fireEvent.click(screen.getByText("set-qty-ok"));
      const submit = () => screen.getByRole("button", { name: "Lưu & xử lý" });
      await waitFor(() => expect(submit()).toBeEnabled());
      fireEvent.click(submit());
      expect(await screen.findByText("Error: network")).toBeInTheDocument();
      await waitFor(() => expect(submit()).toBeEnabled());
      fireEvent.click(submit());
      expect(await screen.findByText(/conflict-msg/)).toBeInTheDocument();
      expect(mockNavigate).not.toHaveBeenCalled();
    });

    it("Lưu & xử lý (SS-I2): tab chưa từng gửi submit, PUT 409 → hiện banner, không GET lại, không chuyển trang", async () => {
      const { QuotationsApiError } = await import("../../../api/quotations");
      getQuotation.mockResolvedValueOnce({
        quotation: {
          workflowStatus: "draft",
          customerId: "c1",
          contactId: "p1",
          customerCode: "",
          clonedFromSnapshotId: null,
          currentCycleId: "cy",
          salesOwnerUsername: "sales.user@x.vn",
        },
        salesData: {},
        lineItems: [],
      });
      updateQuotationDraft.mockRejectedValue(new QuotationsApiError(409, "conflict-msg"));
      render(
        <MemoryRouter initialEntries={["/quotations/QUO-261201-963-01/edit"]}>
          <Routes>
            <Route path="/quotations/:code/edit" element={<SaleQuoteForm mode="edit" />} />
          </Routes>
        </MemoryRouter>,
      );
      await screen.findByTestId("line-items-editor");
      fireEvent.click(screen.getByText("set-qty-ok"));
      const submit = () => screen.getByRole("button", { name: "Lưu & xử lý" });
      await waitFor(() => expect(submit()).toBeEnabled());
      fireEvent.click(submit());
      expect(await screen.findByText(/conflict-msg/)).toBeInTheDocument();
      expect(getQuotation).toHaveBeenCalledTimes(1);
      expect(submitQuotation).not.toHaveBeenCalled();
      expect(mockNavigate).not.toHaveBeenCalled();
    });

    it("Lưu & xử lý: POST tạo lỗi (mất phản hồi), bấm lại gửi cùng clientRequestId", async () => {
      createQuotation.mockRejectedValueOnce(new Error("network")).mockResolvedValueOnce({ quotation: { code: "QUO-261205-001-002" } });
      submitQuotation.mockResolvedValue({ quotation: { code: "QUO-261205-001-002" } });
      await renderCreate();
      fireEvent.click(screen.getByText("set-qty-ok"));
      const submit = () => screen.getByRole("button", { name: "Lưu & xử lý" });
      await waitFor(() => expect(submit()).toBeEnabled());
      fireEvent.click(submit());
      expect(await screen.findByText("Error: network")).toBeInTheDocument();
      await waitFor(() => expect(submit()).toBeEnabled());
      fireEvent.click(submit());
      await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith("/quotations/QUO-261205-001-002"));
      expect(createQuotation).toHaveBeenCalledTimes(2);
      const ids = createQuotation.mock.calls.map((c) => c[0].clientRequestId);
      expect(ids[0]).toMatch(/^[0-9a-f-]{36}$/);
      expect(ids[1]).toBe(ids[0]);
      expect(updateQuotationDraft).not.toHaveBeenCalled();
    });

    it("có file chờ: Lưu & xử lý vẫn enabled, không tooltip yêu cầu lưu nháp trước", async () => {
      await renderCreate();
      fireEvent.click(screen.getByText("set-qty-ok"));
      await waitFor(() => expect(screen.getByRole("button", { name: "Lưu & xử lý" })).toBeEnabled());
      fireEvent.click(screen.getByText("stage-file"));
      expect(screen.getByRole("button", { name: "Lưu & xử lý" })).toBeEnabled();
      expect(screen.queryByText("Lưu nháp trước khi gửi xử lý.")).not.toBeInTheDocument();
    });

    it("Lưu & xử lý ở màn sửa, dòng chưa mở: tải GET sales của dòng đó trước, PUT mang chi tiết đã tải, rồi submit", async () => {
      const code = "QUO-261206-001-010";
      getQuotation.mockResolvedValue({
        quotation: {
          workflowStatus: "draft",
          customerId: "c1",
          contactId: "p1",
          customerCode: "",
          clonedFromSnapshotId: null,
          currentCycleId: "cy",
          salesOwnerUsername: "sales.user@x.vn",
        },
        lineItems: [{ lineNumber: 1, itemName: "Thùng A", quantity: 1000, layerCount: 3, fluteType: "B" }],
      });
      getQuotationLineItemSales.mockResolvedValue({ lineNumber: 1, deliveryLocation: "Kho khách", outerCoating: "Không", attachments: [] });
      updateQuotationDraft.mockResolvedValue({});
      submitQuotation.mockResolvedValue({ quotation: { code } });
      render(
        <MemoryRouter initialEntries={[`/quotations/${code}/edit`]}>
          <Routes>
            <Route path="/quotations/:code/edit" element={<SaleQuoteForm mode="edit" />} />
          </Routes>
        </MemoryRouter>,
      );
      await screen.findByTestId("line-items-editor");
      const submit = () => screen.getByRole("button", { name: "Lưu & xử lý" });
      await waitFor(() => expect(submit()).toBeEnabled());
      fireEvent.click(submit());
      await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith(`/quotations/${code}`));
      expect(getQuotationLineItemSales).toHaveBeenCalledWith(code, 1);
      expect(getQuotationLineItemSales.mock.invocationCallOrder[0]!).toBeLessThan(updateQuotationDraft.mock.invocationCallOrder[0]!);
      const line = updateQuotationDraft.mock.calls[0]![1].lineItems[0];
      expect(line).toMatchObject({ lineNumber: 1, includesSalesDetail: true, deliveryLocation: "Kho khách", outerCoating: "Không" });
      expect(submitQuotation).toHaveBeenCalledWith(code);
    });

    describe("200 dòng (mức tối đa QUO-017)", () => {
      const numbers = Array.from({ length: 200 }, (_, i) => i + 1);

      function renderEdit200(code: string) {
        getQuotation.mockResolvedValue({
          quotation: {
            workflowStatus: "draft",
            customerId: "c1",
            contactId: "p1",
            customerCode: "",
            clonedFromSnapshotId: null,
            currentCycleId: "cy",
            salesOwnerUsername: "sales.user@x.vn",
          },
          lineItems: numbers.map((n) => ({ lineNumber: n, itemName: `Thùng ${n}`, quantity: 1000, layerCount: 3, fluteType: "B" })),
        });
        render(
          <MemoryRouter initialEntries={[`/quotations/${code}/edit`]}>
            <Routes>
              <Route path="/quotations/:code/edit" element={<SaleQuoteForm mode="edit" />} />
            </Routes>
          </MemoryRouter>,
        );
      }

      it("Lưu nháp: enqueue đủ 200 dòng, đúng thứ tự", async () => {
        renderEdit200("QUO-261207-001-200");
        await screen.findByTestId("line-items-editor");
        fireEvent.click(screen.getByText("set-qty-ok"));
        await waitFor(() => expect(draftButton()).toBeEnabled());
        fireEvent.click(draftButton());
        expect(enqueueDraftSave).toHaveBeenCalledTimes(1);
        const job = enqueueDraftSave.mock.calls[0]![0];
        expect(job).toMatchObject({ mode: "edit", code: "QUO-261207-001-200" });
        expect(job.body.lineItems.map((l: { lineNumber: number }) => l.lineNumber)).toEqual(numbers);
      });

      it("Lưu & xử lý: tải sales đủ 200 dòng chưa mở, 1 PUT mang đủ 200 dòng có chi tiết, rồi 1 submit", async () => {
        const code = "QUO-261207-001-201";
        renderEdit200(code);
        getQuotationLineItemSales.mockImplementation(async (_code: string, n: number) => ({
          lineNumber: n,
          deliveryLocation: `Kho ${n}`,
          outerCoating: "Không",
          attachments: [],
        }));
        updateQuotationDraft.mockResolvedValue({});
        submitQuotation.mockResolvedValue({ quotation: { code } });
        await screen.findByTestId("line-items-editor");
        const submit = () => screen.getByRole("button", { name: "Lưu & xử lý" });
        await waitFor(() => expect(submit()).toBeEnabled());
        fireEvent.click(submit());
        await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith(`/quotations/${code}`));
        expect(getQuotationLineItemSales).toHaveBeenCalledTimes(200);
        expect(updateQuotationDraft).toHaveBeenCalledTimes(1);
        const lines = updateQuotationDraft.mock.calls[0]![1].lineItems as { lineNumber: number; includesSalesDetail: boolean; deliveryLocation: string }[];
        expect(lines.map((l) => l.lineNumber)).toEqual(numbers);
        expect(lines.every((l) => l.includesSalesDetail)).toBe(true);
        expect(lines[199]!.deliveryLocation).toBe("Kho 200");
        expect(submitQuotation).toHaveBeenCalledTimes(1);
        expect(submitQuotation).toHaveBeenCalledWith(code);
      });
    });

    it("Lưu & xử lý ở màn sửa: tải GET sales lỗi → banner lỗi, không PUT, không submit", async () => {
      const code = "QUO-261206-001-011";
      getQuotation.mockResolvedValue({
        quotation: {
          workflowStatus: "draft",
          customerId: "c1",
          contactId: "p1",
          customerCode: "",
          clonedFromSnapshotId: null,
          currentCycleId: "cy",
          salesOwnerUsername: "sales.user@x.vn",
        },
        lineItems: [{ lineNumber: 1, itemName: "Thùng A", quantity: 1000, layerCount: 3, fluteType: "B" }],
      });
      getQuotationLineItemSales.mockRejectedValue(new Error("sales-load-failed"));
      render(
        <MemoryRouter initialEntries={[`/quotations/${code}/edit`]}>
          <Routes>
            <Route path="/quotations/:code/edit" element={<SaleQuoteForm mode="edit" />} />
          </Routes>
        </MemoryRouter>,
      );
      await screen.findByTestId("line-items-editor");
      const submit = () => screen.getByRole("button", { name: "Lưu & xử lý" });
      await waitFor(() => expect(submit()).toBeEnabled());
      fireEvent.click(submit());
      expect(await screen.findByText(/sales-load-failed/)).toBeInTheDocument();
      expect(updateQuotationDraft).not.toHaveBeenCalled();
      expect(submitQuotation).not.toHaveBeenCalled();
    });

    it("sửa nháp: enqueue edit với mã URL", async () => {
      getQuotation.mockResolvedValue({
        quotation: {
          workflowStatus: "draft",
          customerId: "c1",
          contactId: "p1",
          customerCode: "",
          clonedFromSnapshotId: null,
          currentCycleId: "cy",
          salesOwnerUsername: "sales.user@x.vn",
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
      await screen.findByTestId("line-items-editor");
      fireEvent.click(screen.getByText("set-qty-ok"));
      await waitFor(() => expect(draftButton()).toBeEnabled());
      fireEvent.click(draftButton());
      expect(enqueueDraftSave.mock.calls[0]![0]).toMatchObject({ mode: "edit", code: "QUO-261201-963-01", uploads: [], deletes: [] });
      expect(mockNavigate).toHaveBeenCalledWith("/dashboard");
    });

    it("I9 sửa nháp: bấm Lưu nháp 2 lần liền (trước khi rời trang): chỉ enqueue 1 job edit", async () => {
      getQuotation.mockResolvedValue({
        quotation: {
          workflowStatus: "draft",
          customerId: "c1",
          contactId: "p1",
          customerCode: "",
          clonedFromSnapshotId: null,
          currentCycleId: "cy",
          salesOwnerUsername: "sales.user@x.vn",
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
      await screen.findByTestId("line-items-editor");
      fireEvent.click(screen.getByText("set-qty-ok"));
      await waitFor(() => expect(draftButton()).toBeEnabled());
      fireEvent.click(draftButton());
      fireEvent.click(draftButton());
      expect(enqueueDraftSave).toHaveBeenCalledTimes(1);
      expect(mockNavigate).toHaveBeenCalledTimes(1);
    });
  });
});
describe("SaleQuoteForm — lý do gửi lại trên nháp", () => {
  const customer = { id: "c1", code: "KH001", name: "Công ty A", status: 1 };

  beforeEach(() => {
    getQuotation.mockReset();
    enqueueDraftSave.mockReset();
    pendingDraftSaveFor.mockReset();
    pendingDraftSaveFor.mockReturnValue(null);
    listCustomers.mockResolvedValue({ customers: [] });
    getCustomer.mockResolvedValue({ customer });
    listContacts.mockResolvedValue({ contacts: [{ id: "ct1", fullName: "Liên hệ A", status: 1 }] });
  });

  afterEach(() => cleanup());

  async function renderDraft(cycleType: "new" | "re_submit", resubmitReason?: string | null) {
    getQuotation.mockResolvedValue({
      quotation: {
        workflowStatus: "draft",
        salesOwnerUsername: "sales.user@x.vn",
        currentCycleType: cycleType,
        customerId: "c1",
        customerCode: "KH001",
        contactId: "ct1",
      },
      ...(resubmitReason === undefined ? {} : { resubmitReason }),
      lineItems: [{ lineNumber: 1, itemName: "Thùng A", quantity: 1000, layerCount: 3, fluteType: "B" }],
    });
    render(
      <MemoryRouter initialEntries={["/quotations/QUO-261201-963-01/edit"]}>
        <Routes>
          <Route path="/quotations/:code/edit" element={<SaleQuoteForm mode="edit" />} />
        </Routes>
      </MemoryRouter>,
    );
    await screen.findByText("Liên hệ A");
  }

  const reasonBox = () => screen.getByTestId("quote-resubmit-reason");
  const type = (value: string) => fireEvent.change(reasonBox(), { target: { value } });
  const draftButton = () => screen.getByRole("button", { name: "Lưu nháp" });
  const submitButton = () => screen.getByRole("button", { name: "Lưu & xử lý" });

  it("nháp thường: không có ô «Lý do gửi lại»", async () => {
    await renderDraft("new");
    expect(screen.queryByTestId("quote-resubmit-reason")).not.toBeInTheDocument();
  });

  it("nháp gửi lại: điền sẵn lý do, sửa rồi Lưu nháp gửi lý do mới", async () => {
    await renderDraft("re_submit", "Đổi giấy");
    expect(reasonBox()).toHaveValue("Đổi giấy");
    expect(draftButton()).toBeDisabled();
    type("  Đổi số lượng ");
    fireEvent.click(draftButton());
    expect(enqueueDraftSave.mock.calls[0]![0].body.resubmitReason).toBe("Đổi số lượng");
  });

  it("để trống: khóa «Lưu & xử lý», vẫn Lưu nháp được với null", async () => {
    await renderDraft("re_submit", "Đổi giấy");
    type("   ");
    expect(screen.getByText("Nhập lý do gửi lại")).toBeInTheDocument();
    expect(submitButton()).toBeDisabled();
    fireEvent.click(draftButton());
    expect(enqueueDraftSave.mock.calls[0]![0].body.resubmitReason).toBeNull();
  });

  it("quá 2000 ký tự: khóa «Lưu & xử lý», Lưu nháp báo lỗi và không lưu", async () => {
    await renderDraft("re_submit", null);
    type("a".repeat(2001));
    expect(submitButton()).toBeDisabled();
    fireEvent.click(draftButton());
    expect(screen.getByTestId("quote-error")).toHaveTextContent("Lý do gửi lại tối đa 2000 ký tự");
    expect(enqueueDraftSave).not.toHaveBeenCalled();
  });
});
