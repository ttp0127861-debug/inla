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
  submitQuotation: vi.fn(),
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
  submitQuotation: m.submitQuotation,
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
const auth = vi.hoisted(() => ({ user: null as unknown }));
vi.mock("../../../auth/AuthContext", () => ({ useAuth: () => ({ user: auth.user }) }));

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

function appTree(initialPath: string) {
  return (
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
        <Route path="/shared/not-found" element={<div>NOTFOUND</div>} />
      </Routes>
    </MemoryRouter>
  );
}

function renderApp(initialPath: string) {
  return render(appTree(initialPath));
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
    auth.user = authUser;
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

  it("8b. «Lưu & xử lý» lỗi submit, không tệp: mở lại form thì GET mới và hiện giá trị mới", async () => {
    const sales = (deliveryLocation: string) => ({
      lineNumber: 1,
      attachments: [],
      deliveryLocation,
    });
    m.getQuotationLineItemSales.mockResolvedValue(sales("Kho cũ"));
    m.submitQuotation.mockRejectedValue(new Error("submit lỗi"));
    await renderEdit([1]);
    await expandLine(0);
    await screen.findByDisplayValue("Kho cũ");
    // Điền đủ trường bắt buộc để nút gửi bật.
    const values = {
      productionVolume: "5000",
      outerLengthMm: "320",
      outerWidthMm: "220",
      outerHeightMm: "170",
      unitsPerBundle: "50",
      layerCount: "3",
      boxStyle: "Thùng A1",
      paperLayer1: "Mặt Kraft 150 gsm",
      paperLayer2: "Sóng B 115 gsm",
      paperLayer3: "Lót Test 135 gsm",
      burst: "10",
      compression: "5",
      productWeightG: "250",
      outerCoating: "Không",
      outerCoatingTc: "Không",
      deliveryLocation: "Kho mới",
    };
    for (const [id, value] of Object.entries(values)) {
      fireEvent.change(screen.getByTestId(`bm02-1-${id}`), { target: { value } });
    }
    const submit = screen.getByRole("button", { name: "Lưu & xử lý" });
    await waitFor(() => expect(submit).toBeEnabled());
    fireEvent.click(submit);
    await waitFor(() => expect(m.submitQuotation).toHaveBeenCalledTimes(1));
    expect(m.putObjectToS3).not.toHaveBeenCalled();

    cleanup();
    m.getQuotationLineItemSales.mockClear();
    m.getQuotationLineItemSales.mockResolvedValue(sales("Kho mới"));
    await renderEdit([1]);
    await expandLine(0);
    expect(await screen.findByDisplayValue("Kho mới")).toBeInTheDocument();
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

  it("A4 dòng không có file: 1 POST, không upload S3 nào", async () => {
    await renderCreate();
    await makeDirtyAndSave();
    await waitFor(() => expect(m.createQuotation).toHaveBeenCalledTimes(1));
    await screen.findByText(`Đã lưu nháp ${CODE}.`);
    expect(m.putObjectToS3).not.toHaveBeenCalled();
    expect(m.deleteObjectFromS3).not.toHaveBeenCalled();
  });

  it("A10 bỏ file đã chọn trước khi lưu rồi Hủy: không gọi API, không upload, rời form", async () => {
    await renderCreate();
    await expandLine(0);
    await attach("a10.pdf");
    const item = screen.getByText("a10.pdf").closest("li") as HTMLElement;
    fireEvent.click(within(item).getByRole("button", { name: "Xóa" }));
    expect(screen.queryByText("a10.pdf")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("link", { name: "Hủy" }));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Thêm dòng SKU" })).not.toBeInTheDocument());
    expect(m.createQuotation).not.toHaveBeenCalled();
    expect(m.putObjectToS3).not.toHaveBeenCalled();
  });

  it("B5b chọn file trùng tên file đã lưu khi chưa xóa: hiện «Thay thế tệp đã lưu», ghi đè cùng key, không xóa S3", async () => {
    m.getQuotationLineItemSales.mockResolvedValue({ lineNumber: 1, attachments: [savedFile(1, "a.pdf")] });
    await renderEdit([1]);
    await expandLine(0);
    await screen.findByText("a.pdf");
    await attach("a.pdf");
    expect(screen.getByText("Thay thế tệp đã lưu")).toBeInTheDocument();
    await clickSaveDraft();
    await waitFor(() => expect(m.putObjectToS3).toHaveBeenCalledTimes(1));
    expect(m.putObjectToS3.mock.calls[0]![0]).toBe(`quotations/${CODE}/1/sales/a.pdf`);
    expect(m.deleteObjectFromS3).not.toHaveBeenCalled();
  });

  it("B9 còn job lưu đang chạy: đóng tab bị hỏi xác nhận (beforeunload); hết job thì không hỏi (B9b)", async () => {
    const update = deferred();
    m.updateQuotationDraft.mockReturnValue(update.promise);
    await renderEdit([1]);
    const idle = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(idle);
    expect(idle.defaultPrevented, "B9b không có job: không hỏi").toBe(false);
    await makeDirtyAndSave();
    await waitFor(() => expect(m.updateQuotationDraft).toHaveBeenCalledTimes(1));
    const busy = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(busy);
    expect(busy.defaultPrevented, "B9 đang lưu: hỏi").toBe(true);
    update.resolve({ quotation: { code: CODE } });
    await screen.findByText(`Đã lưu nháp ${CODE}.`);
    const done = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(done);
    expect(done.defaultPrevented, "job xong: không hỏi").toBe(false);
  });

  it("C9 sửa nháp mất mạng: toast có «Thử lại» và «Mở nháp»; Thử lại thì PUT lại và lưu được", async () => {
    m.updateQuotationDraft.mockRejectedValueOnce(new TypeError("Failed to fetch")).mockResolvedValue({ quotation: { code: CODE } });
    await renderEdit([1]);
    await makeDirtyAndSave();
    const retry = await screen.findByRole("button", { name: "Thử lại" });
    expect(screen.getByRole("button", { name: "Mở nháp" })).toBeInTheDocument();
    fireEvent.click(retry);
    await waitFor(() => expect(m.updateQuotationDraft).toHaveBeenCalledTimes(2));
    expect(await screen.findAllByText(`Đã lưu nháp ${CODE}.`)).not.toHaveLength(0);
  });

  it("C9b sửa nháp mất mạng: «Mở nháp» trên toast lỗi về form sửa của đúng nháp", async () => {
    m.updateQuotationDraft.mockRejectedValue(new TypeError("Failed to fetch"));
    await renderEdit([1]);
    await makeDirtyAndSave();
    await screen.findByRole("button", { name: "Thử lại" });
    const getsBefore = m.getQuotation.mock.calls.length;
    fireEvent.click(screen.getByRole("button", { name: "Mở nháp" }));
    await waitFor(() => expect(m.getQuotation.mock.calls.length).toBeGreaterThan(getsBefore));
    expect(m.getQuotation).toHaveBeenLastCalledWith(CODE);
  });

  it("I3 tạo mới lỗi server 500: toast «Thử lại» và không có «Mở nháp» (chưa có mã); Thử lại tạo đúng 1 nháp", async () => {
    m.createQuotation.mockRejectedValueOnce(new Error("boom")).mockResolvedValue({ quotation: { code: CODE } });
    await renderCreate();
    await makeDirtyAndSave();
    const retry = await screen.findByRole("button", { name: "Thử lại" });
    expect(screen.queryByRole("button", { name: "Mở nháp" })).not.toBeInTheDocument();
    fireEvent.click(retry);
    await waitFor(() => expect(m.createQuotation).toHaveBeenCalledTimes(2));
    expect(await screen.findAllByText(`Đã lưu nháp ${CODE}.`)).not.toHaveLength(0);
  });

  it("I5 thay ảnh mà xóa object cũ lỗi: vẫn báo lưu thành công, không có «Thử lại»", async () => {
    m.getQuotationLineItemSales.mockResolvedValue({ lineNumber: 1, attachments: [savedFile(1, "a.pdf")] });
    m.deleteObjectFromS3.mockRejectedValue(new Error("presign delete 500"));
    await renderEdit([1]);
    await expandLine(0);
    await screen.findByText("a.pdf");
    await removeSavedFile("a.pdf");
    await attach("b.pdf");
    await clickSaveDraft();
    expect(await screen.findAllByText(`Đã lưu nháp ${CODE}.`)).not.toHaveLength(0);
    expect(m.deleteObjectFromS3).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("button", { name: "Thử lại" })).not.toBeInTheDocument();
  });

  it("I6 sửa nháp đã bị xóa ở nơi khác (PUT 404): toast lỗi, Thử lại vẫn 404, không tạo nháp thay thế", async () => {
    m.updateQuotationDraft.mockRejectedValue(Object.assign(new Error("Không tìm thấy"), { status: 404, code: "NOT_FOUND" }));
    await renderEdit([1]);
    await makeDirtyAndSave();
    const retry = await screen.findByRole("button", { name: "Thử lại" });
    expect(screen.queryByText("NOTFOUND")).not.toBeInTheDocument();
    fireEvent.click(retry);
    await waitFor(() => expect(m.updateQuotationDraft).toHaveBeenCalledTimes(2));
    expect(m.createQuotation).not.toHaveBeenCalled();
  });

  it("I7 mở màn sửa với mã không tồn tại (GET 404): sang trang không tìm thấy, không có nút Lưu nháp", async () => {
    m.getQuotation.mockRejectedValue(Object.assign(new Error("Không tìm thấy"), { status: 404, code: "NOT_FOUND" }));
    renderApp(`/quotations/${CODE}/edit`);
    expect(await screen.findByText("NOTFOUND")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Lưu nháp" })).not.toBeInTheDocument();
  });

  it("14. có file chờ: không còn tooltip yêu cầu lưu nháp trước (mở nút xem validation.integration B10)", async () => {
    await renderCreate();
    expect(screen.queryByText("Lưu nháp trước khi gửi xử lý.")).not.toBeInTheDocument();
    await expandLine(0);
    await attach("anh.pdf");
    // Form trống nên nút vẫn khóa vì thiếu dữ liệu, nhưng không còn vì file chờ (tooltip «Lưu nháp trước…» đã bỏ).
    expect(screen.queryByText("Lưu nháp trước khi gửi xử lý.")).not.toBeInTheDocument();
  });

  const beforeUnloadBlocked = () => {
    const event = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(event);
    return event.defaultPrevented;
  };

  it("job lỗi: vẫn chặn đóng tab; «Đóng» hỏi xác nhận, chỉ «Bỏ dữ liệu» mới bỏ", async () => {
    m.createQuotation.mockRejectedValue(new Error("POST lỗi"));
    await renderCreate();
    await makeDirtyAndSave();
    await screen.findByRole("button", { name: "Thử lại" });
    expect(beforeUnloadBlocked()).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Đóng" }));
    fireEvent.click(screen.getByRole("button", { name: "Giữ lại" }));
    expect(screen.getByRole("button", { name: "Thử lại" })).toBeInTheDocument();
    expect(beforeUnloadBlocked()).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Đóng" }));
    fireEvent.click(screen.getByRole("button", { name: "Bỏ dữ liệu" }));
    expect(screen.queryByRole("button", { name: "Thử lại" })).not.toBeInTheDocument();
    expect(beforeUnloadBlocked()).toBe(false);
  });

  it("job tạo mới lỗi: «Sửa lại» nạp lại dữ liệu và tệp; lưu lại dùng cùng clientRequestId và bỏ job cũ", async () => {
    m.createQuotation.mockRejectedValueOnce(new Error("POST lỗi"));
    await renderCreate();
    setQty(0, "7");
    await expandLine(0);
    await attach("a.pdf");
    await clickSaveDraft();
    fireEvent.click(await screen.findByRole("button", { name: "Sửa lại" }));
    await waitFor(() => expect(screen.getByLabelText("Số lượng")).toHaveValue("7"));
    await waitFor(() => expect(draftButton()).toBeEnabled());
    expect(beforeUnloadBlocked()).toBe(true);
    setQty(0, "8");
    await clickSaveDraft();
    await screen.findByText(`Đã lưu nháp ${CODE}.`);
    const [first, second] = m.createQuotation.mock.calls.map((c) => c[0]);
    expect(second.clientRequestId).toBe(first.clientRequestId);
    expect(lineBody(m.updateQuotationDraft.mock.calls[0]!, 0).quantity).toBe(8);
    expect(m.putObjectToS3).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("button", { name: "Thử lại" })).not.toBeInTheDocument();
    expect(beforeUnloadBlocked()).toBe(false);
  });

  it("job sửa nháp lỗi: «Sửa lại» giữ dữ liệu đã nhập, không bị bản trên server ghi đè", async () => {
    m.updateQuotationDraft.mockRejectedValueOnce(new Error("400"));
    await renderEdit([1]);
    await makeDirtyAndSave();
    fireEvent.click(await screen.findByRole("button", { name: "Sửa lại" }));
    await waitFor(() => expect(screen.getByLabelText("Số lượng")).toHaveValue("7"));
    await clickSaveDraft();
    await screen.findByText(`Đã lưu nháp ${CODE}.`);
    expect(lineBody(m.updateQuotationDraft.mock.calls[1]!, 0).quantity).toBe(7);
    expect(beforeUnloadBlocked()).toBe(false);
  });

  it("job sửa lỗi, «Mở nháp», lưu thành công: không còn cách nào PUT lại body cũ", async () => {
    m.updateQuotationDraft.mockRejectedValueOnce(new Error("DB lỗi"));
    await renderEdit([1]);
    await makeDirtyAndSave();
    fireEvent.click(await screen.findByRole("button", { name: "Mở nháp" }));
    await waitFor(() => expect(screen.getByLabelText("Số lượng")).toHaveValue("10"));
    setQty(0, "9");
    await clickSaveDraft();
    await screen.findByText(`Đã lưu nháp ${CODE}.`);
    expect(screen.queryByRole("button", { name: "Thử lại" })).not.toBeInTheDocument();
    expect(beforeUnloadBlocked()).toBe(false);
    expect(m.updateQuotationDraft).toHaveBeenCalledTimes(2);
  });

  /** Điền đủ trường bắt buộc của dòng 1 rồi bấm «Lưu & xử lý». */
  async function fillAndSubmit() {
    const values = {
      productionVolume: "5000",
      outerLengthMm: "320",
      outerWidthMm: "220",
      outerHeightMm: "170",
      unitsPerBundle: "50",
      layerCount: "3",
      boxStyle: "Thùng A1",
      paperLayer1: "Mặt Kraft 150 gsm",
      paperLayer2: "Sóng B 115 gsm",
      paperLayer3: "Lót Test 135 gsm",
      burst: "10",
      compression: "5",
      productWeightG: "250",
      outerCoating: "Không",
      outerCoatingTc: "Không",
      deliveryLocation: "Kho",
    };
    for (const [id, value] of Object.entries(values)) {
      fireEvent.change(screen.getByTestId(`bm02-1-${id}`), { target: { value } });
    }
    const submit = screen.getByRole("button", { name: "Lưu & xử lý" });
    await waitFor(() => expect(submit).toBeEnabled());
    fireEvent.click(submit);
  }

  /** Màn tạo mới: điền cả các trường mà màn sửa đã có sẵn từ server. */
  async function fillAndSubmitNew() {
    setQty(0, "10");
    fireEvent.change(screen.getByTestId("bm02-1-itemName"), { target: { value: "SP 1" } });
    fireEvent.change(screen.getByTestId("bm02-1-fluteType"), { target: { value: "B" } });
    await fillAndSubmit();
  }

  /** Job sửa nháp lỗi → «Sửa lại» → form đã nạp dữ liệu. */
  async function restoreFailedEdit(fileName?: string) {
    m.updateQuotationDraft.mockRejectedValueOnce(new Error("DB lỗi"));
    await renderEdit([1]);
    await expandLine(0);
    if (fileName) await attach(fileName);
    await makeDirtyAndSave();
    fireEvent.click(await screen.findByRole("button", { name: "Sửa lại" }));
    await waitFor(() => expect(screen.getByLabelText("Số lượng")).toHaveValue("7"));
    if (!screen.queryByTestId("bm02-1-unitsPerBundle")) await expandLine(0);
  }

  it("tạo mới: «Lưu & xử lý» đã tạo nháp mà submit lỗi, «Lưu nháp» sửa đúng nháp đó", async () => {
    m.submitQuotation.mockRejectedValue(new Error("submit lỗi"));
    await renderCreate();
    await expandLine(0);
    await attach("a.pdf");
    await fillAndSubmitNew();
    expect(await screen.findByTestId("quote-error")).toBeInTheDocument();
    m.putObjectToS3.mockClear();
    await clickSaveDraft();
    expect(await screen.findByText(`Đã lưu nháp ${CODE}.`)).toBeInTheDocument();
    expect(m.createQuotation).toHaveBeenCalledTimes(1);
    expect(m.updateQuotationDraft).toHaveBeenCalledTimes(1);
    expect(m.updateQuotationDraft.mock.calls[0]![0]).toBe(CODE);
    expect(m.putObjectToS3.mock.calls.map((c) => c[0])).toEqual([`quotations/${CODE}/1/sales/a.pdf`]);
  });

  it("tạo mới: «Lưu & xử lý» mất phản hồi POST, «Lưu nháp» dùng cùng clientRequestId rồi PUT", async () => {
    m.createQuotation.mockRejectedValueOnce(new Error("mất phản hồi"));
    await renderCreate();
    await expandLine(0);
    await fillAndSubmitNew();
    expect(await screen.findByTestId("quote-error")).toBeInTheDocument();
    await clickSaveDraft();
    expect(await screen.findByText(`Đã lưu nháp ${CODE}.`)).toBeInTheDocument();
    expect(m.createQuotation).toHaveBeenCalledTimes(2);
    const ids = m.createQuotation.mock.calls.map((c) => (c[0] as { clientRequestId: string }).clientRequestId);
    expect(ids[0]).toBeTruthy();
    expect(ids[1]).toBe(ids[0]);
    expect(m.updateQuotationDraft).toHaveBeenCalledTimes(1);
  });

  it("«Sửa lại» rồi «Lưu & xử lý» PUT xong mà submit lỗi: bỏ job cũ, hết «Thử lại»", async () => {
    m.submitQuotation.mockRejectedValue(new Error("submit lỗi"));
    await restoreFailedEdit();
    await fillAndSubmit();
    expect(await screen.findByTestId("quote-error")).toBeInTheDocument();
    expect(m.submitQuotation).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("button", { name: "Thử lại" })).not.toBeInTheDocument();
    expect(beforeUnloadBlocked()).toBe(false);
  });

  it("«Sửa lại» rồi «Lưu & xử lý» tải tệp lỗi: bỏ job cũ, form vẫn chặn đóng tab", async () => {
    m.putObjectToS3.mockRejectedValue(new Error("S3"));
    await restoreFailedEdit("a.pdf");
    await fillAndSubmit();
    expect(await screen.findByText(/Không tải lên được tệp: a.pdf/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Thử lại" })).not.toBeInTheDocument();
    await waitFor(() => expect(beforeUnloadBlocked()).toBe(true));
  });

  it("submit mất phản hồi rồi bấm lại gặp 409: rời form, không còn job cũ", async () => {
    const { QuotationsApiError } = await import("../../../api/quotations");
    const conflict = Object.assign(Object.create(QuotationsApiError.prototype) as Error, { status: 409 });
    m.submitQuotation.mockRejectedValueOnce(new Error("mất mạng")).mockRejectedValue(conflict);
    await restoreFailedEdit();
    await fillAndSubmit();
    expect(await screen.findByTestId("quote-error")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole("button", { name: "Lưu & xử lý" })).toBeEnabled());
    const draft = detailWithLines([1]);
    m.getQuotation.mockResolvedValue({ ...draft, quotation: { ...draft.quotation, workflowStatus: "qa_rnd_review" } });
    fireEvent.click(screen.getByRole("button", { name: "Lưu & xử lý" }));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Lưu & xử lý" })).not.toBeInTheDocument());
    expect(screen.queryByRole("button", { name: "Thử lại" })).not.toBeInTheDocument();
    expect(beforeUnloadBlocked()).toBe(false);
  });

  it("job lỗi của A, đổi sang B: không còn toast, ?restore mở form trống", async () => {
    m.createQuotation.mockRejectedValue(new Error("DB lỗi"));
    const view = renderApp("/quotations/new");
    await screen.findByRole("button", { name: "Thêm dòng SKU" });
    await waitFor(() => expect(screen.getAllByLabelText("Số lượng").length).toBeGreaterThan(0));
    setQty(0, "7");
    await clickSaveDraft();
    await screen.findByRole("button", { name: "Sửa lại" });
    const jobId = (m.createQuotation.mock.calls[0]![0] as { clientRequestId: string }).clientRequestId;

    auth.user = { ...authUser, username: "sales.other", userId: "uid-2" };
    view.rerender(appTree("/quotations/new"));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Sửa lại" })).not.toBeInTheDocument());
    expect(screen.queryByRole("button", { name: "Thử lại" })).not.toBeInTheDocument();

    cleanup();
    renderApp(`/quotations/new?restore=${jobId}`);
    await screen.findByRole("button", { name: "Thêm dòng SKU" });
    expect(screen.queryByDisplayValue("7")).not.toBeInTheDocument();
  });
});
