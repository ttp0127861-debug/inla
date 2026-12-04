import { describe, expect, it } from "vitest";
import type { LineItem } from "../../api/quotations";
import { consolidationLinePayload, missingUnitPriceLines } from "./priceFormatGridPayload";

const item = (lineNumber: number, unitPrice: number | null = null) =>
  ({ id: `id-${lineNumber}`, lineNumber, unitPrice }) as unknown as LineItem;
const p = (unitPrice: string) => ({ unitPrice, lineRemark: "" });

describe("consolidationLinePayload", () => {
  it("bỏ key unitPrice khi ô trống hoặc chỉ có khoảng trắng", () => {
    for (const v of ["", "  "]) {
      const [row] = consolidationLinePayload([item(1)], { 1: p(v) });
      expect("unitPrice" in row).toBe(false);
    }
  });
  it("gửi số đã nhập", () => {
    expect(consolidationLinePayload([item(1)], { 1: p("1500") })[0].unitPrice).toBe(1500);
  });
  it("giữ 0 khi người dùng chủ động nhập 0", () => {
    expect(consolidationLinePayload([item(1)], { 1: p("0") })[0].unitPrice).toBe(0);
  });
  it("dòng chưa có trong prices lấy item.unitPrice", () => {
    expect(consolidationLinePayload([item(1, 700)], {})[0].unitPrice).toBe(700);
  });
});

describe("missingUnitPriceLines", () => {
  it("đếm đúng số dòng thiếu giá", () => {
    const items = [item(1), item(2), item(3, 5)];
    expect(missingUnitPriceLines(items, { 1: p("10"), 2: p(" ") })).toHaveLength(1);
    expect(missingUnitPriceLines(items, {})).toHaveLength(2);
  });
});
