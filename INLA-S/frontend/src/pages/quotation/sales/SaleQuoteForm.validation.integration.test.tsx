import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { __resetDraftSaveQueueForTests } from "../../../lib/draftSaveQueue";
import { DraftSaveQueueProvider } from "../../../lib/DraftSaveQueueProvider";
import { clearQuotationLineSalesCache } from "../../../lib/quotationLineSalesCache";
import { SaleQuoteForm } from "./SaleQuoteForm";

/**
 * Validation form BM02 ở UI (nút khóa/mở theo dữ liệu, ô số, tooltip, tệp chờ): form thật + editor thật, chỉ mock lớp HTTP.
 * Thay các bước SIT: V1 (SS-A6, A7, SS-A3b2, SS-A3c, A9/SS-A6b), V2 (B2, SS-B3, B10).
 * Tệp (số lượng, dung lượng, định dạng) ở `quotationAttachmentUpload.test.ts` và `SalesImageUpload.test.tsx`; thiếu liên hệ ở `SaleQuoteForm.test.tsx`.
 */
const m = vi.hoisted(() => ({
  createQuotation: vi.fn(),
  updateQuotationDraft: vi.fn(),
  submitQuotation: vi.fn(),
  putObjectToS3: vi.fn(),
  deleteObjectFromS3: vi.fn(),
  getQuotation: vi.fn(),
  getQuotationLineItemSales: vi.fn(),
  getCustomer: vi.fn(),
  listContacts: vi.fn(),
  listCustomers: vi.fn(),
}));

vi.mock("../../../api/quotations", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../api/quotations")>()),
  createQuotation: m.createQuotation,
  updateQuotationDraft: m.updateQuotationDraft,
  submitQuotation: m.submitQuotation,
  getQuotation: m.getQuotation,
  getQuotationLineItemSales: m.getQuotationLineItemSales,
}));

vi.mock("../../../api/storage", () => ({
  putObjectToS3: m.putObjectToS3,
  deleteObjectFromS3: m.deleteObjectFromS3,
  presignedDownloadUrl: vi.fn(),
}));

vi.mock("../../../api/customers", () => ({
  getCustomer: m.getCustomer,
  listContacts: m.listContacts,
  listCustomers: m.listCustomers,
  customersErrorMessage: (e: unknown) => String(e),
}));

vi.mock("../../../auth/AuthContext", () => ({
  useAuth: () => ({ user: { groups: ["SALES"], username: "sales.user", userId: "uid-1", email: "sales.user@x.vn" } }),
}));

const CODE = "QUO-261201-963-01";
const TOOLTIP = "Bạn không thể submit báo giá khi chưa đủ thông tin!";
const SAVE_FIRST = "Lưu nháp trước khi gửi xử lý.";

/** Dòng hợp lệ (như `validLineSpec` của SIT): 3 lớp, sóng B, phủ bì đủ 3 chiều, lớp phủ ngoài kèm TC. */
const VALID: Record<string, string> = {
  itemName: "SP hợp lệ",
  quantity: "1000",
  productionVolume: "5000",
  outerLengthMm: "320",
  outerWidthMm: "220",
  outerHeightMm: "170",
  unitsPerBundle: "50",
  layerCount: "3",
  fluteType: "B",
  boxStyle: "Thùng A1",
  paperLayer1: "Mặt Kraft 150 gsm",
  paperLayer2: "Sóng B 115 gsm",
  paperLayer3: "Lót Test 135 gsm",
  burst: "10",
  compression: "5",
  productWeightG: "250",
  outerCoating: "Không",
  outerCoatingTc: "Không",
  deliveryLocation: "Kho khách hàng",
};

const field = (id: string, n = 1) => screen.getByTestId(`bm02-${n}-${id}`) as HTMLInputElement;
const setField = (id: string, value: string, n = 1) => fireEvent.change(field(id, n), { target: { value } });
const submitBtn = () => screen.getByRole("button", { name: "Lưu & xử lý" });
const draftBtn = () => screen.getByRole("button", { name: "Lưu nháp" });

