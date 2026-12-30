import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { Link, MemoryRouter, Route, Routes } from "react-router-dom";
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
  listFiles: vi.fn(),
  download: vi.fn(),
}));

vi.mock("../../lib/attachmentDownload", async (original) => ({
  ...(await original<typeof import("../../lib/attachmentDownload")>()),
  downloadStoredAttachment: state.download,
}));

vi.mock("../../api/quotations", async (original) => ({
  ...(await original<typeof import("../../api/quotations")>()),
  saveQuotationExecutor: state.save,
  getQuotationLineItemExecutor: state.getLine,
  completeTask: state.complete,
  getQuotation: state.getDetail,
  uploadAttachmentFile: state.upload,
  deleteAttachment: state.remove,
  listAttachments: state.listFiles,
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

/** Mở dòng `n` và chờ khung tệp EXECUTOR (tệp lấy từ `GET /quotations/{code}/attachments`). */
async function openLine(n: number) {
  fireEvent.click(screen.getByRole("button", { name: `Mở rộng dòng ${n}` }));
  await screen.findByTestId(`executor-attachments-${n}`);
}

type FileSeed = { lineNumber: number; name: string; section?: string };
const attachment = ({ lineNumber, name, section = "executor_consolidation" }: FileSeed) => ({
  id: `${lineNumber}:${section}:${name}`,
  fileName: name,
  section,
  lineNumber,
  uploadedBy: "a@b.vn",
  uploadedAt: "2026-12-08T00:00:00Z",
  fileSizeBytes: 2048,
  mimeType: "application/pdf",
  fileExtension: "pdf",
  storageKey: `quotations/q/${name}`,
});
const filesResponse = (seeds: FileSeed[]) => ({ attachments: seeds.map(attachment) });

// Mặc định báo giá chưa có tệp; mỗi test tự đặt lại khi cần.
beforeEach(() => {
  state.listFiles.mockReset();
  state.listFiles.mockResolvedValue(filesResponse([]));
});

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

  it("chưa lưu mà bấm link khác: hỏi xác nhận, ở lại thì giữ dữ liệu; lưu xong thì không hỏi", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    state.save.mockResolvedValue({ lineItems: [lineRow(1, { unitPrice: 15 })], consolidation: { vatRate: 8, paymentTerms: "Net 30" } });
    state.getDetail.mockResolvedValue(detail([{ lineNumber: 1, unitPrice: 15 }]));
    render(
      <MemoryRouter initialEntries={["/quotations/QUO-261201-963-001/consolidation"]}>
        <Link to="/quotations">Tab khác</Link>
        <Routes>
          <Route path="/quotations/:code/consolidation" element={<QuoteConsolidationPage />} />
          <Route path="/quotations" element={<p data-testid="quote-list-page">Danh sách</p>} />
        </Routes>
      </MemoryRouter>,
    );
    fireEvent.change(input("executor-unit-price-1"), { target: { value: "15" } });
    fireEvent.click(screen.getByRole("link", { name: "Tab khác" }));
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId("quote-list-page")).not.toBeInTheDocument();
    expect(input("executor-unit-price-1").value).toBe("15");

    // `act` đợi lưu xong và chạy hết effect (gỡ cảnh báo) rồi mới bấm link.
    await act(async () => {
      fireEvent.click(saveButton());
    });
    expect(state.applyDetail).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("link", { name: "Tab khác" }));
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("quote-list-page")).toBeInTheDocument();
    confirm.mockRestore();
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

  it("mở dòng: không GET dữ liệu dòng (đã có trong landing), chi phí trên hàng giữ nguyên; phần mở rộng không lặp lại chi phí", async () => {
    renderPage();
    await openLine(2);
    expect(state.getLine).not.toHaveBeenCalled();
    expect(screen.getByTestId("executor-plate-cost-1")).toHaveTextContent("1.500.000");
    expect(screen.getByTestId("executor-plate-cost-2")).toHaveTextContent("—");
    expect(screen.getByTestId("executor-line-form-2")).not.toHaveTextContent("Chi phí");
  });

  it("tệp EXECUTOR: mở dòng đầu gọi GET /attachments một lần cho cả tab; mở dòng khác / mở lại không gọi nữa", async () => {
    renderPage();
    expect(state.listFiles).not.toHaveBeenCalled();
    await openLine(1);
    fireEvent.click(screen.getByRole("button", { name: "Thu gọn dòng 1" }));
    fireEvent.click(screen.getByRole("button", { name: "Mở rộng dòng 1" }));
    await screen.findByTestId("executor-attachments-1");
    await openLine(2);
    expect(state.listFiles.mock.calls).toEqual([["QUO-261201-963-001"]]);
    expect(state.getLine).not.toHaveBeenCalled();
  });

  it("tệp EXECUTOR: mỗi SKU chỉ thấy tệp executor_consolidation của mình (bỏ tệp Sales / R&D và SKU khác)", async () => {
    state.listFiles.mockResolvedValue(
      filesResponse([
        { lineNumber: 1, name: "exec-1.pdf" },
        { lineNumber: 2, name: "exec-2.pdf" },
        { lineNumber: 1, name: "sales-1.pdf", section: "sales" },
        { lineNumber: 1, name: "rnd-1.pdf", section: "rnd" },
      ]),
    );
    renderPage();
    await openLine(1);
    const block = screen.getByTestId("executor-attachments-1");
    expect(within(block).getAllByTestId("executor-file-1")).toHaveLength(1);
    expect(block).toHaveTextContent("exec-1.pdf");
    for (const other of ["exec-2.pdf", "sales-1.pdf", "rnd-1.pdf"]) expect(block).not.toHaveTextContent(other);
    await openLine(2);
    expect(screen.getByTestId("executor-attachments-2")).toHaveTextContent("exec-2.pdf");
  });

  it("tệp EXECUTOR: GET /attachments lỗi → báo lỗi trong dòng, «Thử lại» gọi lại và hiện tệp", async () => {
    state.listFiles.mockRejectedValueOnce(new Error("boom"));
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Mở rộng dòng 1" }));
    expect(await screen.findByTestId("executor-line-error-1")).toBeInTheDocument();
    state.listFiles.mockResolvedValue(filesResponse([{ lineNumber: 1, name: "exec-1.pdf" }]));
    fireEvent.click(screen.getByRole("button", { name: "Thử lại" }));
    expect(await screen.findByTestId("executor-attachments-1")).toHaveTextContent("exec-1.pdf");
    expect(screen.queryByTestId("executor-line-error-1")).toBeNull();
    expect(state.listFiles).toHaveBeenCalledTimes(2);
  });

  it("tệp EXECUTOR theo SKU: hiện tệp đã có, tải lên gửi section executor_consolidation rồi đọc lại tệp, xóa tệp; mở lại dòng thấy bản mới", async () => {
    state.listFiles.mockResolvedValue(filesResponse([{ lineNumber: 2, name: "bao-gia.pdf" }]));
    renderPage();
    await openLine(2);
    const block = screen.getByTestId("executor-attachments-2");
    // Không còn dòng tiêu đề «Tệp đính kèm EXECUTOR (n/3)».
    expect(block).not.toHaveTextContent("Tệp đính kèm EXECUTOR");
    expect(block).not.toHaveTextContent("(1/3)");
    expect(block).toHaveTextContent("bao-gia.pdf");
    expect(block).toHaveTextContent("Tối đa 3 files");

    state.listFiles.mockResolvedValue(
      filesResponse([
        { lineNumber: 2, name: "bao-gia.pdf" },
        { lineNumber: 2, name: "ban-ve.pdf" },
      ]),
    );
    state.upload.mockResolvedValue(undefined);
    const picked = new File(["x"], "ban-ve.pdf", { type: "application/pdf" });
    fireEvent.change(block.querySelector('input[type="file"]') as HTMLInputElement, { target: { files: [picked] } });
    await waitFor(() => expect(state.upload).toHaveBeenCalledWith("QUO-261201-963-001", picked, "executor_consolidation", 2));
    await waitFor(() => expect(screen.getAllByTestId("executor-file-2")).toHaveLength(2));

    state.remove.mockResolvedValue({ ok: true });
    state.listFiles.mockResolvedValue(filesResponse([{ lineNumber: 2, name: "ban-ve.pdf" }]));
    fireEvent.click(screen.getAllByTestId("executor-file-delete-2")[0]);
    await waitFor(() => expect(state.remove).toHaveBeenCalledWith("QUO-261201-963-001", "2:executor_consolidation:bao-gia.pdf"));
    await waitFor(() => expect(screen.getAllByTestId("executor-file-2")).toHaveLength(1));

    // Thu gọn rồi mở lại: thấy bản sau khi xóa (bộ nhớ của tab đã cập nhật), không GET thêm.
    const calls = state.listFiles.mock.calls.length;
    fireEvent.click(screen.getByRole("button", { name: "Thu gọn dòng 2" }));
    await openLine(2);
    expect(screen.getAllByTestId("executor-file-2")).toHaveLength(1);
    expect(screen.getByTestId("executor-attachments-2")).toHaveTextContent("ban-ve.pdf");
    expect(state.listFiles.mock.calls.length).toBe(calls);
    expect(state.getLine).not.toHaveBeenCalled();
  });

  it("tệp EXECUTOR: tải nhiều tệp lỗi giữa chừng → tệp đã lên vẫn hiện, báo tên tệp lỗi, tệp sau vẫn tải", async () => {
    renderPage();
    await openLine(2);
    state.upload.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error("boom")).mockResolvedValueOnce(undefined);
    state.listFiles.mockResolvedValue(filesResponse([{ lineNumber: 2, name: "a.pdf" }, { lineNumber: 2, name: "c.pdf" }]));
    const picked = ["a.pdf", "b.pdf", "c.pdf"].map((name) => new File(["x"], name, { type: "application/pdf" }));
    const box = screen.getByTestId("executor-attachments-2");
    fireEvent.change(box.querySelector('input[type="file"]')!, { target: { files: picked } });

    await waitFor(() => expect(within(box).getAllByTestId("executor-file-2")).toHaveLength(2));
    expect(state.upload).toHaveBeenCalledTimes(3);
    expect(box).toHaveTextContent("a.pdf");
    expect(box).toHaveTextContent("Chưa tải lên được: b.pdf.");
  });

  it("tệp EXECUTOR: role khác EXECUTOR chỉ xem tệp, không có nút Xóa", async () => {
    state.groups = ["SALES"];
    state.listFiles.mockResolvedValue(filesResponse([{ lineNumber: 1, name: "a.pdf" }]));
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
    expect(state.getLine).not.toHaveBeenCalled();
    expect(state.listFiles).toHaveBeenCalledTimes(1);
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

  it.each(["EXECUTOR", "ADMIN", "ACCOUNTING"])("%s: ô VAT, thanh toán, giao hàng, ghi chú có nhãn luôn hiện", (group) => {
    state.groups = [group];
    renderPage();
    const editing = group === "EXECUTOR";
    for (const label of [
      editing ? "Thuế VAT (%) (*)" : "Thuế VAT (%)",
      "Điều khoản thanh toán",
      "Điều kiện giao hàng",
      "Ghi chú tổng hợp",
    ]) {
      // Nhãn tĩnh nằm trong khung ô, không phải tooltip chỉ hiện khi hover / focus.
      const node = screen.getByText((_, el) => el?.tagName === "SPAN" && el.textContent?.trim() === label);
      expect(node.closest(".form-field")).not.toBeNull();
      expect(node).not.toHaveAttribute("role", "tooltip");
    }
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
    // Chưa có tệp: không wizard, không thẻ → câu trạng thái trống (khối tệp không rỗng / ẩn).
    expect(screen.getByTestId("executor-attachments-empty-1")).toHaveTextContent("Chưa có tệp đính kèm.");
  });

  it("EXECUTOR sửa được, chưa có tệp: có ô tải lên, không hiện câu trạng thái trống", async () => {
    renderPage();
    await openLine(1);
    expect(screen.queryByTestId("executor-attachments-empty-1")).toBeNull();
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

  it.each(["SALES", "ACCOUNTING", "DIRECTOR"])("%s: Price trên hàng là chữ, không phải ô nhập", (group) => {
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

  it.each(["SALES", "ACCOUNTING", "DIRECTOR"])("%s: SKU đã từ chối hiện «Đã từ chối» kèm lý do dạng chữ", (group) => {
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
    expect(state.getLine).not.toHaveBeenCalled();
    expect(state.listFiles).toHaveBeenCalledTimes(1);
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
    let resolve!: (res: ReturnType<typeof filesResponse>) => void;
    state.listFiles.mockImplementation(() => new Promise((r) => (resolve = r)));
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Mở rộng dòng 1" }));
    const loading = screen.getByTestId("executor-attachments-loading-1");
    expect(within(screen.getByTestId("executor-line-form-1")).getByTestId("executor-attachments-loading-1")).toBe(loading);
    expect(loading).toHaveAttribute("aria-busy", "true");
    expect(loading.querySelectorAll(".skeleton-shimmer").length).toBeGreaterThanOrEqual(3);
    // Khung upload ẩn chỉ để giữ chỗ: không bấm / tab vào được, không có ô chọn tệp thật.
    expect(within(loading).queryByRole("button")).toBeNull();
    expect(screen.queryByTestId("executor-attachments-1")).toBeNull();

    resolve(filesResponse([]));
    expect(await screen.findByTestId("executor-attachments-1")).toBeInTheDocument();
    expect(screen.queryByTestId("executor-attachments-loading-1")).toBeNull();
  });

  it("role chỉ xem: đang tải chỉ shimmer hàng tệp, không giữ chỗ khung upload", () => {
    state.groups = ["SALES"];
    state.listFiles.mockImplementation(() => new Promise(() => {}));
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Mở rộng dòng 1" }));
    const loading = screen.getByTestId("executor-attachments-loading-1");
    expect(loading.querySelector(".invisible")).toBeNull();
    // Một thẻ tệp shimmer (ô biểu tượng, tên, dòng phụ) như thẻ tệp thật.
    expect(loading.querySelectorAll(".skeleton-shimmer")).toHaveLength(3);
  });
});

describe("QUO-08 tiêu đề cột Price theo từ chối; cột icon không tiêu đề, vừa một icon", () => {
  afterEach(cleanup);

  beforeEach(() => {
    state.groups = ["EXECUTOR"];
    for (const fn of [state.save, state.getLine, state.complete, state.getDetail, state.applyDetail]) fn.mockReset();
  });

  const priceHeader = () => screen.getByTestId("executor-price-header");

  it("không SKU nào từ chối → «Price (VNĐ) *»; từ chối một phần → «Price (VNĐ) / Lý do từ chối *»; tất cả → «Lý do từ chối *»; bỏ từ chối thì đổi lại", () => {
    state.detail = detail();
    renderPage();
    expect(priceHeader()).toHaveTextContent(/^Price \(VNĐ\) \*$/);
    fireEvent.click(screen.getByTestId("executor-reject-1"));
    expect(priceHeader()).toHaveTextContent("Price (VNĐ) / Lý do từ chối *");
    fireEvent.click(screen.getByTestId("executor-reject-2"));
    expect(priceHeader()).toHaveTextContent(/^Lý do từ chối \*$/);
    fireEvent.click(screen.getByTestId("executor-unreject-1"));
    expect(priceHeader()).toHaveTextContent("Price (VNĐ) / Lý do từ chối *");
    fireEvent.click(screen.getByTestId("executor-unreject-2"));
    expect(priceHeader()).toHaveTextContent(/^Price \(VNĐ\) \*$/);
  });

  it("mở trang với mọi SKU đã từ chối (landing) → tiêu đề «Lý do từ chối *»", () => {
    state.detail = detail([
      { lineNumber: 1, rejected: true, rejectionReason: "a" },
      { lineNumber: 2, rejected: true, rejectionReason: "b" },
    ]);
    renderPage();
    expect(priceHeader()).toHaveTextContent(/^Lý do từ chối \*$/);
  });

  it("cột icon −/+: tiêu đề chỉ cho trình đọc màn hình (ẩn), rộng 2.75rem", () => {
    state.detail = detail();
    renderPage();
    const th = screen.getByRole("columnheader", { name: "Từ chối" });
    expect(th.querySelector(".sr-only")).toHaveTextContent("Từ chối");
    const cols = screen.getByRole("table").querySelectorAll("colgroup col");
    expect((cols[cols.length - 1] as HTMLElement).style.width).toBe("2.75rem");
  });
});

describe("QUO-08 thẻ tệp EXECUTOR giống form Sales (AttachmentItemCard)", () => {
  afterEach(cleanup);

  beforeEach(() => {
    state.detail = detail();
    for (const fn of [state.getLine, state.download, state.remove]) fn.mockReset();
    state.listFiles.mockResolvedValue(filesResponse([{ lineNumber: 1, name: "bao-gia.pdf" }]));
  });

  it("EXECUTOR: thẻ có nhãn đuôi tệp, tên, dung lượng; nút icon Tải xuống và Xóa", async () => {
    state.groups = ["EXECUTOR"];
    renderPage();
    await openLine(1);
    const card = screen.getByTestId("executor-file-1");
    expect(card).toHaveTextContent("PDF");
    expect(card).toHaveTextContent("bao-gia.pdf");
    expect(card).toHaveTextContent("2.0 KB");
    expect(within(card).getByRole("button", { name: "Tải xuống" })).toBe(screen.getByTestId("executor-file-download-1"));
    expect(within(card).getByRole("button", { name: "Xóa" })).toBe(screen.getByTestId("executor-file-delete-1"));
    // Không còn dòng «người tải · thời gian» kiểu cũ.
    expect(card).not.toHaveTextContent("a@b.vn");
  });

  it("Tải xuống gọi presign get theo storageKey của tệp", async () => {
    state.groups = ["EXECUTOR"];
    state.download.mockResolvedValue(undefined);
    renderPage();
    await openLine(1);
    fireEvent.click(screen.getByTestId("executor-file-download-1"));
    await waitFor(() => expect(state.download).toHaveBeenCalledWith("quotations/q/bao-gia.pdf", "bao-gia.pdf"));
  });

  it("role chỉ xem: thẻ hiện thời gian tải lên, chỉ có Tải xuống, không có Xóa", async () => {
    state.groups = ["SALES"];
    renderPage();
    await openLine(1);
    const card = screen.getByTestId("executor-file-1");
    expect(card).toHaveTextContent("08/12/2026");
    expect(within(card).getByRole("button", { name: "Tải xuống" })).toBeInTheDocument();
    expect(within(card).queryByRole("button", { name: "Xóa" })).toBeNull();
  });
});

describe("QA và R&D không xem đơn giá EXECUTOR", () => {
  afterEach(cleanup);

  it.each([["QA"], ["R&D"], ["QA", "R&D"]])("%s: không có cột Price, không có giá trên hàng SKU", (...groups) => {
    state.groups = groups;
    state.detail = landingDetail();
    renderPage();
    expect(screen.queryByTestId("executor-price-header")).toBeNull();
    expect(screen.queryByTestId("executor-unit-price-1")).toBeNull();
    expect(screen.queryByTestId("executor-unit-price-2")).toBeNull();
    expect(screen.getByRole("heading", { name: "Tổng hợp Thông tin" })).toBeInTheDocument();
    // Phần còn lại của tab vẫn có (chi phí R&D, kích thước).
    expect(screen.getByTestId("executor-plate-cost-1")).toBeInTheDocument();
  });

  it.each([["EXECUTOR"], ["SALES"], ["ADMIN"], ["DIRECTOR"], ["ACCOUNTING"], ["QA", "EXECUTOR"]])(
    "%s: vẫn thấy cột Price và giá",
    (...groups) => {
      state.groups = groups;
      state.detail = landingDetail();
      renderPage();
      expect(screen.getByTestId("executor-price-header")).toBeInTheDocument();
      expect(screen.getByTestId("executor-unit-price-1")).toBeInTheDocument();
    },
  );
});
