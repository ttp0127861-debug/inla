import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SaleViewForm } from "./SaleViewForm";
import { TEST_QUOTATION_CODE } from "../../../test/bm02Fixtures";

const lineItemsEditorSpy = vi.fn();
const state = vi.hoisted(() => ({ status: "qa_rnd_review" as string }));

vi.mock("../../../auth/AuthContext", () => ({
  useAuth: () => ({
    user: { groups: ["SALES", "EXECUTOR"], username: "sales.user" },
  }),
}));

vi.mock("../../../auth/cognito", () => ({
  mapPermittedURLs: (groups: string[]) =>
    groups.includes("SALES") ? ["/quotations/similar-product"] : [],
  canAccessPath: (permittedURLs: string[], path: string) => permittedURLs.includes(path),
}));

vi.mock("../quotationContext", () => ({
  useQuotationContext: () => ({ code: TEST_QUOTATION_CODE }),
  useQuotationDetailWhenReady: () => ({
    quotation: { currentCycleId: "cycle-1", workflowStatus: state.status },
    lineItems: [{ lineNumber: 1, itemName: "Thùng A" }],
    salesData: {},
  }),
}));

vi.mock("../../../lib/lineItems", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../../lib/lineItems")>();
  return {
    ...actual,
    lineItemsFromDetail: () => [actual.emptyLineItemDraft(1)],
  };
});

vi.mock("../Bm02LineItemsView", () => ({
  Bm02LineItemsView: (props: { quotationCode?: string | null }) => {
    lineItemsEditorSpy(props);
    return <div data-testid="line-items-editor" />;
  },
}));

describe("SaleViewForm", () => {
  afterEach(() => {
    cleanup();
  });

  it("renders the quotation view table, not the draft editor", () => {
    lineItemsEditorSpy.mockClear();
    render(
      <MemoryRouter>
        <SaleViewForm />
      </MemoryRouter>,
    );
    expect(screen.getByTestId("line-items-editor")).toBeInTheDocument();
    expect(lineItemsEditorSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        quotationCode: TEST_QUOTATION_CODE,
      }),
    );
    expect(lineItemsEditorSpy.mock.calls[0]?.[0]).not.toHaveProperty("onChange");
  });

  it("shows similar-product actions for Sales", () => {
    render(
      <MemoryRouter>
        <SaleViewForm />
      </MemoryRouter>,
    );
    expect(screen.getByRole("link", { name: "Báo giá tương tự theo sản phẩm" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Báo giá tương tự theo khách hàng" })).toBeInTheDocument();
  });

  describe("nút in form Sales", () => {
    it.each(["qa_rnd_review", "executor_consolidation", "approved", "rejected", "closed"])("hiện khi %s", (status) => {
      state.status = status;
      render(
        <MemoryRouter>
          <SaleViewForm />
        </MemoryRouter>,
      );
      expect(screen.getByTestId("print-form-sales")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "In form Sales" })).toBeInTheDocument();
      // Nút ngang hàng tiêu đề form, trong cùng hàng.
      expect(screen.getByTestId("sales-form-title").parentElement).toContainElement(screen.getByTestId("print-form-sales"));
    });

    it.each(["draft", "cancelled"])("ẩn khi %s", (status) => {
      state.status = status;
      render(
        <MemoryRouter>
          <SaleViewForm />
        </MemoryRouter>,
      );
      expect(screen.queryByTestId("print-form-sales")).not.toBeInTheDocument();
    });
  });
});
