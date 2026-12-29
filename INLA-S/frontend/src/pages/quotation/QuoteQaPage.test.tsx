import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { QaLineDataRow, QaSaveRequest, QuotationDetailResponse } from "../../api/quotations";
import { clearQuotationLineQaCache, peekQuotationLineQa } from "../../lib/quotationLineQaCache";
import { clearQuotationLineSalesCache, fetchQuotationLineSalesCached } from "../../lib/quotationLineSalesCache";
import { clearQuotationLineRndCache } from "../../lib/quotationLineRndCache";

const CODE = "QUO-261207-001-01";

const state = vi.hoisted(() => ({
  groups: ["QA"] as string[],
  detail: {} as unknown,
  qaRow: {} as unknown,
  /** QA đã lưu theo dòng (khác dòng 1); thiếu → `qaRow`. */
  qaByLine: {} as Record<number, unknown>,
  saveQa: vi.fn(),
  getSales: vi.fn(),
  getQa: vi.fn(),
  putLineQa: vi.fn(),
  getQuotation: vi.fn(),
}));

vi.mock("../../api/quotations", async (original) => ({
  ...(await original<typeof import("../../api/quotations")>()),
  getQuotationLineItemQa: state.getQa,
  getQuotationLineItemRnd: vi.fn(async () => ({ lineNumber: 1 })),
  getQuotationLineItemSales: state.getSales,
  saveQuotationQa: state.saveQa,
  // Route ghi theo dòng đã bỏ: nếu code còn gọi, test bắt được.
  putQuotationLineItemQa: state.putLineQa,
  getQuotation: state.getQuotation,
}));
vi.mock("../../auth/AuthContext", () => ({
  useAuth: () => ({
    status: "authenticated",
    user: { email: "qa@b.vn", username: "qa@b.vn", name: "Q", initials: "Q", groups: state.groups, role: state.groups[0], level: "" },
  }),
}));
vi.mock("./quotationContext", async (original) => ({
  ...(await original<typeof import("./quotationContext")>()),
  useQuotationContext: () => ({ code: CODE, applyDetail: () => undefined, reload: async () => undefined }),
  useQuotationDetail: () => state.detail,
  useQuotationDetailWhenReady: () => state.detail,
}));

import { QuoteQaPage } from "./QuotePages";

function detail(): QuotationDetailResponse {
  return {
    quotation: {
      code: CODE,
      workflowStatus: "qa_rnd_review",
      salesOwnerUsername: "s@b.vn",
      businessOutcome: "not_updated",
      createdAt: "2026-12-01T00:00:00Z",
      currentCycleId: "c1",
    },
    lineItems: [{ lineNumber: 1, itemName: "Thùng A", fluteType: "B", quantity: 100, layerCount: 3 }],
    tasks: [],
  } as unknown as QuotationDetailResponse;
}

function salesOf(lineNumber: number) {
  return {
    lineNumber,
    attachments: [],
    paperStructure1: "Kraft 150",
    paperStructure2: "Sóng B 115",
    paperStructure3: "Test 135",
    moistureResistance: "Chống thấm 2 mặt",
    moistureResistanceTc: 140,
  };
}

function savedQa(sets = 1, lineNumber = 1): QaLineDataRow {
  return {
    lineNumber,
    runBurstStandard: "8",
    runCompressionStandard: "350",
    runMoistureResistance: "Chống thấm 2 mặt",
    runMoistureResistanceTc: 140,
    runPaperStructures: Array.from({ length: sets }, () => ({
      paperTypes: ["K", "M", "K", "", "", "", ""],
      basisWeights: ["150", "115", "135", "", "", "", ""],
    })),
  };
}

async function openLine() {
  render(<MemoryRouter><QuoteQaPage /></MemoryRouter>);
  await act(async () => {
    fireEvent.click(within(screen.getByTestId("tech-form-block")).getByRole("button", { name: "Mở rộng dòng 1" }));
  });
  fireEvent.click(screen.getByRole("button", { name: /Phân tích QA/ }));
  await waitFor(() => expect(screen.queryByDisplayValue("8") ?? screen.queryAllByText("8")[0] ?? null).not.toBeNull());
}

/** Báo giá 2 dòng: dòng 2 năm lớp, chưa mở. */
function twoLineDetail(): QuotationDetailResponse {
  const d = detail();
  d.lineItems = [
    ...d.lineItems,
    { lineNumber: 2, itemName: "Thùng B", fluteType: "C", quantity: 50, layerCount: 5 },
  ] as QuotationDetailResponse["lineItems"];
  return d;
}

