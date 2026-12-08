import { describe, expect, it } from "vitest";
import type { LineItem } from "../../api/quotations";
import { lineContextTitle } from "./lineContext";

describe("lineContextTitle", () => {
  it("chỉ là tên SP, không ghép mã (FGCODE bỏ ở 062)", () => {
    const line = { lineNumber: 1, itemName: " Thùng A ", fluteType: "B", itemCode: "SKU-01", fgCode: "FG-1" } as LineItem & { fgCode: string };
    expect(lineContextTitle(line)).toBe("Thùng A");
  });

  it("thiếu tên → «—»", () => {
    expect(lineContextTitle({ lineNumber: 1, itemName: " ", fluteType: "B" } as LineItem)).toBe("—");
  });
});
