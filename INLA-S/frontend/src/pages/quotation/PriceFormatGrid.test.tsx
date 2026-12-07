import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { LineItem, QuotationDetailResponse } from "../../api/quotations";
import { rndLineCostsByLine } from "../../lib/qaRndLineData";
import { PriceFormatGrid } from "./PriceFormatGrid";

afterEach(cleanup);

const mk = (n: number) => ({ lineNumber: n, itemName: `SP${n}`, fluteType: "B", quantity: 1, lengthMm: 1, widthMm: 1, heightMm: 1 }) as unknown as LineItem;
const detail = (rndData: unknown, lines = [1, 2, 3]) =>
  ({ quotation: { code: "Q" }, lineItems: lines.map(mk), rndData, tasks: [] }) as unknown as QuotationDetailResponse;

function renderGrid(d: QuotationDetailResponse) {
  render(
    <PriceFormatGrid items={d.lineItems as LineItem[]} customerName="KH" lineCosts={rndLineCostsByLine(d)} prices={{}} onPriceChange={() => undefined} />,
  );
  return screen.getAllByRole("row").slice(1).map((r) => within(r).getAllByRole("cell").map((c) => c.textContent));
}

describe("PriceFormatGrid chi phí theo dòng", () => {
  it("header null, per-line có số: hiện đúng từng SKU, dòng thiếu hiện —", () => {
    const rows = renderGrid(
      detail({ printingPlateCost: null, dieCost: null, rndLineData: [
        { lineNumber: 1, printingPlateCost: 2000000, dieCost: 500000 },
        { lineNumber: 2, printingPlateCost: 100, dieCost: 200 },
      ] }),
    );
    expect(rows[0][5]).toBe((2000000).toLocaleString("vi-VN"));
    expect(rows[0][6]).toBe((500000).toLocaleString("vi-VN"));
    expect(rows[1][5]).toBe("100");
    expect(rows[1][6]).toBe("200");
    expect(rows[2][5]).toBe("—");
    expect(rows[2][6]).toBe("—");
  });

  it("chi phí chỉ theo SKU: field cấp báo giá cũ bị bỏ qua, dòng không có dữ liệu hiện —", () => {
    const rows = renderGrid(detail({ printingPlateCost: 300, dieCost: 400 }));
    for (const r of rows) {
      expect(r[5]).toBe("—");
      expect(r[6]).toBe("—");
    }
  });
});
