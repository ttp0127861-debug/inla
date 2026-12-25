import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { QuotationsApiError, type QaSaveRequest, type QuotationDetailResponse, type RndLineDataRow, type RndSaveRequest } from "../../api/quotations";
import { clearQuotationLineQaCache } from "../../lib/quotationLineQaCache";
import { clearQuotationLineSalesCache } from "../../lib/quotationLineSalesCache";
import { clearQuotationLineRndCache, peekQuotationLineRnd } from "../../lib/quotationLineRndCache";
import { RND_TRAME_VALUES } from "../../lib/qaRndLineData";

const CODE = "QUO-261207-002-01";

const state = vi.hoisted(() => ({
  groups: ["R&D"] as string[],
  detail: {} as unknown,
  rndByLine: {} as Record<number, unknown>,
  saveRnd: vi.fn(),
  saveQa: vi.fn(),
  getQa: vi.fn(),
  getRnd: vi.fn(),
  completeTask: vi.fn(),
  getQuotation: vi.fn(),
  applyDetail: vi.fn(),
  listAttachments: vi.fn(async () => ({ attachments: [] })),
  uploadFile: vi.fn(async () => undefined),
  showToast: vi.fn(),
}));

vi.mock("../../api/quotations", async (original) => ({
  ...(await original<typeof import("../../api/quotations")>()),
  getQuotationLineItemQa: state.getQa,
  saveQuotationQa: state.saveQa,
  getQuotationLineItemRnd: state.getRnd,
  getQuotationLineItemSales: vi.fn(async (_code: string, n: number) => ({ lineNumber: n, attachments: [] })),
  listAttachments: state.listAttachments,
  uploadAttachmentFile: state.uploadFile,
  saveQuotationRnd: state.saveRnd,
  completeQaRndTask: state.completeTask,
  getQuotation: state.getQuotation,
}));
vi.mock("../../components/ui/toast", () => ({ showToast: state.showToast }));
vi.mock("../../auth/AuthContext", () => ({
  useAuth: () => ({
    status: "authenticated",
    user: { email: "r@b.vn", username: "r@b.vn", name: "R", initials: "R", groups: state.groups, role: state.groups[0], level: "" },
  }),
}));
vi.mock("./quotationContext", async (original) => ({
  ...(await original<typeof import("./quotationContext")>()),
  useQuotationContext: () => ({ code: CODE, applyDetail: state.applyDetail, reload: async () => undefined }),
  useQuotationDetail: () => state.detail,
  useQuotationDetailWhenReady: () => state.detail,
}));

import { QuoteQaPage } from "./QuotePages";

function detail(lines = 1): QuotationDetailResponse {
  return {
    quotation: {
      code: CODE,
      workflowStatus: "qa_rnd_review",
      salesOwnerUsername: "s@b.vn",
      businessOutcome: "not_updated",
      createdAt: "2026-12-01T00:00:00Z",
      currentCycleId: "c1",
    },
    lineItems: Array.from({ length: lines }, (_, i) => ({
      lineNumber: i + 1,
      itemName: `Thùng ${i + 1}`,
      fluteType: "B",
      quantity: 100,
      layerCount: 3,
      printColorCount: 3,
    })),
    tasks: [],
  } as unknown as QuotationDetailResponse;
}

function savedRnd(lineNumber = 1, overrides: Partial<RndLineDataRow> = {}): RndLineDataRow {
  return {
    lineNumber,
    printingPlateCost: 0,
    dieCost: 1500000,
    productionPlan: "In flexo",
    palletCartonsPerLayer: 12,
    palletLayers: 5,
    palletWrapRounds: 2,
    fluteKind: "B",
    printPlates: [{ plateNo: 1, colorSystem: "Đỏ", trame: "60", anilox: "400" }],
    ...overrides,
  };
}

