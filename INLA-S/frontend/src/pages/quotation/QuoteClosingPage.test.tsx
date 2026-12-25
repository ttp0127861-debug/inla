import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LineClosingData, QuotationDetailResponse, WorkflowStatus } from "../../api/quotations";

const state = vi.hoisted(() => ({
  groups: ["SALES"] as string[],
  email: "s@b.vn",
  detail: {} as unknown,
  close: vi.fn(),
  applyDetail: vi.fn(),
  getDetail: vi.fn(),
  prepare: vi.fn(),
  navigate: vi.fn(),
}));

vi.mock("../../api/quotations", async (original) => ({
  ...(await original<typeof import("../../api/quotations")>()),
  closeQuotation: state.close,
  getQuotation: state.getDetail,
  prepareResubmit: state.prepare,
}));
vi.mock("react-router-dom", async (original) => ({
  ...(await original<typeof import("react-router-dom")>()),
  useNavigate: () => state.navigate,
}));
vi.mock("../../auth/AuthContext", () => ({
  useAuth: () => ({
    status: "authenticated",
    user: { email: state.email, username: state.email, name: "A", initials: "A", groups: state.groups, role: state.groups[0], level: "" },
  }),
}));
vi.mock("./quotationContext", async (original) => ({
  ...(await original<typeof import("./quotationContext")>()),
  useQuotationContext: () => ({ code: "QUO-261201-963-001", applyDetail: state.applyDetail, reload: async () => undefined }),
  useQuotationDetail: () => state.detail,
  useQuotationDetailWhenReady: () => state.detail,
}));

import { QuoteClosingPage } from "./QuoteClosingPage";

const open = (unitPrice: number | null, extra: Partial<LineClosingData> = {}): LineClosingData => ({
  unitPrice,
  executorRejected: false,
  executorRejectionReason: null,
  won: null,
  actualUnitPrice: null,
  lostReason: null,
  ...extra,
});
const rejectedSku = (reason: string) => open(null, { executorRejected: true, executorRejectionReason: reason });

function detail(
  status: WorkflowStatus,
  lines: LineClosingData[] = [open(5200), rejectedSku("Không đủ máy"), open(7000)],
  businessOutcome = "not_updated",
): QuotationDetailResponse {
  return {
    quotation: {
      code: "QUO-261201-963-001",
      workflowStatus: status,
      salesOwnerUsername: "s@b.vn",
      businessOutcome,
      createdAt: "2026-12-01T00:00:00Z",
    },
    lineItems: lines.map((closingData, i) => ({
      lineNumber: i + 1,
      itemName: `Thùng ${i + 1}`,
      fluteType: "B",
      quantity: 100,
      closingData,
    })),
    tasks: [],
  } as unknown as QuotationDetailResponse;
}

const renderPage = () =>
  render(
    <MemoryRouter>
      <QuoteClosingPage />
    </MemoryRouter>,
  );
const byId = (id: string) => screen.getByTestId(id);
const maybe = (id: string) => screen.queryByTestId(id);
const submitButton = () => byId("closing-submit") as HTMLButtonElement;

