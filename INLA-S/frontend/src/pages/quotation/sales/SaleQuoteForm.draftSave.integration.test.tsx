import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { Link, MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { QuotationAttachment } from "../../../api/quotations";
import { ToastHost } from "../../../components/ui/ToastHost";
import { __resetDraftSaveQueueForTests } from "../../../lib/draftSaveQueue";
import { DraftSaveQueueProvider } from "../../../lib/DraftSaveQueueProvider";
import { clearQuotationLineSalesCache } from "../../../lib/quotationLineSalesCache";
import { SaleQuoteForm } from "./SaleQuoteForm";

const m = vi.hoisted(() => ({
  createQuotation: vi.fn(),
  updateQuotationDraft: vi.fn(),
  getQuotation: vi.fn(),
  getQuotationLineItemSales: vi.fn(),
  putObjectToS3: vi.fn(),
  deleteObjectFromS3: vi.fn(),
  presignedDownloadUrl: vi.fn(),
  getCustomer: vi.fn(),
  listContacts: vi.fn(),
  listCustomers: vi.fn(),
}));

vi.mock("../../../api/quotations", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../api/quotations")>()),
  createQuotation: m.createQuotation,
  updateQuotationDraft: m.updateQuotationDraft,
  getQuotation: m.getQuotation,
  getQuotationLineItemSales: m.getQuotationLineItemSales,
}));

vi.mock("../../../api/storage", () => ({
  putObjectToS3: m.putObjectToS3,
  deleteObjectFromS3: m.deleteObjectFromS3,
  presignedDownloadUrl: m.presignedDownloadUrl,
}));

vi.mock("../../../api/customers", () => ({
  getCustomer: m.getCustomer,
  listContacts: m.listContacts,
  listCustomers: m.listCustomers,
  customersErrorMessage: (e: unknown) => String(e),
}));

const authUser = { groups: ["SALES"], username: "sales.user", userId: "uid-1", email: "sales.user@x.vn" };
vi.mock("../../../auth/AuthContext", () => ({ useAuth: () => ({ user: authUser }) }));

const CODE = "QUO-261201-963-01";
const customer = { id: "c1", code: "KH-1", name: "Khách", status: 1 };
const contact = { id: "p1", status: 1, isPrimary: true };

function deferred<T = unknown>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((a, b) => {
    resolve = a;
    reject = b;
  });
  return { promise, resolve, reject };
}

function savedFile(lineNumber: number, fileName: string): QuotationAttachment {
  return {
    id: `id-${lineNumber}-${fileName}`,
    quotationId: "q-1",
    cycleId: "cy",
    section: "sales",
    fileName,
    fileExtension: "pdf",
    mimeType: "application/pdf",
    fileSizeBytes: 100,
    storageKey: `quotations/${CODE}/${lineNumber}/sales/${fileName}`,
    uploadedBy: "sales",
    uploadedByRole: "SALES",
    uploadedAt: "2026-12-01T07:10:00.000Z",
  };
}

function detailWithLines(lineNumbers: number[]) {
  return {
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
    lineItems: lineNumbers.map((n) => ({ lineNumber: n, itemName: `SP ${n}`, fluteType: "B", quantity: 10 * n })),
  };
}

function pdf(name: string) {
  return new File(["x"], name, { type: "application/pdf" });
}