/** QA đã lưu hợp lệ cho dòng 5 lớp. */
function savedQa5(lineNumber = 2): QaLineDataRow {
  return {
    ...savedQa(1, lineNumber),
    runPaperStructures: [
      { paperTypes: ["K", "M", "K", "M", "K", "", ""], basisWeights: ["150", "115", "135", "115", "150", "", ""] },
    ],
  };
}

const saveButton = () => screen.getByRole("button", { name: /^lưu$/i });

/** Dòng `n` trong body của lần PUT /qa đầu tiên. */
function sentLine(n: number): QaLineDataRow {
  const body = state.saveQa.mock.calls[0][1] as QaSaveRequest;
  const line = body.lineItems.find((l) => l.lineNumber === n);
  if (!line) throw new Error(`body thiếu dòng ${n}`);
  return line;
}

describe("form QA (QUO-06)", () => {
  afterEach(cleanup);

  beforeEach(() => {
    clearQuotationLineQaCache();
    clearQuotationLineSalesCache();
    clearQuotationLineRndCache();
    state.groups = ["QA"];
    state.detail = detail();
    state.qaRow = savedQa();
    state.getQa.mockReset();
    state.qaByLine = {};
    state.getQa.mockImplementation(async (_code: string, n: number) => state.qaByLine[n] ?? state.qaRow);
    state.getSales.mockReset();
    state.getSales.mockImplementation(async (_code: string, n: number) => salesOf(n));
    state.putLineQa.mockReset();
    state.saveQa.mockReset();
    // Server trả dữ liệu đã lưu của các dòng gửi `includesQaDetail: true`.
    state.saveQa.mockImplementation(async (_code: string, body: QaSaveRequest) => ({
      lineItems: body.lineItems
        .filter((line) => line.includesQaDetail)
        .map(({ includesQaDetail: _flag, ...row }) => row),
    }));
    state.getQuotation.mockReset();
    state.getQuotation.mockResolvedValue(detail());
  });

  it("Lưu chỉ bật khi form khác bản đã lưu; sửa về giá trị cũ thì tắt lại", async () => {
    await openLine();
    expect(saveButton()).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Bục"), { target: { value: "9" } });
    expect(saveButton()).toBeEnabled();
    fireEvent.change(screen.getByLabelText("Bục"), { target: { value: "8" } });
    expect(saveButton()).toBeDisabled();
  });

  it("đã sửa mà chưa lưu: đóng tab bị hỏi; sửa về giá trị cũ thì không", async () => {
    const blocked = () => {
      const event = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    };
    await openLine();
    expect(blocked()).toBe(false);
    fireEvent.change(screen.getByLabelText("Bục"), { target: { value: "9" } });
    expect(blocked()).toBe(true);
    fireEvent.change(screen.getByLabelText("Bục"), { target: { value: "8" } });
    expect(blocked()).toBe(false);
  });

  it("Lưu gửi lớp 1..N và các field mới; không có field đã xóa", async () => {
    await openLine();
    fireEvent.change(screen.getByLabelText("Bục"), { target: { value: "9" } });
    fireEvent.click(saveButton());
    await waitFor(() => expect(state.saveQa).toHaveBeenCalledTimes(1));
    const body = sentLine(1);
    expect(body.runBurstStandard).toBe("9");
    expect(body.runMoistureResistance).toBe("Chống thấm 2 mặt");
    expect(body.runMoistureResistanceTc).toBe(140);
    expect(body.runPaperStructures?.[0].paperTypes).toEqual(["K", "M", "K"]);
    expect(body).not.toHaveProperty("qualityAssessmentResult");
    expect(body).not.toHaveProperty("runFacePaperType");
  });

  it("thiếu dữ liệu bắt buộc → Lưu vẫn bật; bấm Lưu hiện lỗi, không gọi PUT", async () => {
    await openLine();
    fireEvent.change(screen.getByLabelText("Bục"), { target: { value: "9" } });
    fireEvent.change(screen.getByLabelText("Nén"), { target: { value: " " } });
    expect(saveButton()).toBeEnabled();
    fireEvent.click(saveButton());
    await waitFor(() => expect(screen.getByText(/Dòng 1 — Nhập Nén/)).toBeInTheDocument());
    expect(state.saveQa).not.toHaveBeenCalled();
  });

  it("TC chống thấm đọc số như Sales: «1a» bị chặn, «1,5» gửi 1.5", async () => {
    await openLine();
    fireEvent.change(screen.getByLabelText("TC chống thấm"), { target: { value: "1a" } });
    fireEvent.click(saveButton());
    await waitFor(() => expect(screen.getByText(/Dòng 1 — Nhập TC chống thấm \(lớn hơn 0\)/)).toBeInTheDocument());
    expect(state.saveQa).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText("TC chống thấm"), { target: { value: "1,5" } });
    fireEvent.click(saveButton());
    await waitFor(() => expect(state.saveQa).toHaveBeenCalledTimes(1));
    expect(sentLine(1).runMoistureResistanceTc).toBe(1.5);
  });

  it("có ô Trọng lượng, Nén cạnh, Góc trượt, Ghi chú và gửi chúng khi Lưu", async () => {
    await openLine();
    fireEvent.change(screen.getByLabelText("Trọng lượng"), { target: { value: "420" } });
    fireEvent.change(screen.getByLabelText("Nén cạnh"), { target: { value: "6.5" } });
    fireEvent.change(screen.getByLabelText("Góc trượt"), { target: { value: "30" } });
    fireEvent.change(screen.getByLabelText("Ghi chú"), { target: { value: "ghi chú QA" } });
    fireEvent.click(saveButton());
    await waitFor(() => expect(state.saveQa).toHaveBeenCalledTimes(1));
    const body = sentLine(1);
    expect(body.runWeightLimitStandard).toBe("420");
    expect(body.runEdgeCrushStandard).toBe("6.5");
    expect(body.runSlipAngleStandard).toBe("30");
    expect(body.runQaNote).toBe("ghi chú QA");
  });

  it("Lưu thành công → Lưu tắt lại", async () => {
    await openLine();
    fireEvent.change(screen.getByLabelText("Bục"), { target: { value: "9" } });
    fireEvent.click(saveButton());
    await waitFor(() => expect(state.getQuotation).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(saveButton()).toBeDisabled());
  });

  it("Lưu tự tải dòng chưa mở (GET Sales + QA), kiểm hợp lệ rồi mới PUT", async () => {
    state.detail = twoLineDetail();
    state.qaByLine = { 2: savedQa5() };
    await openLine();
    expect(state.getQa.mock.calls.some(([, n]) => n === 2)).toBe(false);
    fireEvent.change(screen.getByLabelText("Bục"), { target: { value: "9" } });
    fireEvent.click(saveButton());
    await waitFor(() => expect(state.saveQa).toHaveBeenCalledTimes(1));
    expect(state.getSales.mock.calls.some(([, n]) => n === 2)).toBe(true);
    expect(state.getQa.mock.calls.some(([, n]) => n === 2)).toBe(true);
    const body = state.saveQa.mock.calls[0][1] as QaSaveRequest;
    expect(body.lineItems.map((l) => [l.lineNumber, l.includesQaDetail])).toEqual([
      [1, true],
      [2, false],
    ]);
  });

  it("dòng chưa mở không hợp lệ (chưa có QA, prefill chưa đủ) → hiện lỗi dòng đó, không PUT", async () => {
    state.detail = twoLineDetail();
    state.qaByLine = { 2: { lineNumber: 2 } };
    await openLine();
    fireEvent.change(screen.getByLabelText("Bục"), { target: { value: "9" } });
    fireEvent.click(saveButton());
    await waitFor(() => expect(screen.getByText(/Dòng 2 — /)).toBeInTheDocument());
    expect(state.saveQa).not.toHaveBeenCalled();
  });

  it("không tải được dòng chưa mở → báo lỗi, không PUT", async () => {
    state.detail = twoLineDetail();
    state.getQa.mockImplementation(async (_code: string, n: number) => {
      if (n === 2) throw new Error("mạng lỗi");
      return state.qaRow;
    });
    await openLine();
    fireEvent.change(screen.getByLabelText("Bục"), { target: { value: "9" } });
    fireEvent.click(saveButton());
    await waitFor(() => expect(screen.getByText(/Không tải được dữ liệu QA dòng 2/)).toBeInTheDocument());
    expect(state.saveQa).not.toHaveBeenCalled();
  });

  it("hiện N cột lớp giấy cho mỗi kết cấu", async () => {
    await openLine();
    expect(screen.getAllByLabelText(/Lớp sóng \d — loại giấy/)).toHaveLength(3);
    expect(screen.queryByLabelText("Lớp sóng 4 — loại giấy")).toBeNull();
  });

  it.each([2, 5, 7])("QA-D2 dòng %i lớp hiện đúng %i cột lớp giấy, không có cột thừa", async (layers) => {
    state.detail = detail();
    (state.detail as QuotationDetailResponse).lineItems[0] = { lineNumber: 1, itemName: "Thùng A", fluteType: "B", quantity: 100, layerCount: layers } as never;
    await openLine();
    expect(screen.getAllByLabelText(/Lớp sóng \d — loại giấy/)).toHaveLength(layers);
    expect(screen.queryByLabelText(`Lớp sóng ${layers + 1} — loại giấy`)).toBeNull();
  });

  it("QA-D7 Chống thấm đúng 4 lựa chọn theo thứ tự", async () => {
    await openLine();
    const options = Array.from((screen.getByLabelText("Chống thấm") as HTMLSelectElement).options).map((o) => o.text);
    expect(options).toEqual(["Không chống thấm", "Chống thấm mặt ngoài", "Chống thấm mặt trong", "Chống thấm 2 mặt"]);
  });

  it("đủ 5 kết cấu → nút thêm bị tắt; kết cấu cuối không xóa được", async () => {
    state.qaRow = savedQa(5);
    await openLine();
    expect(screen.getByRole("button", { name: "Thêm kết cấu giấy" })).toBeDisabled();
    state.qaRow = savedQa(1);
    cleanup();
    clearQuotationLineQaCache();
    await openLine();
    expect(screen.getByRole("button", { name: "Thêm kết cấu giấy" })).toBeEnabled();
    expect(screen.queryByRole("button", { name: "Xóa" })).toBeNull();
  });

  it("Xóa kết cấu có dữ liệu thì hỏi xác nhận; Hủy giữ nguyên; kết cấu trống xóa ngay", async () => {
    await openLine();
    fireEvent.click(screen.getByTestId("qa-paper-add-1"));
    fireEvent.click(screen.getByTestId("qa-paper-remove-1-2"));
    expect(screen.queryByTestId("confirm-remove-ok")).toBeNull();
    expect(screen.queryByTestId("qa-paper-set-1-2")).toBeNull();

    fireEvent.click(screen.getByTestId("qa-paper-add-1"));
    fireEvent.click(screen.getByTestId("qa-paper-remove-1-1"));
    fireEvent.click(screen.getByTestId("confirm-remove-cancel"));
    expect(screen.queryByTestId("confirm-remove-ok")).toBeNull();
    expect(screen.getByTestId("qa-paper-type-1-1-1")).toHaveValue("K");
    expect(screen.getByTestId("qa-paper-set-1-2")).toBeInTheDocument();

    fireEvent.click(screen.getByTestId("qa-paper-remove-1-1"));
    fireEvent.click(screen.getByTestId("confirm-remove-ok"));
    expect(screen.queryByTestId("qa-paper-set-1-2")).toBeNull();
    expect(screen.getByTestId("qa-paper-type-1-1-1")).toHaveValue("");
  });

  it.each([
    [["QA"], true],
    [["R&D"], false],
    [["QA", "R&D"], false],
  ])("ghi chú ai hoàn thành bước QA / R&D: nhóm %j → %s", (groups, shown) => {
    state.groups = groups;
    render(<MemoryRouter><QuoteQaPage /></MemoryRouter>);
    expect(screen.queryByText(/R&D sẽ bấm Hoàn thành để chuyển báo giá sang bước Tổng hợp/) !== null).toBe(shown);
    expect(screen.queryByRole("button", { name: "Hoàn thành" }) !== null).toBe(groups.includes("R&D"));
  });

  it("không còn ô Kết quả đánh giá, Yêu cầu chất lượng, KCG; QA không có nút Hoàn thành", async () => {
    await openLine();
    expect(screen.queryByText(/Kết quả đánh giá chất lượng/)).toBeNull();
    expect(screen.queryByText(/Yêu cầu chất lượng/)).toBeNull();
    expect(screen.queryByText(/KCG/)).toBeNull();
    expect(screen.queryByRole("button", { name: /hoàn thành/i })).toBeNull();
  });

  it.each([["QA"], ["R&D"]])("ⓘ hiện ở cả chế độ sửa và xem (%s)", async (group) => {
    state.groups = [group];
    await openLine();
    expect(screen.getByRole("button", { name: "Bục - Yêu cầu từ khách: NA" })).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Kết cấu giấy 1 - Yêu cầu từ khách: Lớp 1: Kraft 150 · Lớp 2: Sóng B 115 · Lớp 3: Test 135" }),
    ).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "TC chống thấm - Yêu cầu từ khách: Chống thấm 2 mặt — 140" })).toHaveLength(1);
    expect(screen.getAllByRole("button", { name: /^Chống thấm - Yêu cầu từ khách: Chống thấm 2 mặt — 140$/ })).toHaveLength(1);
    expect(screen.queryByRole("button", { name: /^Góc trượt - / })).toBeNull();
  });

  it("chỉ xem: TC chống thấm hiện giá trị rồi đơn vị «(s)» liền kề, như các field QA khác", async () => {
    state.groups = ["R&D"];
    await openLine();
    const field = screen.getByTestId("qa-field-runMoistureResistanceTc-1");
    const value = within(field).getByText("140");
    expect(value.nextElementSibling?.textContent).toBe("(s)");
    // Cùng khung với «Góc trượt» (giá trị → đơn vị): giá trị không giãn hết chiều ngang.
    expect(value.className).not.toMatch(/flex-1/);
    const slipValue = within(screen.getByTestId("qa-field-runSlipAngleStandard-1")).getByText("(độ)").previousElementSibling;
    expect(value.className).toBe(slipValue?.className);
  });

  it.each([["QA", true], ["R&D", false]])("testid SIT ở chế độ %s (sửa = %s)", async (group, editable) => {
    state.groups = [group];
    await openLine();
    expect(screen.getByTestId("qa-line-1")).toBeInTheDocument();
    expect(screen.getByTestId("qa-line-body-1")).toBeInTheDocument();
    expect(screen.getByTestId("qa-analysis-toggle-1")).toBeInTheDocument();
    for (const key of ["runBurstStandard", "runCompressionStandard", "runMoistureResistance", "runMoistureResistanceTc", "runQaNote"]) {
      expect(screen.getByTestId(`qa-field-${key}-1`)).toBeInTheDocument();
    }
    expect(screen.getByTestId("qa-paper-set-1-1")).toBeInTheDocument();
    expect(screen.getByTestId("qa-paper-info-1-1")).toBeInTheDocument();
    expect(screen.queryByTestId("qa-paper-type-1-1-4")).toBeNull();
    const type1 = screen.getByTestId("qa-paper-type-1-1-1");
    const weight3 = screen.getByTestId("qa-paper-weight-1-1-3");
    if (editable) {
      expect(type1).toHaveValue("K");
      expect(weight3).toHaveValue("135");
      expect(screen.getByTestId("qa-paper-add-1")).toBeEnabled();
      expect(screen.getByTestId("qa-save")).toBeInTheDocument();
    } else {
      expect(type1).toHaveTextContent("K");
      expect(weight3).toHaveTextContent("135");
      expect(screen.queryByTestId("qa-paper-add-1")).toBeNull();
    }
  });

  it("Không chống thấm → ô TC chỉ xem, payload TC null", async () => {
    await openLine();
    fireEvent.change(screen.getByLabelText("Chống thấm"), { target: { value: "Không chống thấm" } });
    expect(screen.queryByLabelText("TC chống thấm")).toBeNull();
    fireEvent.click(saveButton());
    await waitFor(() => expect(state.saveQa).toHaveBeenCalledTimes(1));
    expect(sentLine(1).runMoistureResistanceTc).toBeNull();
  });

  it("một lần PUT /qa gửi mọi dòng: dòng dirty true kèm field, dòng không đổi false; không gọi route theo dòng", async () => {
    state.detail = twoLineDetail();
    state.qaByLine = { 2: savedQa5() };
    await openLine();
    fireEvent.change(screen.getByLabelText("Bục"), { target: { value: "9" } });
    fireEvent.click(saveButton());
    await waitFor(() => expect(state.saveQa).toHaveBeenCalledTimes(1));
    const [code, body] = state.saveQa.mock.calls[0] as [string, QaSaveRequest];
    expect(code).toBe(CODE);
    expect(body.lineItems.map((l) => [l.lineNumber, l.includesQaDetail])).toEqual([
      [1, true],
      [2, false],
    ]);
    expect(body.lineItems[1]).toEqual({ lineNumber: 2, includesQaDetail: false });
    expect(body.lineItems[0].runBurstStandard).toBe("9");
    expect(state.putLineQa).not.toHaveBeenCalled();
  });

  it("Lưu xong: cache QA của dòng = response, không GET lại QA từng dòng", async () => {
    await openLine();
    const qaGets = state.getQa.mock.calls.length;
    fireEvent.change(screen.getByLabelText("Bục"), { target: { value: "9" } });
    fireEvent.click(saveButton());
    await waitFor(() => expect(state.getQuotation).toHaveBeenCalledTimes(1));
    expect(peekQuotationLineQa(CODE, 1)?.runBurstStandard).toBe("9");
    expect(state.getQa.mock.calls.length).toBe(qaGets);
  });
});

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

