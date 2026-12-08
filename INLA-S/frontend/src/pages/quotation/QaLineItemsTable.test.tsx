import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { LineItem } from "../../api/quotations";
import type { QaLinePayload } from "../../lib/qaRndLineData";
import { QaLineItemsTable } from "./QaLineItemsTable";

const headers = () => screen.getAllByRole("columnheader").map((th) => th.textContent?.trim() ?? "");

describe("QaLineItemsTable", () => {
  afterEach(cleanup);

  it("cột: FGCODE, Tên SP, Loại thùng, Kiểu dáng thùng (mô tả sản phẩm Sales), Sóng; không còn Bục / Nén", () => {
    const line = {
      lineNumber: 1,
      itemName: "Thùng A",
      fluteType: "B",
      boxCategory: "Thùng",
      boxStyle: "Thùng A1",
    } as LineItem;
    const row = { lineNumber: 1, runBurstStandard: "QA bục", runCompressionStandard: "QA nén" } as QaLinePayload;
    render(
      <QaLineItemsTable lines={[line]} rows={[row]} expanded={new Set()} onToggleLine={() => undefined} renderExpand={() => null} />,
    );
    expect(headers()).toEqual(["", "#", "FGCODE", "Tên SP", "Loại thùng", "Kiểu dáng thùng", "Sóng"]);
    expect(screen.getByText("Thùng")).toBeInTheDocument();
    expect(screen.getByText("Thùng A1")).toBeInTheDocument();
    expect(screen.queryByText("QA bục")).toBeNull();
    expect(screen.queryByText("QA nén")).toBeNull();
  });

  it("thiếu mô tả sản phẩm → «—»", () => {
    const line = { lineNumber: 1, itemName: "Thùng A", fluteType: "B" } as LineItem;
    render(
      <QaLineItemsTable lines={[line]} rows={[]} expanded={new Set()} onToggleLine={() => undefined} renderExpand={() => null} />,
    );
    expect(screen.getAllByText("—").length).toBeGreaterThanOrEqual(3);
  });
});