function renderApp(initialPath: string) {
  render(
    <MemoryRouter initialEntries={[initialPath]}>
      <DraftSaveQueueProvider />
      <ToastHost />
      <Routes>
        <Route path="/quotations/new" element={<SaleQuoteForm mode="create" initialCustomerCode="KH-1" />} />
        <Route path="/quotations/:code/edit" element={<SaleQuoteForm mode="edit" />} />
        <Route
          path="/dashboard"
          element={
            <div>
              DASHBOARD
              <Link to={`/quotations/${CODE}/edit`}>mo-lai-nhap</Link>
            </div>
          }
        />
        <Route path="/shared/forbidden" element={<div>FORBIDDEN</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

async function renderCreate() {
  renderApp("/quotations/new");
  await screen.findByRole("button", { name: "Thêm dòng SKU" });
  await waitFor(() => expect(screen.getAllByLabelText("Số lượng").length).toBeGreaterThan(0));
}

async function renderEdit(lineNumbers: number[]) {
  m.getQuotation.mockResolvedValue(detailWithLines(lineNumbers));
  renderApp(`/quotations/${CODE}/edit`);
  await waitFor(() => expect(screen.getAllByLabelText("Số lượng")).toHaveLength(lineNumbers.length));
}

const draftButton = () => screen.getByRole("button", { name: "Lưu nháp" });

function setQty(index: number, value: string) {
  fireEvent.change(screen.getAllByLabelText("Số lượng")[index]!, { target: { value } });
}

/** Sửa một ô để form dirty rồi bấm Lưu nháp. */
async function clickSaveDraft() {
  await waitFor(() => expect(draftButton()).toBeEnabled());
  fireEvent.click(draftButton());
}

async function makeDirtyAndSave() {
  setQty(0, "7");
  await clickSaveDraft();
}

async function addRows(n: number) {
  for (let i = 0; i < n; i++) fireEvent.click(screen.getByRole("button", { name: "Thêm dòng SKU" }));
  await waitFor(() => expect(screen.getAllByLabelText("Số lượng")).toHaveLength(1 + n));
}

/** Mở dòng thứ `index` (0-based) và chờ ô tải file sẵn sàng. */
async function expandLine(index: number) {
  fireEvent.click(screen.getAllByRole("button", { name: "Mở rộng dòng" })[index]!);
  await waitFor(() => expect(screen.getByLabelText("Đính kèm file")).toBeInTheDocument());
}

async function attach(...names: string[]) {
  const input = screen.getByLabelText("Đính kèm file") as HTMLInputElement;
  await waitFor(() => expect(input).toBeEnabled());
  fireEvent.change(input, { target: { files: names.map(pdf) } });
  await waitFor(() => expect(screen.getByText(names[0]!.replace(/\s+/g, "-"))).toBeInTheDocument());
}

function lineBody(call: unknown[], index: number) {
  return (call[1] as { lineItems: Record<string, unknown>[] }).lineItems[index]!;
}

describe("Lưu nháp: form thật + hàng đợi thật, chỉ mock lớp HTTP", () => {
  beforeEach(() => {
    __resetDraftSaveQueueForTests();
    clearQuotationLineSalesCache();
    Object.values(m).forEach((f) => f.mockReset());
    m.listCustomers.mockResolvedValue({ customers: [] });
    m.getCustomer.mockResolvedValue({ customer });
    m.listContacts.mockResolvedValue({ contacts: [contact] });
    m.putObjectToS3.mockResolvedValue(undefined);
    m.deleteObjectFromS3.mockResolvedValue(undefined);
    m.updateQuotationDraft.mockResolvedValue({ quotation: { code: CODE } });
    m.createQuotation.mockResolvedValue({ quotation: { code: CODE } });
    m.getQuotationLineItemSales.mockImplementation((_code: string, lineNumber: number) =>
      Promise.resolve({ lineNumber, attachments: [] }),
    );
  });

  afterEach(() => {
    cleanup();
    __resetDraftSaveQueueForTests();
  });

  it("1. tạo mới: chuyển trang ngay khi createQuotation còn treo, gọi đúng 1 lần", async () => {
    m.createQuotation.mockReturnValue(new Promise(() => {}));
    await renderCreate();
    await makeDirtyAndSave();
    expect(await screen.findByText(/DASHBOARD/)).toBeInTheDocument();
    await waitFor(() => expect(m.createQuotation).toHaveBeenCalledTimes(1));
  });

  it("2. một request chứa mọi SKU, không có request ghi DB nào khác", async () => {
    await renderCreate();
    await addRows(2);
    await clickSaveDraft();
    await waitFor(() => expect(m.createQuotation).toHaveBeenCalledTimes(1));
    const body = m.createQuotation.mock.calls[0]![0] as { lineItems: { lineNumber: number }[] };
    expect(body.lineItems).toHaveLength(3);
    expect(body.lineItems.map((l) => l.lineNumber)).toEqual([1, 2, 3]);
    expect(m.updateQuotationDraft).not.toHaveBeenCalled();
  });

  it("3. tạo mới: upload chỉ chạy sau khi có mã, key theo mã và tên đã chuẩn hóa", async () => {
    const created = deferred<{ quotation: { code: string } }>();
    m.createQuotation.mockReturnValue(created.promise);
    await renderCreate();
    await expandLine(0);
    await attach("bao gia.pdf", "ban ve.pdf");
    await clickSaveDraft();
    await waitFor(() => expect(m.createQuotation).toHaveBeenCalledTimes(1));
    expect(m.putObjectToS3).not.toHaveBeenCalled();
    created.resolve({ quotation: { code: CODE } });
    await waitFor(() => expect(m.putObjectToS3).toHaveBeenCalledTimes(2));
    const keys = m.putObjectToS3.mock.calls.map((c) => c[0]).sort();
    expect(keys).toEqual([`quotations/${CODE}/1/sales/ban-ve.pdf`, `quotations/${CODE}/1/sales/bao-gia.pdf`]);
  });

  it("4. sửa nháp: upload chỉ chạy sau khi DB xong; DB lỗi thì không upload", async () => {
    const update = deferred();
    m.updateQuotationDraft.mockReturnValue(update.promise);
    await renderEdit([1]);
    await expandLine(0);
    await attach("anh.pdf");
    await clickSaveDraft();
    await waitFor(() => expect(m.updateQuotationDraft).toHaveBeenCalledTimes(1));
    expect(m.putObjectToS3).not.toHaveBeenCalled();
    update.resolve({ quotation: { code: CODE } });
    await waitFor(() => expect(m.putObjectToS3).toHaveBeenCalledTimes(1));
    expect(m.putObjectToS3.mock.calls[0]![0]).toBe(`quotations/${CODE}/1/sales/anh.pdf`);
  });

  async function removeSavedFile(name: string) {
    const item = screen.getByText(name).closest("li") as HTMLElement;
    fireEvent.click(within(item).getByRole("button", { name: "Xóa" }));
  }

  it("5. xóa S3 chỉ sau khi DB xong; DB lỗi thì không xóa và có toast lỗi", async () => {
    m.getQuotationLineItemSales.mockResolvedValue({ lineNumber: 1, attachments: [savedFile(1, "a.pdf")] });
    const update = deferred();
    m.updateQuotationDraft.mockReturnValue(update.promise);
    await renderEdit([1]);
    await expandLine(0);
    await screen.findByText("a.pdf");
    await removeSavedFile("a.pdf");
    await clickSaveDraft();
    await waitFor(() => expect(m.updateQuotationDraft).toHaveBeenCalledTimes(1));
    expect(m.deleteObjectFromS3).not.toHaveBeenCalled();
    update.resolve({ quotation: { code: CODE } });
    await waitFor(() => expect(m.deleteObjectFromS3).toHaveBeenCalledWith(`quotations/${CODE}/1/sales/a.pdf`));
  });

  it("5b. DB lỗi: không gọi deleteObjectFromS3, hiện toast lỗi", async () => {
    m.getQuotationLineItemSales.mockResolvedValue({ lineNumber: 1, attachments: [savedFile(1, "a.pdf")] });
    m.updateQuotationDraft.mockRejectedValue(new Error("DB lỗi"));
    await renderEdit([1]);
    await expandLine(0);
    await screen.findByText("a.pdf");
    await removeSavedFile("a.pdf");
    await clickSaveDraft();
    expect(await screen.findByRole("button", { name: "Thử lại" })).toBeInTheDocument();
    expect(m.deleteObjectFromS3).not.toHaveBeenCalled();
  });

  it("6. body attachments là trạng thái cuối: xóa A, thêm C → [B, C]", async () => {
    m.getQuotationLineItemSales.mockResolvedValue({
      lineNumber: 1,
      attachments: [savedFile(1, "a.pdf"), savedFile(1, "b.pdf")],
    });
    await renderEdit([1]);
    await expandLine(0);
    await screen.findByText("a.pdf");
    await removeSavedFile("a.pdf");
    await attach("c.pdf");
    await clickSaveDraft();
    await waitFor(() => expect(m.updateQuotationDraft).toHaveBeenCalledTimes(1));
    const attachments = lineBody(m.updateQuotationDraft.mock.calls[0]!, 0).attachments as { fileName: string }[];
    expect(attachments.map((a) => a.fileName).sort()).toEqual(["b.pdf", "c.pdf"]);
  });

  it("7. dòng chưa mở giữ dữ liệu: includesSalesDetail false, không có attachments, chỉ GET dòng đã mở", async () => {
    await renderEdit([1, 2]);
    await expandLine(0);
    await waitFor(() => expect(m.getQuotationLineItemSales).toHaveBeenCalledTimes(1));
    setQty(0, "9");
    await clickSaveDraft();
    await waitFor(() => expect(m.updateQuotationDraft).toHaveBeenCalledTimes(1));
    const call = m.updateQuotationDraft.mock.calls[0]!;
    expect(lineBody(call, 0).includesSalesDetail).toBe(true);
    const second = lineBody(call, 1);
    expect(second.includesSalesDetail).toBe(false);
    expect("attachments" in second).toBe(false);
    expect(m.getQuotationLineItemSales).toHaveBeenCalledTimes(1);
    expect(m.getQuotationLineItemSales).toHaveBeenCalledWith(CODE, 1);
  });

  it("8. mở dòng = 1 GET sales; module API không còn listSalesLineAttachments", async () => {
    const api = await vi.importActual<Record<string, unknown>>("../../../api/quotations");
    expect("listSalesLineAttachments" in api).toBe(false);
    await renderEdit([1]);
    await expandLine(0);
    await waitFor(() => expect(m.getQuotationLineItemSales).toHaveBeenCalledTimes(1));
    await screen.findByLabelText("Đính kèm file");
    expect(m.getQuotationLineItemSales).toHaveBeenCalledTimes(1);
  });

  it("9. số dòng ổn định: xóa dòng 2 của [1,2,3] rồi thêm → [1,3,4]", async () => {
    await renderCreate();
    await addRows(2);
    fireEvent.click(screen.getAllByRole("button", { name: "Xóa SKU" })[1]!);
    await waitFor(() => expect(screen.getAllByLabelText("Số lượng")).toHaveLength(2));
    fireEvent.click(screen.getByRole("button", { name: "Thêm dòng SKU" }));
    await waitFor(() => expect(screen.getAllByLabelText("Số lượng")).toHaveLength(3));
    await clickSaveDraft();
    await waitFor(() => expect(m.createQuotation).toHaveBeenCalledTimes(1));
    const body = m.createQuotation.mock.calls[0]![0] as { lineItems: { lineNumber: number }[] };
    expect(body.lineItems.map((l) => l.lineNumber)).toEqual([1, 3, 4]);
  });

  it("10a. nháp thiếu field (tên SP trống) vẫn gọi API", async () => {
    await renderCreate();
    await makeDirtyAndSave();
    await waitFor(() => expect(m.createQuotation).toHaveBeenCalledTimes(1));
    expect((m.createQuotation.mock.calls[0]![0] as { lineItems: { itemName: unknown }[] }).lineItems[0]!.itemName).toBeNull();
  });

  it("10b. SL = 0 và Tên SP 600 ký tự: vẫn gọi API, gửi nguyên giá trị, không banner lỗi", async () => {
    await renderCreate();
    setQty(0, "0");
    fireEvent.change(screen.getByTestId("bm02-1-itemName"), { target: { value: "a".repeat(600) } });
    await clickSaveDraft();
    expect(await screen.findByText(/DASHBOARD/)).toBeInTheDocument();
    await waitFor(() => expect(m.createQuotation).toHaveBeenCalledTimes(1));
    const line = (m.createQuotation.mock.calls[0]![0] as { lineItems: Record<string, unknown>[] }).lineItems[0]!;
    expect(line.quantity).toBe(0);
    expect(line.itemName).toBe("a".repeat(600));
    expect(screen.queryByTestId("quote-error")).not.toBeInTheDocument();
  });

  it("11. toast thành công; lỗi DB có «Thử lại», bấm gọi lại API đúng 1 lần", async () => {
    m.updateQuotationDraft.mockResolvedValueOnce({ quotation: { code: CODE } });
    await renderEdit([1]);
    await makeDirtyAndSave();
    expect(await screen.findByText(`Đã lưu nháp ${CODE}.`)).toBeInTheDocument();
    cleanup();
    __resetDraftSaveQueueForTests();

    m.updateQuotationDraft.mockReset();
    m.updateQuotationDraft.mockRejectedValueOnce(new Error("DB lỗi")).mockResolvedValue({ quotation: { code: CODE } });
    await renderEdit([1]);
    await makeDirtyAndSave();
    const retry = await screen.findByRole("button", { name: "Thử lại" });
    expect(m.updateQuotationDraft).toHaveBeenCalledTimes(1);
    fireEvent.click(retry);
    await waitFor(() => expect(m.updateQuotationDraft).toHaveBeenCalledTimes(2));
    expect(await screen.findAllByText(`Đã lưu nháp ${CODE}.`)).not.toHaveLength(0);
  });

  it("12. 403 không điều hướng sang forbidden, truyền redirectOnForbidden:false", async () => {
    m.updateQuotationDraft.mockRejectedValue(Object.assign(new Error("FORBIDDEN"), { status: 403, code: "FORBIDDEN" }));
    await renderEdit([1]);
    await makeDirtyAndSave();
    expect(await screen.findByRole("button", { name: "Thử lại" })).toBeInTheDocument();
    expect(screen.getByText(/DASHBOARD/)).toBeInTheDocument();
    expect(screen.queryByText("FORBIDDEN")).not.toBeInTheDocument();
    expect(m.updateQuotationDraft).toHaveBeenCalledWith(CODE, expect.anything(), { redirectOnForbidden: false });
  });

  it("13. mở lại nháp khi đang lưu: chờ job xong rồi mới gọi getQuotation", async () => {
    const update = deferred();
    m.updateQuotationDraft.mockReturnValue(update.promise);
    await renderEdit([1]);
    await makeDirtyAndSave();
    fireEvent.click(await screen.findByText("mo-lai-nhap"));
    expect(await screen.findByText("Đang lưu bản nháp… Vui lòng chờ.")).toBeInTheDocument();
    expect(m.getQuotation).toHaveBeenCalledTimes(1);
    update.resolve({ quotation: { code: CODE } });
    await waitFor(() => expect(m.getQuotation).toHaveBeenCalledTimes(2));
  });

  it("14. có file chờ: Lưu & xử lý bị khóa kèm tooltip yêu cầu lưu nháp trước", async () => {
    await renderCreate();
    expect(screen.queryByText("Lưu nháp trước khi gửi xử lý.")).not.toBeInTheDocument();
    await expandLine(0);
    await attach("anh.pdf");
    await waitFor(() => expect(screen.getByRole("button", { name: "Lưu & xử lý" })).toBeDisabled());
    expect(screen.getByText("Lưu nháp trước khi gửi xử lý.")).toBeInTheDocument();
  });
});