/** Mở dòng `n` và phần Phân tích QA, không chờ dữ liệu về. */
async function expandLine(n = 1) {
  await act(async () => {
    fireEvent.click(within(screen.getByTestId("tech-form-block")).getByRole("button", { name: `Mở rộng dòng ${n}` }));
  });
  fireEvent.click(within(screen.getByTestId(`qa-line-body-${n}`)).getByRole("button", { name: /Phân tích QA/ }));
}

describe("màn xem QA và chuyển trang sau Lưu", () => {
  afterEach(cleanup);

  beforeEach(() => {
    clearQuotationLineQaCache();
    clearQuotationLineSalesCache();
    clearQuotationLineRndCache();
    state.groups = ["QA"];
    state.detail = detail();
    state.qaRow = savedQa();
    state.getQa.mockReset();
    state.qaByLine = {};
    state.getQa.mockImplementation(async (_code: string, n: number) => state.qaByLine[n] ?? state.qaRow);
    state.getSales.mockReset();
    state.getSales.mockImplementation(async (_code: string, n: number) => salesOf(n));
    state.saveQa.mockReset();
    state.saveQa.mockImplementation(async (_code: string, body: QaSaveRequest) => ({
      lineItems: body.lineItems.filter((l) => l.includesQaDetail).map(({ includesQaDetail: _flag, ...row }) => row),
    }));
    state.getQuotation.mockReset();
    state.getQuotation.mockResolvedValue(detail());
  });

  it("QA bấm Lưu thành công → về menu công việc (/tasks)", async () => {
    render(
      <MemoryRouter initialEntries={["/qa"]}>
        <Routes>
          <Route path="/qa" element={<QuoteQaPage />} />
          <Route path="/tasks" element={<div data-testid="tasks-page" />} />
        </Routes>
      </MemoryRouter>,
    );
    await act(async () => {
      fireEvent.click(within(screen.getByTestId("tech-form-block")).getByRole("button", { name: "Mở rộng dòng 1" }));
    });
    fireEvent.click(screen.getByRole("button", { name: /Phân tích QA/ }));
    await waitFor(() => expect(screen.getByLabelText("Bục")).toHaveValue("8"));
    fireEvent.change(screen.getByLabelText("Bục"), { target: { value: "9" } });
    fireEvent.click(saveButton());
    await waitFor(() => expect(screen.getByTestId("tasks-page")).toBeInTheDocument());
    expect(state.saveQa).toHaveBeenCalledTimes(1);
  });

  it("QA lưu bị lỗi kiểm tra → ở lại form, không chuyển trang", async () => {
    render(
      <MemoryRouter initialEntries={["/qa"]}>
        <Routes>
          <Route path="/qa" element={<QuoteQaPage />} />
          <Route path="/tasks" element={<div data-testid="tasks-page" />} />
        </Routes>
      </MemoryRouter>,
    );
    await act(async () => {
      fireEvent.click(within(screen.getByTestId("tech-form-block")).getByRole("button", { name: "Mở rộng dòng 1" }));
    });
    fireEvent.click(screen.getByRole("button", { name: /Phân tích QA/ }));
    await waitFor(() => expect(screen.getByLabelText("Bục")).toHaveValue("8"));
    fireEvent.change(screen.getByLabelText("Bục"), { target: { value: " " } });
    fireEvent.click(saveButton());
    await waitFor(() => expect(screen.getByText(/Dòng 1 — Nhập Bục/)).toBeInTheDocument());
    expect(screen.queryByTestId("tasks-page")).toBeNull();
  });

  it("màn xem: QA chưa nhập gì → ô trống hiện «—», không lấy giá trị Sales", async () => {
    state.groups = ["R&D"];
    state.qaRow = { lineNumber: 1 };
    const d = detail();
    (d.lineItems as unknown as Array<Record<string, unknown>>)[0].burstWithDriverNote = "Sales bục";
    (d.lineItems as unknown as Array<Record<string, unknown>>)[0].compressionStrengthNote = "Sales nén";
    state.detail = d;
    state.getSales.mockImplementation(async (_code: string, n: number) => ({
      ...salesOf(n),
      burstWithDriverNote: "Sales bục",
      compressionStrengthNote: "Sales nén",
      productWeightG: 999,
    }));
    render(<MemoryRouter><QuoteQaPage /></MemoryRouter>);
    await act(async () => {
      fireEvent.click(within(screen.getByTestId("tech-form-block")).getByRole("button", { name: "Mở rộng dòng 1" }));
    });
    fireEvent.click(screen.getByRole("button", { name: /Phân tích QA/ }));
    await waitFor(() => expect(within(screen.getByTestId("qa-field-runBurstStandard-1")).getByText("—")).toBeInTheDocument());
    for (const key of ["runCompressionStandard", "runWeightLimitStandard", "runMoistureResistance", "runMoistureResistanceTc", "runQaNote"]) {
      expect(within(screen.getByTestId(`qa-field-${key}-1`)).getByText("—")).toBeInTheDocument();
    }
    expect(within(screen.getByTestId("qa-paper-type-1-1-1")).queryByText("Kraft 150")).toBeNull();
    expect(screen.getByTestId("qa-paper-type-1-1-1")).toHaveTextContent("—");
    expect(screen.queryByText("Sales bục")).toBeNull();
    expect(screen.queryByText("999")).toBeNull();
  });
});