function renderApp(path: string) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <DraftSaveQueueProvider />
      <Routes>
        <Route path="/quotations/new" element={<SaleQuoteForm mode="create" initialCustomerCode="KH-1" />} />
        <Route path="/quotations/:code/edit" element={<SaleQuoteForm mode="edit" />} />
        <Route path="/dashboard" element={<div>DASHBOARD</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

async function renderCreate() {
  renderApp("/quotations/new");
  await screen.findByRole("button", { name: "Thêm dòng SKU" });
  await waitFor(() => expect(screen.getAllByLabelText("Số lượng").length).toBeGreaterThan(0));
}

/** Nháp thiếu dữ liệu: chỉ có Tên SP (như nháp SIT tạo qua API). */
async function renderEditIncomplete() {
  m.getQuotation.mockResolvedValue({
    quotation: {
      code: CODE,
      workflowStatus: "draft",
      customerId: "c1",
      contactId: "p1",
      customerCode: "",
      clonedFromSnapshotId: null,
      currentCycleId: "cy",
      salesOwnerUsername: "sales.user@x.vn",
    },
    salesData: {},
    lineItems: [{ lineNumber: 1, itemName: "SP thiếu dữ liệu" }],
  });
  renderApp(`/quotations/${CODE}/edit`);
  await waitFor(() => expect(screen.getAllByLabelText("Số lượng")).toHaveLength(1));
}

async function expandLine() {
  fireEvent.click(screen.getAllByRole("button", { name: "Mở rộng dòng" })[0]!);
  await waitFor(() => expect(screen.getByLabelText("Đính kèm file")).toBeInTheDocument());
}

/** Điền dòng 1 đủ dữ liệu; mở dòng trước để có ô chi tiết. */
async function fillValidLine() {
  await expandLine();
  for (const [id, value] of Object.entries(VALID)) setField(id, value);
}

async function attachPdf(name: string) {
  const input = screen.getByLabelText("Đính kèm file") as HTMLInputElement;
  await waitFor(() => expect(input).toBeEnabled());
  fireEvent.change(input, { target: { files: [new File(["x"], name, { type: "application/pdf" })] } });
  await waitFor(() => expect(screen.getByText(name)).toBeInTheDocument());
}

describe("Validation form BM02 (form thật + editor thật)", () => {
  beforeEach(() => {
    __resetDraftSaveQueueForTests();
    clearQuotationLineSalesCache();
    Object.values(m).forEach((f) => f.mockReset());
    m.listCustomers.mockResolvedValue({ customers: [] });
    m.getCustomer.mockResolvedValue({ customer: { id: "c1", code: "KH-1", name: "Khách", status: 1 } });
    m.listContacts.mockResolvedValue({ contacts: [{ id: "p1", status: 1, isPrimary: true }] });
    m.getQuotationLineItemSales.mockImplementation((_code: string, lineNumber: number) =>
      Promise.resolve({ lineNumber, attachments: [] }),
    );
  });

  afterEach(() => {
    cleanup();
    __resetDraftSaveQueueForTests();
  });

  it("SS-A6 form trống: «Lưu & xử lý» khóa kèm tooltip thiếu thông tin; điền đủ một dòng thì mở", async () => {
    await renderCreate();
    expect(submitBtn()).toBeDisabled();
    expect(screen.getByText(TOOLTIP)).toBeInTheDocument();
    await fillValidLine();
    await waitFor(() => expect(submitBtn()).toBeEnabled());
    expect(screen.queryByText(TOOLTIP)).not.toBeInTheDocument();
  });

  it("SS-A6 xóa từng trường bắt buộc thì khóa «Lưu & xử lý», điền lại thì mở", async () => {
    await renderCreate();
    await fillValidLine();
    await waitFor(() => expect(submitBtn()).toBeEnabled());
    const required = [
      "itemName",
      "quantity",
      "productionVolume",
      "unitsPerBundle",
      "boxStyle",
      "paperLayer1",
      "burst",
      "compression",
      "productWeightG",
      "deliveryLocation",
    ];
    for (const id of required) {
      setField(id, "");
      await waitFor(() => expect(submitBtn(), `xóa «${id}» phải khóa nút`).toBeDisabled());
      setField(id, VALID[id]!);
      await waitFor(() => expect(submitBtn(), `điền lại «${id}» phải mở nút`).toBeEnabled());
    }
  });

  it("A7 Số lượng chỉ nhận chữ số", async () => {
    await renderCreate();
    setField("quantity", "abc");
    expect(field("quantity")).toHaveValue("");
    setField("quantity", "12a3");
    expect(field("quantity")).toHaveValue("123");
  });

  it("SS-A6 phủ bì chỉ còn 1 chiều thì khóa; SS-A3b2 chỉ lọt lòng đủ bộ, không phủ bì cũng khóa", async () => {
    await renderCreate();
    await fillValidLine();
    await waitFor(() => expect(submitBtn()).toBeEnabled());
    setField("outerWidthMm", "");
    setField("outerHeightMm", "");
    await waitFor(() => expect(submitBtn(), "phủ bì 1 chiều").toBeDisabled());
    setField("outerLengthMm", "");
    setField("innerLengthMm", "300");
    setField("innerWidthMm", "200");
    setField("innerHeightMm", "150");
    await waitFor(() => expect(submitBtn(), "chỉ lọt lòng").toBeDisabled());
    setField("outerLengthMm", VALID.outerLengthMm!);
    setField("outerWidthMm", VALID.outerWidthMm!);
    setField("outerHeightMm", VALID.outerHeightMm!);
    await waitFor(() => expect(submitBtn(), "đủ phủ bì thì mở").toBeEnabled());
  });

  it("Chiều dài phải lớn hơn chiều rộng (phủ bì và lọt lòng): sai thì khóa nút và tô đỏ ô D và R", async () => {
    await renderCreate();
    await fillValidLine();
    await waitFor(() => expect(submitBtn()).toBeEnabled());
    for (const kind of ["outer", "inner"] as const) {
      const L = `${kind}LengthMm`;
      const W = `${kind}WidthMm`;
      setField(kind === "inner" ? "innerHeightMm" : "outerHeightMm", "100");
      setField(W, "300");
      setField(L, "300");
      await waitFor(() => expect(submitBtn(), `${kind} D = R`).toBeDisabled());
      expect(field(L)).toHaveAttribute("aria-invalid", "true");
      expect(field(W)).toHaveAttribute("aria-invalid", "true");
      setField(L, "301");
      await waitFor(() => expect(submitBtn(), `${kind} D > R`).toBeEnabled());
      expect(field(L)).not.toHaveAttribute("aria-invalid", "true");
      expect(field(W)).not.toHaveAttribute("aria-invalid", "true");
    }
  });

  it("#285 lọt lòng «300mm» / «1.200»: tô đỏ, khóa gửi, Lưu nháp báo lỗi và không gọi API", async () => {
    await renderCreate();
    await fillValidLine();
    for (const bad of ["300mm", "1.200"]) {
      setField("innerLengthMm", bad);
      await waitFor(() => expect(submitBtn()).toBeDisabled());
      expect(field("innerLengthMm")).toHaveAttribute("aria-invalid", "true");
      fireEvent.click(draftBtn());
      expect(await screen.findByText(new RegExp(`Lọt lòng D «${bad.replace(".", "\\.")}» không hợp lệ`))).toBeInTheDocument();
    }
    expect(m.createQuotation).not.toHaveBeenCalled();
    setField("innerLengthMm", "300,5");
    await waitFor(() => expect(submitBtn()).toBeEnabled());
  });

  it("SS-A3c chất pallet: Bó/pallet bắt buộc", async () => {
    await renderCreate();
    await fillValidLine();
    fireEvent.click(field("palletStackStrapped"));
    setField("bundlesPerPallet", "10");
    await waitFor(() => expect(submitBtn(), "có Bó/pallet").toBeEnabled());
    setField("bundlesPerPallet", "");
    await waitFor(() => expect(submitBtn(), "bỏ trống Bó/pallet").toBeDisabled());
    setField("bundlesPerPallet", "10");
    await waitFor(() => expect(submitBtn()).toBeEnabled());
  });

  it("A9 / SS-A6b có tệp chờ: «Lưu & xử lý» vẫn mở, không tooltip «Lưu nháp trước…»; Lưu nháp dùng được; không gọi API khi chưa bấm", async () => {
    await renderCreate();
    await fillValidLine();
    await waitFor(() => expect(submitBtn()).toBeEnabled());
    await attachPdf("v-a9.pdf");
    expect(submitBtn()).toBeEnabled();
    expect(screen.queryByText(SAVE_FIRST)).not.toBeInTheDocument();
    expect(draftBtn()).toBeEnabled();
    expect(m.createQuotation).not.toHaveBeenCalled();
    expect(m.updateQuotationDraft).not.toHaveBeenCalled();
  });

  it("SS-B5 sửa nháp: xóa tệp đã lưu (chờ xóa) thì «Lưu & xử lý» vẫn mở; bấm thì PUT, xóa tệp trên S3 rồi submit", async () => {
    m.getQuotationLineItemSales.mockResolvedValue({
      lineNumber: 1,
      attachments: [
        {
          id: "f1",
          quotationId: "q-1",
          cycleId: "cy",
          section: "sales",
          fileName: "b5.pdf",
          fileExtension: "pdf",
          mimeType: "application/pdf",
          fileSizeBytes: 100,
          storageKey: `quotations/${CODE}/1/sales/b5.pdf`,
          uploadedBy: "sales",
          uploadedByRole: "SALES",
          uploadedAt: "2026-12-01T07:10:00.000Z",
        },
      ],
    });
    await renderEditIncomplete();
    await fillValidLine();
    await screen.findByText("b5.pdf");
    await waitFor(() => expect(submitBtn()).toBeEnabled());
    const card = screen.getByText("b5.pdf").closest("li") as HTMLElement;
    fireEvent.click(within(card).getByRole("button", { name: "Xóa" }));
    expect(submitBtn()).toBeEnabled();
    expect(screen.queryByText(SAVE_FIRST)).not.toBeInTheDocument();
    m.updateQuotationDraft.mockResolvedValue({});
    m.submitQuotation.mockResolvedValue({ quotation: { code: CODE } });
    fireEvent.click(submitBtn());
    await waitFor(() => expect(m.submitQuotation).toHaveBeenCalledWith(CODE));
    expect(m.deleteObjectFromS3).toHaveBeenCalledWith(`quotations/${CODE}/1/sales/b5.pdf`);
    expect(m.updateQuotationDraft.mock.invocationCallOrder[0]).toBeLessThan(m.deleteObjectFromS3.mock.invocationCallOrder[0]!);
    expect(m.deleteObjectFromS3.mock.invocationCallOrder[0]).toBeLessThan(m.submitQuotation.mock.invocationCallOrder[0]!);
  });

  it("B10 sửa nháp có tệp chờ: «Lưu & xử lý» mở; bấm thì PUT, tải tệp lên S3 (key theo mã + dòng), rồi mới submit", async () => {
    await renderEditIncomplete();
    await fillValidLine();
    await waitFor(() => expect(submitBtn()).toBeEnabled());
    await attachPdf("v-b10.pdf");
    expect(submitBtn()).toBeEnabled();
    expect(screen.queryByText(SAVE_FIRST)).not.toBeInTheDocument();
    m.updateQuotationDraft.mockResolvedValue({});
    m.submitQuotation.mockResolvedValue({ quotation: { code: CODE } });
    fireEvent.click(submitBtn());
    await waitFor(() => expect(m.submitQuotation).toHaveBeenCalledWith(CODE));
    expect(m.putObjectToS3).toHaveBeenCalledTimes(1);
    expect(m.putObjectToS3.mock.calls[0]![0]).toBe(`quotations/${CODE}/1/sales/v-b10.pdf`);
    expect(m.updateQuotationDraft.mock.invocationCallOrder[0]).toBeLessThan(m.putObjectToS3.mock.invocationCallOrder[0]!);
    expect(m.putObjectToS3.mock.invocationCallOrder[0]).toBeLessThan(m.submitQuotation.mock.invocationCallOrder[0]!);
  });

  it("B11 sửa nháp: tải tệp lên S3 lỗi thì báo tên tệp, KHÔNG submit; bấm lại tải lại rồi submit", async () => {
    await renderEditIncomplete();
    await fillValidLine();
    await attachPdf("v-b11.pdf");
    m.updateQuotationDraft.mockResolvedValue({});
    m.submitQuotation.mockResolvedValue({ quotation: { code: CODE } });
    m.putObjectToS3.mockRejectedValueOnce(new Error("s3 down"));
    fireEvent.click(submitBtn());
    expect(await screen.findByText(/Không tải lên được tệp: v-b11\.pdf/)).toBeInTheDocument();
    expect(m.submitQuotation).not.toHaveBeenCalled();
    fireEvent.click(submitBtn());
    await waitFor(() => expect(m.submitQuotation).toHaveBeenCalledTimes(1));
    expect(m.putObjectToS3).toHaveBeenCalledTimes(2);
  });
});
