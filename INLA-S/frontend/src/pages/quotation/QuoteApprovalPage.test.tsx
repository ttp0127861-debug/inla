import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { QuotationDetailResponse } from "../../api/quotations";

const state = vi.hoisted(() => ({ detail: {} as unknown, decide: vi.fn() }));

vi.mock("../../api/quotations", async (original) => ({
  ...(await original<typeof import("../../api/quotations")>()),
  directorDecision: state.decide,
}));
vi.mock("../../auth/AuthContext", () => ({
  useAuth: () => ({
    status: "authenticated",
    user: { email: "d@b.vn", username: "d@b.vn", name: "D", initials: "D", groups: ["DIRECTOR"], role: "DIRECTOR", level: "" },
  }),
}));
vi.mock("./quotationContext", async (original) => ({
  ...(await original<typeof import("./quotationContext")>()),
  useQuotationContext: () => ({ code: "QUO-261201-963-01", applyDetail: () => undefined, reload: async () => undefined }),
  useQuotationDetail: () => state.detail,
  useQuotationDetailWhenReady: () => state.detail,
}));

import { QuoteApprovalPage } from "./QuotePages";

function detail(): QuotationDetailResponse {
  return {
    quotation: {
      code: "QUO-261201-963-01",
      workflowStatus: "director_review",
      salesOwnerUsername: "s@b.vn",
      businessOutcome: "not_updated",
      createdAt: "2026-12-01T00:00:00Z",
    },
    executorConsolidation: { finalQuotationValue: 1250, vatRate: 8, paymentTerms: "Net 30" },
    lineItems: [
      { lineNumber: 1, itemName: "A", fluteType: "B", quantity: 100, unitPrice: 12 },
      { lineNumber: 2, itemName: "B", fluteType: "B", quantity: 50, unitPrice: 10 },
    ],
    tasks: [{ taskType: "director_review", taskStatus: "in_progress" }],
  } as unknown as QuotationDetailResponse;
}

describe("director decision body", () => {
  afterEach(cleanup);
  beforeEach(() => {
    state.detail = detail();
    state.decide.mockReset();
    state.decide.mockResolvedValue(detail());
  });

  it("approve sends lines for every line number", async () => {
    render(<MemoryRouter><QuoteApprovalPage /></MemoryRouter>);
    fireEvent.click(screen.getByRole("button", { name: /phê duyệt báo giá/i }));
    await waitFor(() => expect(state.decide).toHaveBeenCalledTimes(1));
    const body = state.decide.mock.calls[0][1];
    expect(body).not.toHaveProperty("decision");
    expect(body.lines.map((l: { lineNumber: number }) => l.lineNumber)).toEqual([1, 2]);
    expect(body.lines.every((l: { decision: string }) => l.decision === "approved")).toBe(true);
  });

  it("reject without reason does not call the API", () => {
    render(<MemoryRouter><QuoteApprovalPage /></MemoryRouter>);
    fireEvent.click(screen.getByRole("button", { name: /từ chối báo giá/i }));
    expect(state.decide).not.toHaveBeenCalled();
    expect(screen.getByText("Nhập lý do từ chối.")).toBeInTheDocument();
  });

  it("reject with reason marks every line rejected with the reason", async () => {
    render(<MemoryRouter><QuoteApprovalPage /></MemoryRouter>);
    const boxes = screen.getAllByRole("textbox");
    fireEvent.change(boxes[boxes.length - 1], { target: { value: "Giá cao" } });
    fireEvent.click(screen.getByRole("button", { name: /từ chối báo giá/i }));
    await waitFor(() => expect(state.decide).toHaveBeenCalledTimes(1));
    const { lines } = state.decide.mock.calls[0][1];
    expect(lines).toHaveLength(2);
    expect(lines.every((l: { decision: string; rejectionReason: string }) => l.decision === "rejected" && l.rejectionReason === "Giá cao")).toBe(true);
  });
});