describe("tải dòng QA khi mở dòng: shimmer, không mất chữ đã gõ", () => {
  afterEach(cleanup);

  beforeEach(() => {
    clearQuotationLineQaCache();
    clearQuotationLineSalesCache();
    clearQuotationLineRndCache();
    state.groups = ["QA"];
    state.detail = detail();
    state.qaByLine = {};
    state.getQa.mockReset();
    state.getSales.mockReset();
    state.getSales.mockImplementation(async (_code: string, n: number) => salesOf(n));
    state.saveQa.mockReset();
  });

  it("GET QA chưa về: không có ô nhập, ⓘ hiện nhưng chưa bấm được; về rồi mới nhập, sửa → Lưu bật", async () => {
    const qa = deferred<QaLineDataRow>();
    state.getQa.mockImplementation(() => qa.promise);
    render(<MemoryRouter><QuoteQaPage /></MemoryRouter>);
    await expandLine();
    const body = screen.getByTestId("qa-line-body-1");
    expect(body).toHaveAttribute("aria-busy", "true");
    expect(within(body).queryAllByRole("textbox")).toHaveLength(0);
    expect(within(body).queryByRole("combobox")).toBeNull();
    expect(screen.queryByTestId("qa-paper-add-1")).toBeNull();
    const info = within(body).getByRole("button", { name: /^Bục - Yêu cầu từ khách/ });
    expect(info).toBeDisabled();
    expect(screen.getByTestId("qa-paper-info-1-1")).toBeDisabled();

    await act(async () => qa.resolve(savedQa()));
    await waitFor(() => expect(screen.getByLabelText("Bục")).toHaveValue("8"));
    expect(screen.getByTestId("qa-line-body-1")).not.toHaveAttribute("aria-busy");
    expect(screen.getByRole("button", { name: /^Bục - Yêu cầu từ khách/ })).toBeEnabled();
    expect(saveButton()).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Góc trượt"), { target: { value: "30" } });
    expect(saveButton()).toBeEnabled();
  });

  it("GET Sales chưa về (QA đã về): dòng vẫn đang tải", async () => {
    const sales = deferred<ReturnType<typeof salesOf>>();
    state.getSales.mockImplementation(() => sales.promise);
    state.getQa.mockImplementation(async () => savedQa());
    render(<MemoryRouter><QuoteQaPage /></MemoryRouter>);
    await expandLine();
    expect(screen.getByTestId("qa-line-body-1")).toHaveAttribute("aria-busy", "true");
    expect(screen.queryByLabelText("Bục")).toBeNull();
    await act(async () => sales.resolve(salesOf(1)));
    await waitFor(() => expect(screen.getByLabelText("Bục")).toHaveValue("8"));
  });

  it("Sales đã tải trước (cache) → không GET Sales lại, chỉ GET QA", async () => {
    await fetchQuotationLineSalesCached(CODE, 1);
    state.getSales.mockClear();
    state.getQa.mockImplementation(async () => savedQa());
    render(<MemoryRouter><QuoteQaPage /></MemoryRouter>);
    await expandLine();
    await waitFor(() => expect(screen.getByLabelText("Bục")).toHaveValue("8"));
    expect(state.getSales).not.toHaveBeenCalled();
    expect(state.getQa).toHaveBeenCalledTimes(1);
  });

  it("tải lỗi: chỉ dòng lỗi báo lỗi + Thử lại, dòng khác vẫn sửa được; Thử lại thành công → hiện form", async () => {
    state.detail = twoLineDetail();
    let failLine1 = true;
    state.getQa.mockImplementation(async (_code: string, n: number) => {
      if (n === 1 && failLine1) throw new Error("mạng lỗi");
      return n === 2 ? savedQa5() : savedQa();
    });
    render(<MemoryRouter><QuoteQaPage /></MemoryRouter>);
    await act(async () => {
      fireEvent.click(within(screen.getByTestId("tech-form-block")).getByRole("button", { name: "Mở rộng dòng 1" }));
    });
    await waitFor(() => expect(screen.getByTestId("qa-line-error-1")).toHaveTextContent("Không tải được dữ liệu QA dòng 1"));
    expect(within(screen.getByTestId("qa-line-body-1")).queryAllByRole("textbox")).toHaveLength(0);

    await expandLine(2);
    await waitFor(() => expect(within(screen.getByTestId("qa-line-body-2")).getByLabelText("Bục")).toHaveValue("8"));
    expect(screen.queryByTestId("qa-line-error-2")).toBeNull();

    failLine1 = false;
    await act(async () => {
      fireEvent.click(screen.getByTestId("qa-line-retry-1"));
    });
    await waitFor(() => expect(screen.queryByTestId("qa-line-error-1")).toBeNull());
    fireEvent.click(within(screen.getByTestId("qa-line-body-1")).getByRole("button", { name: /Phân tích QA/ }));
    await waitFor(() => expect(within(screen.getByTestId("qa-line-body-1")).getByLabelText("Bục")).toHaveValue("8"));
  });

  it("R&D (chỉ xem) cũng thấy shimmer khi dòng đang tải", async () => {
    state.groups = ["R&D"];
    const qa = deferred<QaLineDataRow>();
    state.getQa.mockImplementation(() => qa.promise);
    render(<MemoryRouter><QuoteQaPage /></MemoryRouter>);
    await expandLine();
    expect(screen.getByTestId("qa-line-body-1")).toHaveAttribute("aria-busy", "true");
    expect(screen.queryByTestId("qa-paper-type-1-1-1")).toBeNull();
    await act(async () => qa.resolve(savedQa()));
    await waitFor(() => expect(screen.getByTestId("qa-paper-type-1-1-1")).toHaveTextContent("K"));
  });
});