describe("QUO-13 tab Kết quả", () => {
  afterEach(cleanup);
  beforeEach(() => {
    state.groups = ["SALES"];
    state.email = "s@b.vn";
    state.detail = detail("approved");
    state.close.mockReset();
    state.applyDetail.mockReset();
    state.close.mockResolvedValue(detail("closed"));
  });

  it("approved, Sales chủ: SKU có giá mặc định won + ô giá thực tế; SKU từ chối chỉ hiện Đã từ chối; Submit tắt khi thiếu giá", () => {
    renderPage();
    expect((byId("closing-won-1") as HTMLInputElement).checked).toBe(true);
    expect(byId("closing-won-label-1").textContent).toBe("won");
    expect(byId("closing-actual-price-1")).toBeTruthy();
    expect(byId("closing-unit-price-1").textContent).toContain("5.200");
    expect(byId("closing-rejected-2").textContent).toBe("Đã từ chối");
    expect(byId("closing-rejection-reason-2").textContent).toContain("Không đủ máy");
    expect(maybe("closing-won-2")).toBeNull();
    expect(submitButton().disabled).toBe(true);
    expect(byId("closing-line-1").textContent).toContain("Nhập giá bán thực tế");
    // Không còn danh sách «Chưa submit được» dưới form.
    expect(maybe("closing-hint")).toBeNull();
    expect(document.body.textContent).not.toContain("Chưa submit được");
  });

  it("bỏ tick → nhãn lost, ẩn ô giá, hiện ô lý do (bắt buộc); tick lại → won, ẩn lý do", () => {
    renderPage();
    fireEvent.click(byId("closing-won-3"));
    expect(byId("closing-won-label-3").textContent).toBe("lost");
    expect(maybe("closing-actual-price-3")).toBeNull();
    expect(byId("closing-lost-reason-3").tagName).toBe("TEXTAREA");
    expect(byId("closing-line-3").textContent).toContain("Nhập lý do lost");
    fireEvent.click(byId("closing-won-3"));
    expect(byId("closing-won-label-3").textContent).toBe("won");
    expect(maybe("closing-lost-reason-3")).toBeNull();
  });

  it("won: giá bán thực tế thấp hơn đơn giá EXECUTOR → lỗi dưới dòng và Submit tắt; bằng đơn giá thì hợp lệ", () => {
    renderPage();
    fireEvent.change(byId("closing-actual-price-1"), { target: { value: "5.199" } });
    fireEvent.change(byId("closing-actual-price-3"), { target: { value: "7000" } });
    expect(byId("closing-line-1").textContent).toContain("Giá bán thực tế phải ≥ đơn giá được duyệt. (5.200 VNĐ)");
    expect(submitButton().disabled).toBe(true);
    fireEvent.change(byId("closing-actual-price-1"), { target: { value: "5.200" } });
    expect(maybe("closing-hint")).toBeNull();
    expect(submitButton().disabled).toBe(false);
  });

  it("nhập đủ → Submit bật → hộp xác nhận → POST close với won / lost", async () => {
    renderPage();
    fireEvent.change(byId("closing-actual-price-1"), { target: { value: "5.300" } });
    fireEvent.click(byId("closing-won-3"));
    fireEvent.change(byId("closing-lost-reason-3"), { target: { value: "Khách chọn NCC khác" } });
    expect(maybe("closing-hint")).toBeNull();
    expect(submitButton().disabled).toBe(false);
    fireEvent.click(submitButton());
    expect(state.close).not.toHaveBeenCalled();
    fireEvent.click(byId("closing-confirm-submit"));
    await waitFor(() => expect(state.applyDetail).toHaveBeenCalled());
    // Một POST close; dùng luôn response, không GET lại chi tiết.
    expect(state.close).toHaveBeenCalledTimes(1);
    expect(state.getDetail).not.toHaveBeenCalled();
    expect(state.close).toHaveBeenCalledWith("QUO-261201-963-001", {
      lineItems: [
        { lineNumber: 1, won: true, actualUnitPrice: 5300 },
        { lineNumber: 3, won: false, lostReason: "Khách chọn NCC khác" },
      ],
    });
  });

  it("lỗi từ API hiện trong hộp xác nhận, không đóng hộp", async () => {
    const { QuotationsApiError } = await import("../../api/quotations");
    state.close.mockRejectedValue(new QuotationsApiError(409, "CONFLICT", "Sales closing task is not open."));
    renderPage();
    fireEvent.change(byId("closing-actual-price-1"), { target: { value: "5200" } });
    fireEvent.change(byId("closing-actual-price-3"), { target: { value: "7000" } });
    fireEvent.click(submitButton());
    fireEvent.click(byId("closing-confirm-submit"));
    await waitFor(() => expect(byId("closing-confirm").textContent).toContain("Sales closing task is not open."));
    expect(state.applyDetail).not.toHaveBeenCalled();
  });

  it("rejected, Sales chủ: chỉ xem; Kết thúc báo giá (xác nhận) gọi close không kèm dòng; Báo giá lại bật", async () => {
    state.detail = detail("rejected", [rejectedSku("Giá giấy tăng"), rejectedSku("Không đủ máy")]);
    state.close.mockResolvedValue(detail("closed"));
    renderPage();
    expect(maybe("closing-won-1")).toBeNull();
    expect(maybe("closing-submit")).toBeNull();
    expect(byId("closing-rejection-reason-1").textContent).toContain("Giá giấy tăng");
    expect((byId("closing-resubmit") as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(byId("closing-end"));
    fireEvent.click(byId("closing-confirm-submit"));
    await waitFor(() => expect(state.close).toHaveBeenCalledWith("QUO-261201-963-001", {}));
  });

  it("đang tải chi tiết: chỉ khung tiêu đề, chưa có nút", () => {
    state.detail = null;
    renderPage();
    expect(screen.getByRole("heading", { name: "Kết quả báo giá" })).toBeTruthy();
    expect(maybe("closing-resubmit")).toBeNull();
  });

  it("chi tiết mới về (tải lại): form chốt kết quả làm lại từ đầu", () => {
    state.detail = detail("approved");
    const view = renderPage();
    fireEvent.change(byId("closing-actual-price-1"), { target: { value: "5200" } });
    state.detail = detail("approved");
    view.rerender(
      <MemoryRouter>
        <QuoteClosingPage />
      </MemoryRouter>,
    );
    expect((byId("closing-actual-price-1") as HTMLInputElement).value).toBe("");
  });

  it("hộp xác nhận kết thúc: Hủy đóng hộp, không gọi close", () => {
    state.close.mockReset();
    state.detail = detail("rejected", [rejectedSku("x")]);
    renderPage();
    fireEvent.click(byId("closing-end"));
    fireEvent.click(screen.getByRole("button", { name: "Hủy" }));
    expect(maybe("closing-confirm")).toBeNull();
    expect(state.close).not.toHaveBeenCalled();
  });

  describe("Báo giá lại", () => {
    const openDialog = () => {
      state.prepare.mockReset();
      state.navigate.mockReset();
      state.applyDetail.mockReset();
      state.detail = detail("rejected", [rejectedSku("Giá giấy tăng")]);
      renderPage();
      fireEvent.click(byId("closing-resubmit"));
    };
    const type = (value: string) => fireEvent.change(byId("resubmit-reason"), { target: { value } });
    const confirm = () => fireEvent.click(byId("resubmit-confirm"));

    it.each([
      ["để trống", "", "Nhập lý do gửi lại"],
      ["chỉ khoảng trắng", "   \n ", "Nhập lý do gửi lại"],
      ["quá 2000 ký tự", "a".repeat(2001), "Lý do gửi lại tối đa 2000 ký tự"],
    ])("lý do %s: báo lỗi, không gọi API", (_, value, message) => {
      openDialog();
      expect(screen.queryByText(message)).toBeNull();
      type(value);
      confirm();
      expect(screen.getByText(message)).toBeTruthy();
      expect(state.prepare).not.toHaveBeenCalled();
    });

    it("lý do hợp lệ: gửi lý do đã cắt khoảng trắng, cập nhật chi tiết, mở form sửa nháp", async () => {
      openDialog();
      const draft = detail("draft");
      state.prepare.mockResolvedValue(draft);
      type("  Khách đổi giấy  ");
      confirm();
      await waitFor(() => expect(state.navigate).toHaveBeenCalledWith("/quotations/QUO-261201-963-001/edit"));
      expect(state.prepare).toHaveBeenCalledWith("QUO-261201-963-001", "Khách đổi giấy");
      expect(state.applyDetail).toHaveBeenCalledWith(draft);
    });

    it("lỗi API: hiện trong hộp, không chuyển trang, bấm lại được", async () => {
      const { QuotationsApiError } = await import("../../api/quotations");
      openDialog();
      state.prepare.mockRejectedValue(new QuotationsApiError(409, "CONFLICT", "Re-submit is only allowed from a rejected quotation."));
      type("x");
      confirm();
      await waitFor(() => expect(byId("resubmit-error").textContent).toBeTruthy());
      expect(state.navigate).not.toHaveBeenCalled();
      expect(state.applyDetail).not.toHaveBeenCalled();
      expect((byId("resubmit-confirm") as HTMLButtonElement).disabled).toBe(false);
    });

    it("đang gửi: bấm hai lần chỉ gọi API một lần", () => {
      openDialog();
      state.prepare.mockReturnValue(new Promise(() => {}));
      type("x");
      confirm();
      confirm();
      expect(state.prepare).toHaveBeenCalledTimes(1);
      expect((byId("resubmit-cancel") as HTMLButtonElement).disabled).toBe(true);
    });

    it("Hủy: đóng hộp, không gọi API", () => {
      openDialog();
      fireEvent.click(byId("resubmit-cancel"));
      expect(maybe("resubmit-dialog")).toBeNull();
      expect(state.prepare).not.toHaveBeenCalled();
    });
  });

  it.each([
    ["QA", "s@b.vn"],
    ["EXECUTOR", "s@b.vn"],
    ["ADMIN", "s@b.vn"],
    ["SALES", "other@b.vn"],
  ])("%s (%s) chỉ xem: không checkbox, không Submit / Kết thúc / Báo giá lại", (group, email) => {
    state.groups = [group];
    state.email = email;
    for (const status of ["approved", "rejected"] as const) {
      state.detail = detail(status);
      renderPage();
      for (const id of ["closing-won-1", "closing-actual-price-1", "closing-submit", "closing-end", "closing-resubmit"]) {
        expect(maybe(id), `${status} ${id}`).toBeNull();
      }
      expect(byId("closing-waiting")).toBeTruthy();
      cleanup();
    }
  });

  it("closed: mọi role chỉ xem kết quả won / lost, giá thực tế, lý do và kết quả báo giá", () => {
    state.detail = detail(
      "closed",
      [open(5200, { won: true, actualUnitPrice: 5100 }), rejectedSku("x"), open(7000, { won: false, lostReason: "Giá cao" })],
      "won",
    );
    renderPage();
    expect(byId("closing-result-1").textContent).toBe("won");
    expect(byId("closing-actual-price-view-1").textContent).toContain("5.100");
    expect(byId("closing-result-3").textContent).toBe("lost");
    expect(byId("closing-lost-reason-view-3").textContent).toContain("Giá cao");
    expect(screen.getByText("Thành công (Won)")).toBeTruthy();
    expect(maybe("closing-submit")).toBeNull();
  });

  it("chưa tới bước kết quả: chỉ báo chưa có kết quả", () => {
    state.detail = detail("executor_consolidation");
    renderPage();
    expect(byId("closing-not-ready")).toBeTruthy();
  });
});

describe("QUO-13 QA và R&D không xem đơn giá EXECUTOR", () => {
  afterEach(cleanup);

  it.each([["QA"], ["R&D"]])("%s: không có dòng «Đơn giá EXECUTOR»; SKU bị từ chối vẫn hiện «EXECUTOR từ chối»", (group) => {
    state.groups = [group];
    state.email = "x@b.vn";
    state.detail = detail("approved");
    renderPage();
    expect(maybe("closing-unit-price-1")).toBeNull();
    expect(maybe("closing-unit-price-3")).toBeNull();
    expect(byId("closing-unit-price-2").textContent).toBe("EXECUTOR từ chối");
    expect(screen.queryByText(/Đơn giá EXECUTOR/)).toBeNull();
  });

  it.each([["QA"], ["R&D"]])("%s: báo giá closed không hiện «Giá bán thực tế»", (group) => {
    state.groups = [group];
    state.email = "x@b.vn";
    state.detail = detail("closed", [open(5200, { won: true, actualUnitPrice: 5200 })], "won");
    renderPage();
    expect(byId("closing-result-1").textContent).toBe("won");
    expect(maybe("closing-actual-price-view-1")).toBeNull();
    expect(screen.queryByText(/Giá bán thực tế/)).toBeNull();
  });

  it("SALES chủ vẫn thấy đơn giá EXECUTOR", () => {
    state.groups = ["SALES"];
    state.email = "s@b.vn";
    state.detail = detail("approved");
    renderPage();
    expect(byId("closing-unit-price-1").textContent).toContain("5.200");
  });
});
