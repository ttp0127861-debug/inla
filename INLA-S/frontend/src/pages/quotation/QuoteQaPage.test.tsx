import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { QaLineDataRow, QuotationDetailResponse } from "../../api/quotations";
import { clearQuotationLineQaCache } from "../../lib/quotationLineQaCache";
import { clearQuotationLineSalesCache } from "../../lib/quotationLineSalesCache";
import { clearQuotationLineRndCache } from "../../lib/quotationLineRndCache";

const CODE = "QUO-261207-001-01";

const state = vi.hoisted(() => ({
  groups: ["QA"] as string[],
  detail: {} as unknown,
  qaRow: {} as unknown,
  putQa: vi.fn(),
  getQuotation: vi.fn(),
}));

vi.mock("../../api/quotations", async (original) => ({
  ...(await original<typeof import("../../api/quotations")>()),
  getQuotationLineItemQa: vi.fn(async () => state.qaRow),
  getQuotationLineItemRnd: vi.fn(async () => ({ lineNumber: 1 })),
  getQuotationLineItemSales: vi.fn(async () => ({
    lineNumber: 1,
    attachments: [],
    paperStructure1: "Kraft 150",
    paperStructure2: "Sóng B 115",
    paperStructure3: "Test 135",
    moistureResistance: "Chống thấm 2 mặt",
    moistureResistanceTc: 140,
  })),
  listAttachments: vi.fn(async () => ({
    attachments: [
      { id: "1:qa:qa-cu.pdf", fileName: "qa-cu.pdf", section: "qa", lineNumber: 1, uploadedBy: "qa@b.vn", uploadedAt: "2026-12-01T00:00:00Z" },
      { id: "1:rnd:rnd.pdf", fileName: "rnd.pdf", section: "rnd", lineNumber: 1, uploadedBy: "r@b.vn", uploadedAt: "2026-12-01T00:00:00Z" },
    ],
  })),
  putQuotationLineItemQa: state.putQa,
  getQuotation: state.getQuotation,
  getDevelopmentMinutes: vi.fn(async () => ({})),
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

import { QuoteFilesPage, QuoteQaPage } from "./QuotePages";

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

function savedQa(sets = 1): QaLineDataRow {
  return {
    lineNumber: 1,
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
    fireEvent.click(screen.getByRole("button", { name: "Mở rộng dòng 1" }));
  });
  fireEvent.click(screen.getByRole("button", { name: /Phân tích QA/ }));
  await waitFor(() => expect(screen.queryByDisplayValue("8") ?? screen.queryAllByText("8")[0] ?? null).not.toBeNull());
}

const saveButton = () => screen.getByRole("button", { name: /^lưu$/i });

describe("form QA (QUO-06)", () => {
  afterEach(cleanup);

  beforeEach(() => {
    clearQuotationLineQaCache();
    clearQuotationLineSalesCache();
    clearQuotationLineRndCache();
    state.groups = ["QA"];
    state.detail = detail();
    state.qaRow = savedQa();
    state.putQa.mockReset();
    state.putQa.mockImplementation(async (_code: string, _n: number, body: QaLineDataRow) => body);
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

  it("Lưu gửi lớp 1..N và các field mới; không có field đã xóa", async () => {
    await openLine();
    fireEvent.change(screen.getByLabelText("Bục"), { target: { value: "9" } });
    fireEvent.click(saveButton());
    await waitFor(() => expect(state.putQa).toHaveBeenCalledTimes(1));
    const body = state.putQa.mock.calls[0][2] as QaLineDataRow;
    expect(body.runBurstStandard).toBe("9");
    expect(body.runMoistureResistance).toBe("Chống thấm 2 mặt");
    expect(body.runMoistureResistanceTc).toBe(140);
    expect(body.runPaperStructures?.[0].paperTypes).toEqual(["K", "M", "K"]);
    expect(body).not.toHaveProperty("qualityAssessmentResult");
    expect(body).not.toHaveProperty("runFacePaperType");
  });

  it("thiếu dữ liệu bắt buộc → Lưu tắt", async () => {
    await openLine();
    fireEvent.change(screen.getByLabelText("Nén"), { target: { value: " " } });
    expect(saveButton()).toBeDisabled();
  });

  it("hiện N cột lớp giấy cho mỗi kết cấu", async () => {
    await openLine();
    expect(screen.getAllByLabelText(/Lớp sóng \d — loại giấy/)).toHaveLength(3);
    expect(screen.queryByLabelText("Lớp sóng 4 — loại giấy")).toBeNull();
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

  it("Không chống thấm → ô TC chỉ xem, payload TC null", async () => {
    await openLine();
    fireEvent.change(screen.getByLabelText("Chống thấm"), { target: { value: "Không chống thấm" } });
    expect(screen.queryByLabelText("TC chống thấm")).toBeNull();
    fireEvent.click(saveButton());
    await waitFor(() => expect(state.putQa).toHaveBeenCalledTimes(1));
    expect((state.putQa.mock.calls[0][2] as QaLineDataRow).runMoistureResistanceTc).toBeNull();
  });
});

describe("tệp đính kèm QA (QUO-06)", () => {
  afterEach(cleanup);

  it.each([["QA"], ["R&D"], ["SALES"]])("%s không thấy file section qa cũ; QA không có phân vùng upload", async (group) => {
    state.groups = [group];
    state.detail = detail();
    render(<MemoryRouter><QuoteFilesPage /></MemoryRouter>);
    await waitFor(() => expect(screen.getByText("rnd.pdf")).toBeInTheDocument());
    expect(screen.queryByText("qa-cu.pdf")).toBeNull();
    const sectionSelect = screen.getByLabelText("Phân vùng upload");
    expect(sectionSelect.querySelector('option[value="qa"]')).toBeNull();
  });
});
