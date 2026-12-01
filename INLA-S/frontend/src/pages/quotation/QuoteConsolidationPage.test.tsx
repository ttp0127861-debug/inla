import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { QuotationDetailResponse } from "../../api/quotations";

const state = vi.hoisted(() => ({ groups: ["EXECUTOR"] as string[], detail: {} as unknown, save: vi.fn() }));

vi.mock("../../api/quotations", async (original) => ({
  ...(await original<typeof import("../../api/quotations")>()),
  updateExecutorConsolidation: state.save,
}));
vi.mock("../../auth/AuthContext", () => ({
  useAuth: () => ({
    status: "authenticated",
    user: { email: "a@b.vn", username: "a@b.vn", name: "A", initials: "A", groups: state.groups, role: state.groups[0], level: "" },
  }),
}));
vi.mock("./quotationContext", async (original) => ({
  ...(await original<typeof import("./quotationContext")>()),
  useQuotationContext: () => ({ code: "QUO-261201-963-01", applyDetail: () => undefined, reload: async () => undefined }),
  useQuotationDetail: () => state.detail,
  useQuotationDetailWhenReady: () => state.detail,
}));

import { QuoteApprovalPage, QuoteConsolidationPage } from "./QuotePages";

function detail(): QuotationDetailResponse {
  return {
    quotation: {
      code: "QUO-261201-963-01",
      workflowStatus: "executor_consolidation",
      salesOwnerUsername: "s@b.vn",
      businessOutcome: "not_updated",
      createdAt: "2026-12-01T00:00:00Z",
    },
    executorConsolidation: { finalQuotationValue: 1250, vatRate: 8, paymentTerms: "Net 30" },
    lineItems: [{ lineNumber: 1, itemName: "Thùng A", fluteType: "B", quantity: 100, unitPrice: 12 }],
    tasks: [],
  } as unknown as QuotationDetailResponse;
}

describe("commercial values on the consolidation form", () => {
  afterEach(cleanup);

  beforeEach(() => {
    state.detail = detail();
    state.save.mockReset();
    state.save.mockResolvedValue(detail());
  });

  it("EXECUTOR saves the final value, VAT and payment terms as typed", async () => {
    state.groups = ["EXECUTOR"];
    render(<MemoryRouter><QuoteConsolidationPage /></MemoryRouter>);
    fireEvent.change(screen.getByDisplayValue("1250"), { target: { value: "1300" } });
    fireEvent.change(screen.getByDisplayValue("Net 30"), { target: { value: "Net 45" } });
    fireEvent.click(screen.getByRole("button", { name: /lưu/i }));
    await waitFor(() => expect(state.save).toHaveBeenCalledTimes(1));
    expect(state.save.mock.calls[0][1]).toMatchObject({ finalQuotationValue: 1300, vatRate: 8, paymentTerms: "Net 45" });
  });

  it.each(["SALES", "ACCOUNTING", "ADMIN", "QA", "DIRECTOR"])("%s reads the values and cannot edit them", (group) => {
    state.groups = [group];
    render(<MemoryRouter><QuoteConsolidationPage /></MemoryRouter>);
    expect(screen.getByText("Net 30")).toBeInTheDocument();
    expect(screen.queryByDisplayValue("Net 30")).toBeNull();
  });

  it("the approval tab shows the value EXECUTOR entered", () => {
    state.groups = ["SALES"];
    render(<MemoryRouter><QuoteApprovalPage /></MemoryRouter>);
    expect(screen.getByText("1.250 VNĐ")).toBeInTheDocument();
    expect(screen.getByText("8%")).toBeInTheDocument();
  });
});