async function openRnd() {
  render(
    <MemoryRouter initialEntries={[`/quotations/${CODE}/qa`]}>
      <Routes>
        <Route path="/quotations/:code/qa" element={<QuoteQaPage />} />
        <Route path="/quotations" element={<p data-testid="quote-list-page">Danh sách</p>} />
      </Routes>
    </MemoryRouter>,
  );
  await act(async () => {
    fireEvent.click(within(screen.getByTestId("tech-form-block")).getByRole("button", { name: "Mở rộng dòng 1" }));
  });
  fireEvent.click(screen.getByTestId("rnd-analysis-toggle-1"));
  await waitFor(() => expect(state.getRnd).toHaveBeenCalled());
}

const sentBody = () => state.saveRnd.mock.calls[0][1] as RndSaveRequest;

describe("form R&D (QUO-06/07)", () => {
  afterEach(cleanup);

  beforeEach(() => {
    clearQuotationLineQaCache();
    clearQuotationLineSalesCache();
    clearQuotationLineRndCache();
    state.groups = ["R&D"];
    state.detail = detail();
    state.rndByLine = { 1: savedRnd() };
    state.getRnd.mockReset();
    state.getRnd.mockImplementation(async (_code: string, n: number) => state.rndByLine[n] ?? { lineNumber: n });
    state.getQa.mockReset();
    state.getQa.mockImplementation(async (_code: string, n: number) => ({ lineNumber: n }));
    state.saveQa.mockReset();
    state.saveQa.mockImplementation(async (_code: string, body: QaSaveRequest) => ({
      lineItems: body.lineItems.filter((l) => l.includesQaDetail).map(({ includesQaDetail: _flag, ...row }) => row),
    }));
    state.saveRnd.mockReset();
    state.saveRnd.mockImplementation(async (_code: string, body: RndSaveRequest) => ({
      lineItems: body.lineItems.filter((l) => l.includesRndDetail).map(({ includesRndDetail: _flag, ...row }) => row),
    }));
    state.completeTask.mockReset();
    state.completeTask.mockResolvedValue({ quotation: detail().quotation, lineItems: [] });
    state.getQuotation.mockReset();
    state.getQuotation.mockResolvedValue(detail());
    state.applyDetail.mockReset();
    state.uploadFile.mockClear();
    state.showToast.mockClear();
  });

  it("testid SIT: dòng, field theo SKU (gồm chi phí, pallet), bảng in, nút Lưu/Hoàn thành, tệp", async () => {
    await openRnd();
    expect(screen.getByTestId("rnd-line-body-1")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId("rnd-field-dieCost-1")).toHaveValue("1500000"));
    expect(screen.getByTestId("rnd-field-printingPlateCost-1")).toHaveValue("0");
    for (const key of ["layoutCode", "layoutQuoteCode", "dieCode", "dieQuoteCode", "productionPlan", "rndNote"]) {
      expect(screen.getByTestId(`rnd-field-${key}-1`)).toBeInTheDocument();
    }
    expect(screen.getByTestId("rnd-field-palletCartonsPerLayer-1")).toHaveValue("12");
    expect(screen.getByTestId("rnd-field-palletLayers-1")).toHaveValue("5");
    expect(screen.getByTestId("rnd-field-palletWrapRounds-1")).toHaveValue("2");
    fireEvent.click(screen.getByTestId("rnd-flute-toggle-1"));
    expect(screen.getByTestId("rnd-field-fluteKind-1")).toHaveValue("B");
    fireEvent.click(screen.getByTestId("rnd-plates-toggle-1"));
    expect(screen.getByTestId("rnd-plate-1-1-colorSystem")).toHaveValue("Đỏ");
    expect(screen.getByTestId("rnd-plate-1-1-trame")).toHaveValue("60");
    // Sales nhập 3 màu mực → chỉ hiện P1, P2, P3.
    expect(screen.getByTestId("rnd-plate-1-3-anilox")).toHaveValue("");
    expect(screen.queryByTestId("rnd-plate-1-4-anilox")).toBeNull();
    expect(screen.getByTestId("rnd-field-printOtherNotes-1")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("rnd-finish-toggle-1"));
    for (const key of ["finishGlue", "finishStaple", "finishDieCut", "filmLamination", "bundlingMethod", "palletNotes"]) {
      expect(screen.getByTestId(`rnd-field-${key}-1`)).toBeInTheDocument();
    }
    expect(screen.getByTestId("rnd-attachments-1")).toBeInTheDocument();
    expect(screen.getByTestId("rnd-save")).toBeDisabled();
    expect(screen.getByTestId("rnd-complete")).toBeEnabled();
  });

  describe("số bảng in thừa hưởng Số màu mực của Sales, +/− chỉnh tay", () => {
    const plateRows = () => [1, 2, 3, 4, 5, 6, 7].filter((p) => screen.queryByTestId(`rnd-plate-1-${p}`) !== null);
    const openPlates = async () => {
      await openRnd();
      await waitFor(() => expect(screen.getByTestId("rnd-field-productionPlan-1")).toHaveValue("In flexo"));
      fireEvent.click(screen.getByTestId("rnd-plates-toggle-1"));
    };
    const withColors = (n: number | null) => {
      state.detail = detail();
      (state.detail.lineItems![0] as { printColorCount?: number | null }).printColorCount = n;
    };

    it("Sales 2 màu → P1, P2; Sales 3 màu → P1, P2, P3", async () => {
      withColors(2);
      await openPlates();
      expect(plateRows()).toEqual([1, 2]);
      expect(screen.getByTestId("rnd-plate-count-1")).toHaveTextContent("P1–P2");
      cleanup();
      withColors(3);
      await openPlates();
      expect(plateRows()).toEqual([1, 2, 3]);
    });

    it("Sales 0 màu và không có dữ liệu bảng in → không có bảng nào, vẫn thêm được bằng +", async () => {
      withColors(0);
      state.rndByLine = { 1: savedRnd(1, { printPlates: [] }) };
      await openPlates();
      expect(plateRows()).toEqual([]);
      expect(screen.getByTestId("rnd-plate-remove-1")).toBeDisabled();
      fireEvent.click(screen.getByTestId("rnd-plate-add-1"));
      expect(plateRows()).toEqual([1]);
    });

    it("+ thêm P tiếp theo tới P7 thì khóa +; − bớt từ P cuối và xóa trắng dữ liệu của bảng bị bớt", async () => {
      withColors(3);
      await openPlates();
      for (let i = 0; i < 4; i += 1) fireEvent.click(screen.getByTestId("rnd-plate-add-1"));
      expect(plateRows()).toEqual([1, 2, 3, 4, 5, 6, 7]);
      expect(screen.getByTestId("rnd-plate-add-1")).toBeDisabled();
      fireEvent.change(screen.getByTestId("rnd-plate-1-7-anilox"), { target: { value: "600" } });
      fireEvent.click(screen.getByTestId("rnd-plate-remove-1"));
      fireEvent.click(screen.getByTestId("confirm-remove-ok"));
      expect(plateRows()).toEqual([1, 2, 3, 4, 5, 6]);
      expect(screen.getByTestId("rnd-plate-add-1")).toBeEnabled();
      // P7 bị bớt thì dữ liệu P7 bị xóa: lưu gửi P7 trống, thêm lại cũng trống.
      fireEvent.click(screen.getByTestId("rnd-plate-add-1"));
      expect(screen.getByTestId("rnd-plate-1-7-anilox")).toHaveValue("");
      fireEvent.change(screen.getByTestId("rnd-field-dieCost-1"), { target: { value: "1" } });
      fireEvent.click(screen.getByTestId("rnd-save"));
      await waitFor(() => expect(state.saveRnd).toHaveBeenCalledTimes(1));
      expect(sentBody().lineItems[0].printPlates?.[6]).toMatchObject({ plateNo: 7, anilox: null });
    });

    it("− trên bảng có dữ liệu thì hỏi xác nhận; Hủy giữ nguyên, Xóa mới xóa; bảng trống xóa ngay", async () => {
      withColors(2);
      await openPlates();
      fireEvent.click(screen.getByTestId("rnd-plate-remove-1"));
      expect(screen.queryByTestId("confirm-remove-ok")).toBeNull();
      expect(plateRows()).toEqual([1]);

      fireEvent.change(screen.getByTestId("rnd-plate-1-1-formulaComposition"), { target: { value: "Đỏ 70% + Vàng 30%" } });
      fireEvent.click(screen.getByTestId("rnd-plate-remove-1"));
      fireEvent.click(screen.getByTestId("confirm-remove-cancel"));
      expect(screen.queryByTestId("confirm-remove-ok")).toBeNull();
      expect(screen.getByTestId("rnd-plate-1-1-formulaComposition")).toHaveValue("Đỏ 70% + Vàng 30%");

      fireEvent.click(screen.getByTestId("rnd-plate-remove-1"));
      fireEvent.click(screen.getByTestId("confirm-remove-ok"));
      expect(plateRows()).toEqual([]);
    });

    it("bảng đã có dữ liệu không bị giấu dù Sales ít màu hơn (P2 có dữ liệu, Sales 1 màu → vẫn P1, P2)", async () => {
      withColors(1);
      state.rndByLine = {
        1: savedRnd(1, { printPlates: [{ plateNo: 1, colorSystem: "Đỏ" }, { plateNo: 2, colorSystem: "Xanh", trame: "60" }] }),
      };
      await openPlates();
      expect(plateRows()).toEqual([1, 2]);
    });

    it("chế độ chỉ xem (không phải R&D): không có nút +/−", async () => {
      state.groups = ["QA"];
      withColors(2);
      await openRnd();
      fireEvent.click(await screen.findByTestId("rnd-plates-toggle-1"));
      expect(plateRows()).toEqual([1, 2]);
      expect(screen.queryByTestId("rnd-plate-add-1")).toBeNull();
      expect(screen.queryByTestId("rnd-plate-remove-1")).toBeNull();
    });
  });

  it("một lần PUT /rnd cho mọi dòng: dòng chưa mở được GET trước, dòng dirty true, dòng khác false", async () => {
    state.detail = detail(2);
    state.rndByLine = { 1: savedRnd(), 2: savedRnd(2) };
    await openRnd();
    await waitFor(() => expect(screen.getByTestId("rnd-field-productionPlan-1")).toHaveValue("In flexo"));
    fireEvent.change(screen.getByTestId("rnd-field-dieCost-1"), { target: { value: "0" } });
    fireEvent.click(screen.getByTestId("rnd-plates-toggle-1"));
    fireEvent.change(screen.getByTestId("rnd-plate-1-2-trame"), { target: { value: "75" } });
    fireEvent.click(screen.getByTestId("rnd-save"));
    await waitFor(() => expect(state.saveRnd).toHaveBeenCalledTimes(1));
    expect(state.getRnd.mock.calls.map((c) => c[1])).toContain(2);
    const body = sentBody();
    expect(body.lineItems.map((l) => [l.lineNumber, l.includesRndDetail])).toEqual([
      [1, true],
      [2, false],
    ]);
    expect(body.lineItems[1]).toEqual({ lineNumber: 2, includesRndDetail: false });
    expect(body.lineItems[0].dieCost).toBe(0);
    expect(body.lineItems[0].printPlates?.[1]).toMatchObject({ plateNo: 2, trame: "75" });
    await waitFor(() => expect(state.applyDetail).toHaveBeenCalledTimes(1));
    expect(peekQuotationLineRnd(CODE, 1)?.dieCost).toBe(0);
  });

  it("luật R&D kiểm trên mọi dòng lúc Lưu: dòng chưa mở thiếu dữ liệu → banner lỗi, không PUT", async () => {
    state.detail = detail(2);
    state.rndByLine = { 1: savedRnd(), 2: { lineNumber: 2 } };
    await openRnd();
    await waitFor(() => expect(screen.getByTestId("rnd-field-productionPlan-1")).toHaveValue("In flexo"));
    fireEvent.change(screen.getByTestId("rnd-field-rndNote-1"), { target: { value: "ghi chú" } });
    fireEvent.click(screen.getByTestId("rnd-save"));
    await waitFor(() => expect(screen.getByTestId("rnd-error-banner")).toHaveTextContent("Dòng 2 — Nhập Chi phí bản in (số ≥ 0)"));
    expect(state.saveRnd).not.toHaveBeenCalled();
  });

  it("Hoàn thành: lưu dòng thay đổi rồi gọi complete; lỗi backend hiện ở banner", async () => {
    state.completeTask.mockRejectedValueOnce(
      new QuotationsApiError(400, "VALIDATION_ERROR", "Dòng 1 — Cần ít nhất 1 tệp đính kèm R&D"),
    );
    await openRnd();
    await waitFor(() => expect(screen.getByTestId("rnd-field-productionPlan-1")).toHaveValue("In flexo"));
    fireEvent.change(screen.getByTestId("rnd-field-productionPlan-1"), { target: { value: "PA mới" } });
    fireEvent.click(screen.getByTestId("rnd-complete"));
    await waitFor(() => expect(state.completeTask).toHaveBeenCalledWith(CODE));
    expect(state.saveRnd).toHaveBeenCalledTimes(1);
    expect(state.saveRnd.mock.invocationCallOrder[0]).toBeLessThan(state.completeTask.mock.invocationCallOrder[0]);
    await waitFor(() => expect(screen.getByTestId("rnd-error-banner")).toHaveTextContent("Cần ít nhất 1 tệp đính kèm R&D"));
  });

  describe("người có cả QA và R&D bấm Hoàn thành", () => {
    const openBoth = async () => {
      state.groups = ["QA", "R&D"];
      state.getQa.mockImplementation(async (_code: string, n: number) => ({
        lineNumber: n,
        runBurstStandard: "8",
        runCompressionStandard: "350",
        runMoistureResistance: "Chống thấm 2 mặt",
        runMoistureResistanceTc: 140,
        runPaperStructures: [{ paperTypes: ["K", "M", "K"], basisWeights: ["150", "115", "135"] }],
      }));
      await openRnd();
      fireEvent.click(screen.getByRole("button", { name: /Phân tích QA/ }));
      await waitFor(() => expect(screen.getByLabelText("Bục")).toHaveValue("8"));
      await waitFor(() => expect(screen.getByTestId("rnd-field-productionPlan-1")).toHaveValue("In flexo"));
    };

    it("lưu form QA trước khi gọi complete", async () => {
      await openBoth();
      fireEvent.change(screen.getByLabelText("Bục"), { target: { value: "9" } });
      fireEvent.click(screen.getByTestId("rnd-complete"));
      await waitFor(() => expect(state.completeTask).toHaveBeenCalledWith(CODE));
      expect(state.saveQa).toHaveBeenCalledTimes(1);
      expect((state.saveQa.mock.calls[0][1] as QaSaveRequest).lineItems[0].runBurstStandard).toBe("9");
      expect(state.saveQa.mock.invocationCallOrder[0]).toBeLessThan(state.completeTask.mock.invocationCallOrder[0]);
    });

    it("QA sai luật → hiện lỗi, không lưu và không complete", async () => {
      await openBoth();
      fireEvent.change(screen.getByLabelText("Bục"), { target: { value: " " } });
      fireEvent.change(screen.getByTestId("rnd-field-rndNote-1"), { target: { value: "ghi chú" } });
      fireEvent.click(screen.getByTestId("rnd-complete"));
      await waitFor(() => expect(screen.getByText(/Dòng 1 — Nhập Bục/)).toBeInTheDocument());
      expect(state.saveQa).not.toHaveBeenCalled();
      expect(state.saveRnd).not.toHaveBeenCalled();
      expect(state.completeTask).not.toHaveBeenCalled();
    });
  });

  it("Hoàn thành thành công: về danh sách báo giá, không cập nhật chi tiết", async () => {
    await openRnd();
    await waitFor(() => expect(screen.getByTestId("rnd-field-productionPlan-1")).toHaveValue("In flexo"));
    fireEvent.click(screen.getByTestId("rnd-complete"));
    await waitFor(() => expect(screen.getByTestId("quote-list-page")).toBeInTheDocument());
    expect(state.completeTask).toHaveBeenCalledWith(CODE);
    expect(state.applyDetail).not.toHaveBeenCalled();
  });

  it("Hoàn thành không gọi complete khi luật R&D sai", async () => {
    state.rndByLine = { 1: savedRnd(1, { productionPlan: null }) };
    await openRnd();
    await waitFor(() => expect(screen.getByTestId("rnd-field-dieCost-1")).toHaveValue("1500000"));
    fireEvent.click(screen.getByTestId("rnd-complete"));
    await waitFor(() => expect(screen.getByTestId("rnd-error-banner")).toHaveTextContent("Dòng 1 — Nhập Phương án sản xuất"));
    expect(state.completeTask).not.toHaveBeenCalled();
  });

  it("QA xem form R&D chỉ đọc: không có ô nhập R&D, không có Hoàn thành", async () => {
    state.groups = ["QA"];
    await openRnd();
    await waitFor(() => expect(screen.getByTestId("rnd-field-dieCost-1")).toHaveTextContent("1500000"));
    expect(screen.getByTestId("rnd-field-dieCost-1").tagName).not.toBe("INPUT");
    expect(screen.queryByTestId("rnd-complete")).toBeNull();
    expect(screen.queryByTestId("rnd-save")).toBeNull();
  });

  it("dòng R&D đang tải: shimmer, không ô nhập; tải xong mới có ô; lỗi tải → banner dòng + Thử lại", async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    state.getRnd.mockImplementationOnce(async () => {
      await gate;
      return savedRnd();
    });
    render(<MemoryRouter><QuoteQaPage /></MemoryRouter>);
    await act(async () => {
      fireEvent.click(within(screen.getByTestId("tech-form-block")).getByRole("button", { name: "Mở rộng dòng 1" }));
    });
    fireEvent.click(screen.getByTestId("rnd-analysis-toggle-1"));
    const body = screen.getByTestId("rnd-line-body-1");
    expect(body).toHaveAttribute("aria-busy", "true");
    expect(body.querySelectorAll("input, textarea, select")).toHaveLength(0);
    // Như form QA: từng field giữ chỗ (nhãn + icon) với shimmer, ⓘ hiện nhưng chưa bấm được.
    expect(screen.getByTestId("rnd-field-productionPlan-1")).toHaveAttribute("aria-busy", "true");
    expect(screen.getByTestId("rnd-field-dieCost-1")).toHaveAttribute("aria-busy", "true");
    expect(screen.getByTestId("rnd-field-palletLayers-1")).toBeInTheDocument();
    expect(screen.getByTestId("rnd-attachments-1")).toHaveAttribute("aria-busy", "true");
    fireEvent.click(screen.getByTestId("rnd-flute-toggle-1"));
    expect(screen.getByTestId("rnd-field-fluteKind-1")).toHaveAttribute("aria-busy", "true");
    expect(screen.getByTestId("rnd-field-fluteKind-1-info")).toBeDisabled();
    await act(async () => release());
    await waitFor(() => expect(screen.getByTestId("rnd-field-productionPlan-1")).toHaveValue("In flexo"));
    expect(screen.getByTestId("rnd-line-body-1")).not.toHaveAttribute("aria-busy");
  });

  it("lỗi GET R&D dòng: hiện lỗi dòng, Thử lại tải lại được", async () => {
    state.getRnd.mockRejectedValueOnce(new QuotationsApiError(500, "INTERNAL", "x"));
    render(<MemoryRouter><QuoteQaPage /></MemoryRouter>);
    await act(async () => {
      fireEvent.click(within(screen.getByTestId("tech-form-block")).getByRole("button", { name: "Mở rộng dòng 1" }));
    });
    await waitFor(() => expect(screen.getByTestId("rnd-line-error-1")).toHaveTextContent("Không tải được dữ liệu R&D dòng 1"));
    fireEvent.click(screen.getByTestId("rnd-line-retry-1"));
    fireEvent.click(await screen.findByTestId("rnd-analysis-toggle-1"));
    await waitFor(() => expect(screen.getByTestId("rnd-field-productionPlan-1")).toHaveValue("In flexo"));
  });

  it("đóng rồi mở lại dòng: giữ chữ đang gõ, không GET lại", async () => {
    await openRnd();
    await waitFor(() => expect(screen.getByTestId("rnd-field-productionPlan-1")).toHaveValue("In flexo"));
    fireEvent.change(screen.getByTestId("rnd-field-productionPlan-1"), { target: { value: "đang gõ" } });
    const gets = state.getRnd.mock.calls.length;
    await act(async () => {
      fireEvent.click(within(screen.getByTestId("tech-form-block")).getByRole("button", { name: "Thu gọn dòng 1" }));
    });
    await act(async () => {
      fireEvent.click(within(screen.getByTestId("tech-form-block")).getByRole("button", { name: "Mở rộng dòng 1" }));
    });
    fireEvent.click(screen.getByTestId("rnd-analysis-toggle-1"));
    expect(screen.getByTestId("rnd-field-productionPlan-1")).toHaveValue("đang gõ");
    expect(state.getRnd.mock.calls.length).toBe(gets);
    expect(screen.getByTestId("rnd-save")).toBeEnabled();
  });

  it("RND-E2 Lưu chỉ bật khi dirty: sửa → bật, sửa về giá trị cũ → tắt", async () => {
    await openRnd();
    await waitFor(() => expect(screen.getByTestId("rnd-field-productionPlan-1")).toHaveValue("In flexo"));
    const save = screen.getByTestId("rnd-save");
    expect(save).toBeDisabled();
    fireEvent.change(screen.getByTestId("rnd-field-rndNote-1"), { target: { value: "E2 ghi chú" } });
    expect(save).toBeEnabled();
    fireEvent.change(screen.getByTestId("rnd-field-rndNote-1"), { target: { value: "" } });
    expect(save).toBeDisabled();
  });

  it("RND-E4/E5 Trame chỉ 50…100 (bước 5); Anilox chỉ nhận số, tối đa 4; Phương án trống → lỗi, 0 PUT", async () => {
    await openRnd();
    await waitFor(() => expect(screen.getByTestId("rnd-field-productionPlan-1")).toHaveValue("In flexo"));
    fireEvent.click(screen.getByTestId("rnd-plates-toggle-1"));
    const trame = screen.getByTestId("rnd-plate-1-1-trame") as HTMLSelectElement;
    expect(Array.from(trame.options).map((o) => o.text).filter((t) => t !== "—")).toEqual(RND_TRAME_VALUES);
    expect(RND_TRAME_VALUES[0]).toBe("50");
    expect(RND_TRAME_VALUES.at(-1)).toBe("100");
    const anilox = screen.getByTestId("rnd-plate-1-2-anilox");
    fireEvent.change(anilox, { target: { value: "12a3456" } });
    expect(anilox).toHaveValue("1234");
    fireEvent.change(screen.getByTestId("rnd-field-productionPlan-1"), { target: { value: "   " } });
    fireEvent.click(screen.getByTestId("rnd-save"));
    await waitFor(() => expect(screen.getByTestId("rnd-error-banner")).toHaveTextContent("Dòng 1 — Nhập Phương án sản xuất"));
    expect(state.saveRnd).not.toHaveBeenCalled();
  });

  it("RND-E9 ⓘ Loại sóng hiện sóng của Sales; ảnh pallet đổi theo số thùng/lớp và số lớp", async () => {
    await openRnd();
    await waitFor(() => expect(screen.getByTestId("rnd-field-productionPlan-1")).toHaveValue("In flexo"));
    fireEvent.click(screen.getByTestId("rnd-flute-toggle-1"));
    expect(screen.getByTestId("rnd-field-fluteKind-1-info")).toHaveAttribute("aria-label", "Loại sóng - Yêu cầu từ khách: B");
    const img = () => screen.getByRole("img", { name: "Sơ đồ xếp pallet" });
    expect(img()).toHaveAttribute("src", expect.stringMatching(/pallet_12_thung_5_lop\.png$/));
    fireEvent.change(screen.getByTestId("rnd-field-palletLayers-1"), { target: { value: "7" } });
    expect(img()).toHaveAttribute("src", expect.stringMatching(/pallet_12_thung_7_lop\.png$/));
    fireEvent.change(screen.getByTestId("rnd-field-palletCartonsPerLayer-1"), { target: { value: "16" } });
    expect(img()).toHaveAttribute("src", expect.stringMatching(/pallet_16_thung_7_lop\.png$/));
  });

  it("RND-E10b đã có 8 tệp, chọn thêm 3 → toast giới hạn 10, chỉ tải 2 tệp", async () => {
    const att = (i: number) => ({
      id: `1:rnd:f${i}.pdf`, quotationId: CODE, cycleId: "c1", section: "rnd", fileName: `f${i}.pdf`, fileExtension: "pdf",
      mimeType: "application/pdf", fileSizeBytes: 10, storageKey: `k/f${i}.pdf`, uploadedBy: "r@b.vn", uploadedByRole: "R&D", uploadedAt: "2026-12-01T00:00:00Z",
    });
    state.rndByLine = { 1: savedRnd(1, { attachments: Array.from({ length: 8 }, (_, i) => att(i + 1)) as never }) };
    await openRnd();
    await waitFor(() => expect(screen.getByTestId("rnd-attachments-1")).toHaveTextContent("(8/10)"));
    const input = screen.getByTestId("rnd-attachments-1").querySelector("input[type=file]") as HTMLInputElement;
    const files = [1, 2, 3].map((i) => new File(["x"], `new${i}.pdf`, { type: "application/pdf" }));
    fireEvent.change(input, { target: { files } });
    await waitFor(() => expect(state.uploadFile).toHaveBeenCalledTimes(2));
    expect(state.showToast).toHaveBeenCalledWith("Chỉ được upload tối đa 10 files!", "error");
  });

  it("tệp R&D lấy từ attachments của GET …/line-items/{n}/rnd (như Sales), không gọi API danh sách riêng", async () => {
    state.rndByLine = {
      1: savedRnd(1, {
        attachments: [
          {
            id: "1:rnd:ban-ve.pdf",
            quotationId: CODE,
            cycleId: "c1",
            section: "rnd",
            fileName: "ban-ve.pdf",
            fileExtension: "pdf",
            mimeType: "application/pdf",
            fileSizeBytes: 10,
            storageKey: "k/ban-ve.pdf",
            uploadedBy: "r@b.vn",
            uploadedByRole: "R&D",
            uploadedAt: "2026-12-01T00:00:00Z",
          },
        ],
      }),
    };
    await openRnd();
    await waitFor(() => expect(screen.getByTestId("rnd-attachments-1")).toHaveTextContent("ban-ve.pdf"));
    expect(screen.getByTestId("rnd-attachments-1")).toHaveTextContent("(1/10)");
    // Khung tải lên dùng giới hạn R&D 10 tệp, không phải 5 mặc định.
    expect(screen.getByTestId("rnd-attachments-1")).toHaveTextContent("Tối đa 10 files");
    expect(screen.getAllByTestId("rnd-file-1")).toHaveLength(1);
    expect(screen.getByTestId("rnd-file-delete-1")).toBeInTheDocument();
    // Thẻ tệp giống form Sales (AttachmentItemCard): nhãn đuôi tệp, dung lượng, nút icon Tải xuống / Xóa.
    const card = screen.getByTestId("rnd-file-1");
    expect(card).toHaveTextContent("PDF");
    expect(card).toHaveTextContent("10 B");
    expect(screen.getByTestId("rnd-file-download-1")).toHaveAccessibleName("Tải xuống");
    expect(screen.getByTestId("rnd-file-delete-1")).toHaveAccessibleName("Xóa");
    expect(card).not.toHaveTextContent("r@b.vn");
    expect(state.getRnd).toHaveBeenCalledTimes(1);
    expect(state.listAttachments).not.toHaveBeenCalled();
  });
});
