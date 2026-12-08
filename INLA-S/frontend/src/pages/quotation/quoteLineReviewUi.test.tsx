import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { LineItem } from "../../api/quotations";
import { LineItemsSummaryTable } from "./quoteLineReviewUi";

describe("LineItemsSummaryTable", () => {
  afterEach(cleanup);

  it("cột: #, Tên SP, Sóng, Lớp, D/R/C, SL, Sản lượng; không có FGCODE (062)", () => {
    const line = { lineNumber: 1, itemName: "Thùng A", fluteType: "B", itemCode: "SKU-01" } as LineItem;
    render(<LineItemsSummaryTable lines={[line]} />);
    const headers = screen.getAllByRole("columnheader").map((th) => th.textContent?.trim());
    expect(headers).toEqual(["#", "Tên SP", "Sóng", "Lớp", "D/R/C (mm)", "SL", "Sản lượng"]);
    expect(screen.queryByText("SKU-01")).toBeNull();
  });
});
