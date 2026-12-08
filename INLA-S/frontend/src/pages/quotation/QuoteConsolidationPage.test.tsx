import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { QuotationDetailResponse } from "../../api/quotations";

const state = vi.hoisted(() => ({
  groups: ["EXECUTOR"] as string[],
  detail: {} as unknown,
  save: vi.fn(),
  getLine: vi.fn(),
  complete: vi.fn(),
  getDetail: vi.fn(),
  applyDetail: vi.fn(),
  upload: vi.fn(),
  remove: vi.fn(),
}));

vi.mock("../../api/quotations", async (original) => ({
  ...(await original<typeof import("../../api/quotations")>()),
  saveQuotationExecutor: state.save,
  getQuotationLineItemExecutor: state.getLine,
  completeTask: state.complete,
  getQuotation: state.getDetail,
  uploadAttachmentFile: state.upload,
  deleteAttachment: state.remove,
}));
vi.mock("../../auth/AuthContext", () => ({
  useAuth: () => ({
    status: "authenticated",
    user: { email: "a@b.vn", username: "a@b.vn", name: "A", initials: "A", groups: state.groups, role: state.groups[0], level: "" },
  }),
}));
vi.mock("./quotationContext", async (original) => ({
  ...(await original<typeof import("./quotationContext")>()),
  useQuotationContext: () => ({ code: "QUO-261201-963-001", applyDetail: state.applyDetail, reload: async () => undefined }),
  useQuotationDetail: () => state.detail,
  useQuotationDetailWhenReady: () => state.detail,
}));

import { mapQuotationDetailResponse } from "../../lib/quotationMappers";
import { QuoteConsolidationPage } from "./QuotePages";

type LineSeed = { lineNumber: number; unitPrice?: number | null; rejected?: boolean; rejectionReason?: string | null };

function detail(lines: LineSeed[] = [{ lineNumber: 1, unitPrice: 12 }, { lineNumber: 2 }], taskStatus = "in_progress"): QuotationDetailResponse {
  return {
    quotation: {
      code: "QUO-261201-963-001",
      workflowStatus: "executor_consolidation",
      salesOwnerUsername: "s@b.vn",
      businessOutcome: "not_updated",
      createdAt: "2026-12-01T00:00:00Z",
    },
    executorConsolidation: { vatRate: 8, paymentTerms: "Net 30" },
    lineItems: lines.map((l) => ({
      lineNumber: l.lineNumber,
      itemName: `Thùng ${l.lineNumber}`,
      fluteType: "B",
      quantity: 100,
      unitPrice: l.unitPrice ?? null,
      rejected: l.rejected ?? false,
      rejectionReason: l.rejectionReason ?? null,
      printingPlateCost: l.lineNumber === 1 ? 1500000 : null,
      dieCost: l.lineNumber === 1 ? 800000 : null,
    })),
    tasks: [{ taskType: "executor_consolidation", taskStatus }],
  } as unknown as QuotationDetailResponse;
}

function lineRow(lineNumber: number, extra: Record<string, unknown> = {}) {
  return {
    lineNumber,
    unitPrice: null,
    lineRemark: null,
    rejected: false,
    rejectionReason: null,
    printingPlateCost: 1500000,
    dieCost: 250000,
    ...extra,
  };
}

