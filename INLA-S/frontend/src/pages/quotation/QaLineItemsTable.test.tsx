import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { LineItem } from "../../api/quotations";
import type { QaLinePayload } from "../../lib/qaRndLineData";
import { QaLineItemsTable } from "./QaLineItemsTable";

describe("QaLineItemsTable", () => {
  afterEach(cleanup);

  it("cột Bục/Nén chỉ đọc field run* của QA, không lấy ghi chú Sales", () => {
    const line = {
      lineNumber: 1,
      itemName: "Thùng A",
      fluteType: "B",
      burstWithDriverNote: "Sales bục",
      compressionStrengthNote: "Sales nén",
    } as LineItem;
    const row = { lineNumber: 1, runBurstStandard: "QA bục", runCompressionStandard: "QA nén" } as QaLinePayload;
    render(
      <QaLineItemsTable lines={[line]} rows={[row]} expanded={new Set()} onToggleLine={() => undefined} renderExpand={() => null} />,
    );
    expect(screen.getByText("QA bục")).toBeInTheDocument();
    expect(screen.getByText("QA nén")).toBeInTheDocument();
    expect(screen.queryByText("Sales bục")).toBeNull();
    expect(screen.queryByText("Sales nén")).toBeNull();
  });

  it("dòng QA trống → «—», không rơi về giá trị Sales", () => {
    const line = { lineNumber: 1, burstWithDriverNote: "Sales bục" } as LineItem;
    const row = { lineNumber: 1, runBurstStandard: "", runCompressionStandard: "" } as QaLinePayload;
    render(
      <QaLineItemsTable lines={[line]} rows={[row]} expanded={new Set()} onToggleLine={() => undefined} renderExpand={() => null} />,
    );
    expect(screen.queryByText("Sales bục")).toBeNull();
  });
});