describe("nút in form ở tab QA/R&D", () => {
  const DETAIL_STATUSES = ["draft", "cancelled", "qa_rnd_review", "executor_consolidation", "approved", "rejected", "closed"] as const;
  const SHOWN = new Set(["executor_consolidation", "approved", "rejected", "closed"]);

  beforeEach(() => {
    clearQuotationLineQaCache();
    clearQuotationLineSalesCache();
    clearQuotationLineRndCache();
    state.groups = ["QA"];
    state.qaRow = savedQa();
    state.qaByLine = {};
    state.getQa.mockReset();
    state.getQa.mockImplementation(async (_code: string, n: number) => state.qaByLine[n] ?? state.qaRow);
    state.getSales.mockReset();
    state.getSales.mockImplementation(async (_code: string, n: number) => salesOf(n));
  });
  afterEach(() => cleanup());

  it("một bảng SKU chung; nút in trong ô đầu header mở menu hai mục QA / R&D", () => {
    state.detail = { ...detail(), quotation: { ...detail().quotation, workflowStatus: "approved" } };
    render(<MemoryRouter><QuoteQaPage /></MemoryRouter>);
    const block = screen.getByTestId("tech-form-block");
    expect(within(block).getAllByRole("table")).toHaveLength(1);
    expect(screen.queryByTestId("rnd-line-1")).toBeNull();
    expect(within(block).getByTestId("qa-line-1")).toBeInTheDocument();
    const trigger = within(block).getByTestId("print-form-menu");
    expect(within(block).getAllByRole("columnheader")[0]).toContainElement(trigger);
    expect(screen.queryByTestId("print-form-qa")).toBeNull();
    fireEvent.click(trigger);
    const items = screen.getAllByRole("menuitem");
    expect(items.map((i) => i.textContent)).toEqual(["Quy định tiêu chuẩn kỹ thuật", "Quy định phương án sản xuất chuẩn"]);
    expect(screen.getByTestId("print-form-qa")).toBe(items[0]);
    expect(screen.getByTestId("print-form-rnd")).toBe(items[1]);
    expect(screen.queryByTestId("print-form-sales")).toBeNull();
    // Không còn cột «In» theo SKU.
    expect(screen.queryByRole("columnheader", { name: "In" })).toBeNull();
  });

  it.each(DETAIL_STATUSES)("trạng thái %s: nút in (menu QA + R&D) hiện/ẩn theo luật", (status) => {
    state.detail = { ...detail(), quotation: { ...detail().quotation, workflowStatus: status } };
    render(<MemoryRouter><QuoteQaPage /></MemoryRouter>);
    expect(screen.queryByTestId("print-form-menu") !== null).toBe(SHOWN.has(status));
    expect(screen.queryByTestId("print-form-sales")).toBeNull();
  });

  it("mở một dòng hiện cả Form QA và Form R&D của SKU đó (hai khối riêng, KHÔNG có tiêu đề «Form QA» / «Form R&D»: user đã yêu cầu bỏ nhiều lần, đừng thêm lại)", async () => {
    state.detail = detail();
    render(<MemoryRouter><QuoteQaPage /></MemoryRouter>);
    await act(async () => {
      fireEvent.click(within(screen.getByTestId("tech-form-block")).getByRole("button", { name: "Mở rộng dòng 1" }));
    });
    const qa = screen.getByTestId("qa-form-block");
    const rnd = screen.getByTestId("rnd-form-block");
    expect(screen.queryByTestId("qa-form-title")).toBeNull();
    expect(screen.queryByTestId("rnd-form-title")).toBeNull();
    expect(within(qa).queryByText("Form QA")).toBeNull();
    expect(within(rnd).queryByText("Form R&D")).toBeNull();
    expect(within(qa).getByTestId("qa-line-body-1")).toBeInTheDocument();
    expect(within(rnd).getByTestId("rnd-line-body-1")).toBeInTheDocument();
  });
});