function renderPage() {
  return render(
    <MemoryRouter initialEntries={["/quotations/QUO-261201-963-001/consolidation"]}>
      <Routes>
        <Route path="/quotations/:code/consolidation" element={<QuoteConsolidationPage />} />
        <Route path="/quotations" element={<p data-testid="quote-list-page">Danh sách</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

const saveButton = () => screen.getByTestId("executor-save") as HTMLButtonElement;
const completeButton = () => screen.queryByTestId("executor-complete") as HTMLButtonElement | null;

async function openLine(n: number) {
  fireEvent.click(screen.getByRole("button", { name: `Mở rộng dòng ${n}` }));
  await waitFor(() => expect(state.getLine).toHaveBeenCalledWith("QUO-261201-963-001", n));
}

function input(testId: string): HTMLInputElement | HTMLTextAreaElement {
  return screen.getByTestId(testId) as HTMLInputElement;
}

describe("QUO-08 form Tổng hợp của EXECUTOR", () => {
  afterEach(cleanup);

  beforeEach(() => {
    state.groups = ["EXECUTOR"];
    state.detail = detail();
    for (const fn of [state.save, state.getLine, state.complete, state.getDetail, state.applyDetail, state.upload, state.remove]) {
      fn.mockReset();
    }
    state.getLine.mockImplementation(async (_code: string, n: number) => lineRow(n, n === 1 ? { unitPrice: 12 } : {}));
    state.getDetail.mockResolvedValue(detail());
    state.complete.mockResolvedValue(detail());
  });

  it("chi phí bản in / khuôn bế hiện trên hàng SKU khi mở tab, không GET SKU nào", () => {
    renderPage();
    expect(state.getLine).not.toHaveBeenCalled();
    expect(screen.getByRole("columnheader", { name: "Chi phí bản in (VNĐ)" })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Chi phí khuôn bế (VNĐ)" })).toBeInTheDocument();
    expect(screen.getByTestId("executor-plate-cost-1")).toHaveTextContent("1.500.000");
    expect(screen.getByTestId("executor-die-cost-1")).toHaveTextContent("800.000");
    expect(screen.getByTestId("executor-plate-cost-2")).toHaveTextContent("—");
    expect(screen.getByTestId("executor-die-cost-2")).toHaveTextContent("—");
  });

  it("mở dòng: GET dòng đó, chi phí trên hàng lấy bản vừa GET; phần mở rộng không lặp lại chi phí", async () => {
    renderPage();
    await openLine(2);
    expect(state.getLine).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.getByTestId("executor-plate-cost-2")).toHaveTextContent("1.500.000"));
    expect(screen.getByTestId("executor-die-cost-2")).toHaveTextContent("250.000");
    expect(screen.getByTestId("executor-line-form-2")).not.toHaveTextContent("Chi phí");
  });

  it("thu gọn rồi mở lại dòng đã tải: không GET lại; dòng khác GET riêng một lần", async () => {
    renderPage();
    await openLine(1);
    fireEvent.click(screen.getByRole("button", { name: "Thu gọn dòng 1" }));
    fireEvent.click(screen.getByRole("button", { name: "Mở rộng dòng 1" }));
    await screen.findByTestId("executor-line-form-1");
    await openLine(2);
    expect(state.getLine.mock.calls).toEqual([
      ["QUO-261201-963-001", 1],
      ["QUO-261201-963-001", 2],
    ]);
  });

  it("tệp EXECUTOR theo SKU: hiện tệp đã có (n/3), tải lên gửi section executor_consolidation rồi đọc lại SKU, xóa tệp", async () => {
    const file = (name: string) => ({
      id: `2:executor_consolidation:${name}`,
      fileName: name,
      section: "executor_consolidation",
      lineNumber: 2,
      uploadedBy: "a@b.vn",
      uploadedAt: "2026-12-08T00:00:00Z",
    });
    state.getLine.mockImplementation(async (_code: string, n: number) => lineRow(n, { attachments: [file("bao-gia.pdf")] }));
    renderPage();
    await openLine(2);
    const block = await screen.findByTestId("executor-attachments-2");
    // Không còn dòng tiêu đề «Tệp đính kèm EXECUTOR (n/3)».
    expect(block).not.toHaveTextContent("Tệp đính kèm EXECUTOR");
    expect(block).not.toHaveTextContent("(1/3)");
    expect(block).toHaveTextContent("bao-gia.pdf");
    expect(block).toHaveTextContent("Tối đa 3 files");

    state.getLine.mockImplementation(async (_code: string, n: number) =>
      lineRow(n, { attachments: [file("bao-gia.pdf"), file("ban-ve.pdf")] }),
    );
    state.upload.mockResolvedValue(undefined);
    const picked = new File(["x"], "ban-ve.pdf", { type: "application/pdf" });
    fireEvent.change(block.querySelector('input[type="file"]') as HTMLInputElement, { target: { files: [picked] } });
    await waitFor(() => expect(state.upload).toHaveBeenCalledWith("QUO-261201-963-001", picked, "executor_consolidation", 2));
    await waitFor(() => expect(screen.getAllByTestId("executor-file-2")).toHaveLength(2));

    state.remove.mockResolvedValue({ ok: true });
    state.getLine.mockImplementation(async (_code: string, n: number) => lineRow(n, { attachments: [file("ban-ve.pdf")] }));
    fireEvent.click(screen.getAllByTestId("executor-file-delete-2")[0]);
    await waitFor(() => expect(state.remove).toHaveBeenCalledWith("QUO-261201-963-001", "2:executor_consolidation:bao-gia.pdf"));
    await waitFor(() => expect(screen.getAllByTestId("executor-file-2")).toHaveLength(1));
  });

  it("tệp EXECUTOR: role khác EXECUTOR chỉ xem tệp, không có nút Xóa", async () => {
    state.groups = ["SALES"];
    state.getLine.mockImplementation(async (_code: string, n: number) =>
      lineRow(n, {
        attachments: [
          { id: "1:executor_consolidation:a.pdf", fileName: "a.pdf", section: "executor_consolidation", lineNumber: 1, uploadedBy: "e@b.vn", uploadedAt: "2026-12-08T00:00:00Z" },
        ],
      }),
    );
    renderPage();
    await openLine(1);
    expect(await screen.findByTestId("executor-attachments-1")).toHaveTextContent("a.pdf");
    expect(screen.queryByTestId("executor-file-delete-1")).toBeNull();
  });

  it("ô Price (VNĐ) chỉ nhận chữ số: gõ / dán chữ, «e», dấu chấm, khoảng trắng đều bị bỏ", async () => {
    renderPage();
    await openLine(2);
    const price = input("executor-unit-price-2");
    expect(price.type).toBe("text");
    expect(price.inputMode).toBe("numeric");
    fireEvent.change(price, { target: { value: "e" } });
    expect(price.value).toBe("");
    fireEvent.change(price, { target: { value: "abc" } });
    expect(price.value).toBe("");
    fireEvent.change(price, { target: { value: "1e5" } });
    expect(price.value).toBe("15");
    fireEvent.change(price, { target: { value: "1.500.000 VNĐ" } });
    expect(price.value).toBe("1500000");
    fireEvent.change(price, { target: { value: "-12,5" } });
    expect(price.value).toBe("125");
  });

  it("Lưu chỉ bật khi form khác bản đã lưu, không kiểm luật, chỉ gửi SKU đã sửa", async () => {
    renderPage();
    expect(saveButton().disabled).toBe(true);
    await openLine(2);
    fireEvent.change(input("executor-unit-price-2"), { target: { value: "0" } });
    expect(saveButton().disabled).toBe(false);
    state.save.mockResolvedValue({
      consolidation: { vatRate: 8, paymentTerms: "Net 30" },
      lineItems: [lineRow(2, { unitPrice: 0 })],
    });
    fireEvent.click(saveButton());
    await waitFor(() => expect(state.save).toHaveBeenCalledTimes(1));
    // Lưu = 1 PUT + 1 GET chi tiết để đồng bộ trang; không GET lại SKU.
    await waitFor(() => expect(state.getDetail).toHaveBeenCalledTimes(1));
    expect(state.getLine).toHaveBeenCalledTimes(1);
    expect(state.save.mock.calls[0][1]).toEqual({
      vatRate: 8,
      paymentTerms: "Net 30",
      deliveryTerms: null,
      consolidationNote: null,
      lineItems: [
        { lineNumber: 1, includesExecutorDetail: false },
        { lineNumber: 2, includesExecutorDetail: true, unitPrice: 0, lineRemark: null, rejected: false, rejectionReason: null },
      ],
    });
    await waitFor(() => expect(state.applyDetail).toHaveBeenCalled());
  });

  it("Hoàn thành hiện khi task in_progress nhưng tắt khi form chưa hợp lệ, kèm danh sách lỗi", () => {
    renderPage();
    expect(completeButton()).not.toBeNull();
    expect(completeButton()!.disabled).toBe(true);
    expect(completeButton()!.disabled).toBe(true);
    // Không còn danh sách «Chưa hoàn thành được» dưới form.
    expect(screen.queryByTestId("executor-complete-hint")).toBeNull();
    expect(screen.queryByText(/Chưa hoàn thành được/)).toBeNull();
  });

  it("đơn giá 0 không hợp lệ khi Hoàn thành", async () => {
    renderPage();
    await openLine(2);
    fireEvent.change(input("executor-unit-price-2"), { target: { value: "0" } });
    expect(completeButton()!.disabled).toBe(true);
    expect(completeButton()!.disabled).toBe(true);
    // Không còn danh sách «Chưa hoàn thành được» dưới form.
    expect(screen.queryByTestId("executor-complete-hint")).toBeNull();
    expect(screen.queryByText(/Chưa hoàn thành được/)).toBeNull();
  });

  it("Từ chối SKU cần lý do; có lý do thì Hoàn thành bật, lưu thay đổi rồi hoàn thành", async () => {
    renderPage();
    await openLine(2);
    fireEvent.click(screen.getByTestId("executor-reject-2"));
    expect(screen.queryByTestId("executor-unit-price-2")).toBeNull();
    expect(within(screen.getByTestId("executor-line-2")).getByTestId("executor-rejection-reason-2")).toBeInTheDocument();
    expect(completeButton()!.disabled).toBe(true);
    expect(completeButton()!.disabled).toBe(true);
    // Không còn danh sách «Chưa hoàn thành được» dưới form.
    expect(screen.queryByTestId("executor-complete-hint")).toBeNull();
    expect(screen.queryByText(/Chưa hoàn thành được/)).toBeNull();
    fireEvent.change(input("executor-rejection-reason-2"), { target: { value: "Không đủ máy sóng E" } });
    expect(completeButton()!.disabled).toBe(false);
    state.save.mockResolvedValue({
      consolidation: { vatRate: 8, paymentTerms: "Net 30" },
      lineItems: [lineRow(2, { rejected: true, rejectionReason: "Không đủ máy sóng E" })],
    });
    fireEvent.click(completeButton()!);
    await waitFor(() => expect(state.complete).toHaveBeenCalledWith("QUO-261201-963-001", "executor_consolidation"));
    expect(state.save.mock.calls[0][1].lineItems[1]).toEqual({
      lineNumber: 2,
      includesExecutorDetail: true,
      unitPrice: null,
      lineRemark: null,
      rejected: true,
      rejectionReason: "Không đủ máy sóng E",
    });
    expect(state.save.mock.invocationCallOrder[0]).toBeLessThan(state.complete.mock.invocationCallOrder[0]);
  });

  it("Bỏ từ chối đưa SKU về nhập giá, xóa lý do", async () => {
    state.detail = detail([{ lineNumber: 1, rejected: true, rejectionReason: "cũ" }]);
    state.getLine.mockResolvedValue(lineRow(1, { rejected: true, rejectionReason: "cũ" }));
    renderPage();
    await openLine(1);
    fireEvent.click(screen.getByTestId("executor-unreject-1"));
    expect(screen.queryByTestId("executor-rejection-reason-1")).toBeNull();
    expect(completeButton()!.disabled).toBe(true);
    // Không còn danh sách «Chưa hoàn thành được» dưới form.
    expect(screen.queryByTestId("executor-complete-hint")).toBeNull();
    expect(screen.queryByText(/Chưa hoàn thành được/)).toBeNull();
  });

  it("mọi SKU đã có giá: Hoàn thành bật ngay, không cần Lưu trước", async () => {
    state.detail = detail([{ lineNumber: 1, unitPrice: 12 }]);
    renderPage();
    expect(completeButton()!.disabled).toBe(false);
    fireEvent.click(completeButton()!);
    await waitFor(() => expect(state.complete).toHaveBeenCalled());
    expect(state.save).not.toHaveBeenCalled();
    // Hoàn thành xong → về danh sách báo giá, không cập nhật chi tiết.
    await waitFor(() => expect(screen.getByTestId("quote-list-page")).toBeInTheDocument());
    expect(state.applyDetail).not.toHaveBeenCalled();
  });

  it("VAT ngoài 0–100 chặn Hoàn thành", () => {
    state.detail = detail([{ lineNumber: 1, unitPrice: 12 }]);
    renderPage();
    fireEvent.change(input("executor-vat-rate"), { target: { value: "101" } });
    expect(completeButton()!.disabled).toBe(true);
    expect(completeButton()!.disabled).toBe(true);
    // Không còn danh sách «Chưa hoàn thành được» dưới form.
    expect(screen.queryByTestId("executor-complete-hint")).toBeNull();
    expect(screen.queryByText(/Chưa hoàn thành được/)).toBeNull();
  });

  it("task chưa in_progress: không có nút Hoàn thành", () => {
    state.detail = detail([{ lineNumber: 1, unitPrice: 12 }], "completed");
    renderPage();
    expect(completeButton()).toBeNull();
  });

  it("detail từ landing (không có tasks): EXECUTOR vẫn có nút Hoàn thành", () => {
    state.detail = { ...detail(), tasks: [] } as unknown as QuotationDetailResponse;
    renderPage();
    expect(completeButton()).not.toBeNull();
  });

  it("không còn ô Giá trị báo giá cuối", () => {
    renderPage();
    expect(screen.queryByText("Giá trị báo giá cuối")).toBeNull();
  });

  it.each(["SALES", "ACCOUNTING", "ADMIN", "QA", "DIRECTOR"])("%s chỉ xem, không có Lưu / Hoàn thành / Từ chối", async (group) => {
    state.groups = [group];
    renderPage();
    expect(screen.getByText("Net 30")).toBeInTheDocument();
    expect(screen.queryByDisplayValue("Net 30")).toBeNull();
    expect(screen.queryByTestId("executor-save")).toBeNull();
    expect(completeButton()).toBeNull();
    await openLine(1);
    expect(screen.queryByTestId("executor-reject-1")).toBeNull();
  });
});

/** Landing `GET /quotations/{code}` qua mapper thật: dữ liệu EXECUTOR chỉ nằm trong `closingData`. */
function landingDetail(): QuotationDetailResponse {
  const closing = (extra: Record<string, unknown>) => ({
    unitPrice: null,
    executorRejected: false,
    executorRejectionReason: null,
    lineRemark: null,
    won: null,
    actualUnitPrice: null,
    lostReason: null,
    ...extra,
  });
  return mapQuotationDetailResponse({
    quotation: {
      code: "QUO-261201-963-001",
      workflowStatus: "executor_consolidation",
      salesOwnerUsername: "s@b.vn",
      businessOutcome: "not_updated",
      createdAt: "2026-12-01T00:00:00Z",
    },
    executorConsolidation: { vatRate: 8, paymentTerms: "Net 30" },
    lineItems: [
      { lineNumber: 1, itemName: "Thùng 1", fluteType: "B", quantity: 100, closingData: closing({ unitPrice: 5200, lineRemark: "Giao gấp" }) },
      { lineNumber: 2, itemName: "Thùng 2", fluteType: "B", quantity: 100, closingData: closing({ executorRejected: true, executorRejectionReason: "Hết khuôn" }) },
    ],
  });
}

describe("QUO-08 ô Price nằm trên hàng SKU", () => {
  afterEach(cleanup);

  beforeEach(() => {
    state.groups = ["EXECUTOR"];
    state.detail = landingDetail();
    for (const fn of [state.save, state.getLine, state.complete, state.getDetail, state.applyDetail]) fn.mockReset();
    state.getLine.mockImplementation(async (_code: string, n: number) => lineRow(n));
    state.getDetail.mockResolvedValue(landingDetail());
  });

  it("EXECUTOR: ô nhập Price ở hàng SKU; mở dòng thì phần mở rộng không còn ô Price", async () => {
    state.detail = detail();
    renderPage();
    const row = screen.getByTestId("executor-line-1");
    expect(within(row).getByTestId("executor-unit-price-1").tagName).toBe("INPUT");
    await openLine(1);
    const form = screen.getByTestId("executor-line-form-1");
    expect(within(form).queryByTestId("executor-unit-price-1")).toBeNull();
    expect(within(form).queryByText("Price (VNĐ)")).toBeNull();
    // Phần mở rộng không còn ô Remark và ô Lý do từ chối.
    expect(screen.queryByTestId("executor-line-remark-1")).toBeNull();
    expect(within(form).queryByRole("textbox")).toBeNull();
    expect(screen.getAllByTestId("executor-unit-price-1")).toHaveLength(1);
  });

  it("giá / từ chối đã lưu (landing closingData) hiện trên hàng ngay, không GET dòng", () => {
    renderPage();
    expect(input("executor-unit-price-1").value).toBe("5200");
    // SKU đã từ chối: ô Lý do từ chối nằm đúng chỗ ô Price trên hàng.
    expect(input("executor-rejection-reason-2").value).toBe("Hết khuôn");
    expect(screen.queryByTestId("executor-unit-price-2")).toBeNull();
    expect(state.getLine).not.toHaveBeenCalled();
  });

  it("sửa giá trên hàng không mở dòng: Lưu giữ nguyên Remark đã lưu, không GET dòng", async () => {
    renderPage();
    fireEvent.change(input("executor-unit-price-1"), { target: { value: "6.000" } });
    expect(input("executor-unit-price-1").value).toBe("6000");
    state.save.mockResolvedValue({ consolidation: { vatRate: 8, paymentTerms: "Net 30" }, lineItems: [] });
    fireEvent.click(saveButton());
    await waitFor(() => expect(state.save).toHaveBeenCalledTimes(1));
    expect(state.save.mock.calls[0][1].lineItems).toEqual([
      { lineNumber: 1, includesExecutorDetail: true, unitPrice: 6000, lineRemark: "Giao gấp", rejected: false, rejectionReason: null },
      { lineNumber: 2, includesExecutorDetail: false },
    ]);
    expect(state.getLine).not.toHaveBeenCalled();
  });

  it.each(["SALES", "QA", "DIRECTOR"])("%s: Price trên hàng là chữ, không phải ô nhập", (group) => {
    state.groups = [group];
    renderPage();
    const price = screen.getByTestId("executor-unit-price-1");
    expect(price.tagName).toBe("SPAN");
    expect(price).toHaveTextContent("5.200");
  });
});

describe("QUO-08 Từ chối là icon «−» trên hàng SKU", () => {
  afterEach(cleanup);

  beforeEach(() => {
    state.groups = ["EXECUTOR"];
    state.detail = landingDetail();
    for (const fn of [state.save, state.getLine, state.complete, state.getDetail, state.applyDetail]) fn.mockReset();
    state.getLine.mockImplementation(async (_code: string, n: number) => lineRow(n));
  });

  it("icon «−» Từ chối nằm trên hàng SKU (cột «Từ chối»); phần mở rộng không còn nút Từ chối", async () => {
    renderPage();
    expect(screen.getByRole("columnheader", { name: "Từ chối" })).toBeInTheDocument();
    const reject = within(screen.getByTestId("executor-line-1")).getByTestId("executor-reject-1");
    expect(reject).toHaveAccessibleName("Từ chối SKU 1");
    expect(reject).toHaveTextContent("−");
    await openLine(1);
    expect(within(screen.getByTestId("executor-line-form-1")).queryByRole("button", { name: /Từ chối/ })).toBeNull();
    expect(screen.getAllByTestId("executor-reject-1")).toHaveLength(1);
  });

  it("bấm «−»: ô Price biến mất, ô «Lý do từ chối» hiện đúng chỗ đó trên hàng (tô đỏ, focus), không mở dòng / không GET", () => {
    renderPage();
    fireEvent.click(screen.getByTestId("executor-reject-1"));
    expect(screen.queryByTestId("executor-unit-price-1")).toBeNull();
    const reason = within(screen.getByTestId("executor-line-1")).getByTestId("executor-rejection-reason-1") as HTMLInputElement;
    expect(reason.tagName).toBe("INPUT");
    expect(reason).toHaveAccessibleName("Lý do từ chối dòng 1");
    expect(reason).toHaveAttribute("aria-invalid", "true");
    expect(document.activeElement).toBe(reason);
    expect(screen.queryByTestId("executor-line-form-1")).toBeNull();
    expect(state.getLine).not.toHaveBeenCalled();
    fireEvent.change(reason, { target: { value: "Hết giấy" } });
    expect(reason).not.toHaveAttribute("aria-invalid");
    expect(saveButton().disabled).toBe(false);
  });

  it("mở trang có SKU đã từ chối: ô lý do không tự giành focus", () => {
    renderPage();
    expect(document.activeElement).not.toBe(screen.getByTestId("executor-rejection-reason-2"));
  });

  it.each(["SALES", "QA", "DIRECTOR"])("%s: SKU đã từ chối hiện «Đã từ chối» kèm lý do dạng chữ", (group) => {
    state.groups = [group];
    renderPage();
    expect(screen.getByTestId("executor-rejected-badge-2")).toHaveTextContent("Đã từ chối");
    expect(screen.getByTestId("executor-rejection-reason-2").tagName).toBe("SPAN");
    expect(screen.getByTestId("executor-rejection-reason-2")).toHaveTextContent("Hết khuôn");
  });

  it("bấm «−» / «+» không mở / thu gọn phần mở rộng (dòng đang đóng vẫn đóng, đang mở vẫn mở), không GET", async () => {
    renderPage();
    fireEvent.click(screen.getByTestId("executor-reject-1"));
    fireEvent.click(screen.getByTestId("executor-unreject-1"));
    expect(screen.queryByTestId("executor-line-form-1")).toBeNull();
    expect(screen.getByRole("button", { name: "Mở rộng dòng 1" })).toHaveAttribute("aria-expanded", "false");
    expect(state.getLine).not.toHaveBeenCalled();

    await openLine(1);
    fireEvent.click(screen.getByTestId("executor-reject-1"));
    expect(screen.getByTestId("executor-line-form-1")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("executor-unreject-1"));
    expect(screen.getByTestId("executor-line-form-1")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Thu gọn dòng 1" })).toHaveAttribute("aria-expanded", "true");
    expect(state.getLine).toHaveBeenCalledTimes(1);
  });

  it("SKU đã từ chối: icon «+» Bỏ từ chối trên hàng đưa SKU về ô nhập giá", () => {
    renderPage();
    const unreject = within(screen.getByTestId("executor-line-2")).getByTestId("executor-unreject-2");
    expect(unreject).toHaveAccessibleName("Bỏ từ chối SKU 2");
    expect(unreject).toHaveTextContent("+");
    fireEvent.click(unreject);
    expect(screen.queryByTestId("executor-rejection-reason-2")).toBeNull();
    expect(input("executor-unit-price-2").tagName).toBe("INPUT");
    expect(screen.getByTestId("executor-reject-2")).toBeInTheDocument();
  });

  it.each(["SALES", "QA", "DIRECTOR"])("%s: không có icon Từ chối / Bỏ từ chối", (group) => {
    state.groups = [group];
    renderPage();
    expect(screen.queryByTestId("executor-reject-1")).toBeNull();
    expect(screen.queryByTestId("executor-unreject-2")).toBeNull();
  });
});

describe("QUO-08 tiêu đề và kích thước trên hàng SKU", () => {
  afterEach(cleanup);

  it("tiêu đề «Tổng hợp Thông tin & Đơn giá», không còn «(PRICE-FORMAT)»", () => {
    state.groups = ["EXECUTOR"];
    state.detail = landingDetail();
    renderPage();
    expect(screen.getByRole("heading", { name: "Tổng hợp Thông tin & Đơn giá" })).toBeInTheDocument();
    expect(screen.queryByText(/PRICE-FORMAT/)).toBeNull();
  });

  it("cột kích thước chỉ hiện phủ bì, không hiện lọt lòng", () => {
    state.groups = ["EXECUTOR"];
    const d = landingDetail();
    Object.assign(d.lineItems![0]!, { innerLengthMm: 417, innerWidthMm: 310, innerHeightMm: 277, outerLengthMm: 421, outerWidthMm: 314, outerHeightMm: 281 });
    state.detail = d;
    renderPage();
    expect(screen.getByRole("columnheader", { name: "D×R×C phủ bì (mm)" })).toBeInTheDocument();
    expect(screen.getByTestId("executor-outer-dims-1")).toHaveTextContent(/^421×314×281$/);
    expect(screen.queryByText(/417×310×277/)).toBeNull();
    expect(screen.getByTestId("executor-outer-dims-2")).toHaveTextContent("—");
  });
});

describe("QUO-08 tô đỏ ô Price còn thiếu giá, vẫn Lưu được", () => {
  afterEach(cleanup);

  beforeEach(() => {
    state.groups = ["EXECUTOR"];
    state.detail = detail();
    for (const fn of [state.save, state.getLine, state.complete, state.getDetail, state.applyDetail]) fn.mockReset();
    state.getDetail.mockResolvedValue(detail());
  });

  const invalid = (n: number) => input(`executor-unit-price-${n}`).getAttribute("aria-invalid") === "true";
  const shell = (n: number) => input(`executor-unit-price-${n}`).parentElement!;

  it("SKU chưa có giá: ô Price kiểu lỗi (viền / nền đỏ, aria-invalid, title lý do); SKU có giá thì không", () => {
    renderPage();
    expect(invalid(2)).toBe(true);
    expect(shell(2).className).toContain("border-[var(--color-semantic-error)]");
    expect(shell(2).className).toContain("bg-[var(--color-semantic-error-soft)]");
    expect(shell(2)).toHaveAttribute("title", "Nhập đơn giá");
    expect(invalid(1)).toBe(false);
    expect(shell(1).className).not.toContain("semantic-error");
  });

  it("nhập giá > 0 thì hết đỏ; giá 0 vẫn đỏ", () => {
    renderPage();
    fireEvent.change(input("executor-unit-price-2"), { target: { value: "0" } });
    expect(invalid(2)).toBe(true);
    expect(shell(2)).toHaveAttribute("title", "Đơn giá phải lớn hơn 0");
    fireEvent.change(input("executor-unit-price-2"), { target: { value: "100" } });
    expect(invalid(2)).toBe(false);
  });

  it("còn ô đỏ nhưng form dirty: Lưu vẫn bật và gửi PUT; Hoàn thành tắt", async () => {
    renderPage();
    fireEvent.change(input("executor-unit-price-1"), { target: { value: "15" } });
    expect(invalid(2)).toBe(true);
    expect(completeButton()!.disabled).toBe(true);
    expect(saveButton().disabled).toBe(false);
    state.save.mockResolvedValue({ consolidation: { vatRate: 8, paymentTerms: "Net 30" }, lineItems: [] });
    fireEvent.click(saveButton());
    await waitFor(() => expect(state.save).toHaveBeenCalledTimes(1));
  });

  it("SKU đã từ chối không có ô Price; ô lý do đã có giá trị thì không tô đỏ", () => {
    state.detail = landingDetail();
    renderPage();
    expect(screen.queryByTestId("executor-unit-price-2")).toBeNull();
    // Có lý do → ô Lý do từ chối không tô đỏ.
    expect(screen.getByTestId("executor-rejection-reason-2")).not.toHaveAttribute("aria-invalid");
  });
});

describe("QUO-08 mở dòng: shimmer khung tệp trong lúc tải, không giật", () => {
  afterEach(cleanup);

  beforeEach(() => {
    state.groups = ["EXECUTOR"];
    state.detail = landingDetail();
    for (const fn of [state.save, state.getLine, state.complete, state.getDetail, state.applyDetail]) fn.mockReset();
  });

  it("EXECUTOR: đang tải → shimmer khung upload + hàng tệp ngay khi mở; dữ liệu về → khung tệp thật, hết shimmer", async () => {
    let resolve!: (row: ReturnType<typeof lineRow>) => void;
    state.getLine.mockImplementation(() => new Promise((r) => (resolve = r)));
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Mở rộng dòng 1" }));
    const loading = screen.getByTestId("executor-attachments-loading-1");
    expect(within(screen.getByTestId("executor-line-form-1")).getByTestId("executor-attachments-loading-1")).toBe(loading);
    expect(loading).toHaveAttribute("aria-busy", "true");
    expect(loading.querySelectorAll(".skeleton-shimmer").length).toBeGreaterThanOrEqual(3);
    // Khung upload ẩn chỉ để giữ chỗ: không bấm / tab vào được, không có ô chọn tệp thật.
    expect(within(loading).queryByRole("button")).toBeNull();
    expect(screen.queryByTestId("executor-attachments-1")).toBeNull();

    resolve(lineRow(1, { attachments: [] }));
    expect(await screen.findByTestId("executor-attachments-1")).toBeInTheDocument();
    expect(screen.queryByTestId("executor-attachments-loading-1")).toBeNull();
  });

  it("role chỉ xem: đang tải chỉ shimmer hàng tệp, không giữ chỗ khung upload", () => {
    state.groups = ["SALES"];
    state.getLine.mockImplementation(() => new Promise(() => {}));
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Mở rộng dòng 1" }));
    const loading = screen.getByTestId("executor-attachments-loading-1");
    expect(loading.querySelector(".invisible")).toBeNull();
    expect(loading.querySelectorAll(".skeleton-shimmer")).toHaveLength(2);
  });
});
