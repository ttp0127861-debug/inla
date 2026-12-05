import { describe, expect, it } from "vitest";
import { formatQuantityWithUnit, normalizeQuantityUnit, QUANTITY_UNIT_OPTIONS } from "./bm02QuantityUnits";

describe("bm02QuantityUnits", () => {
  it("giữ nguyên /quý", () => {
    expect(normalizeQuantityUnit("/quý")).toBe("/quý");
    expect(QUANTITY_UNIT_OPTIONS.map((o) => o.value)).toEqual(["/đơn hàng", "/tuần", "/tháng", "/quý"]);
  });
  it("giá trị lạ hoặc rỗng về /đơn hàng", () => {
    expect(normalizeQuantityUnit("/năm")).toBe("/đơn hàng");
    expect(normalizeQuantityUnit("")).toBe("/đơn hàng");
    expect(normalizeQuantityUnit(null)).toBe("/đơn hàng");
  });
  it("format số lượng với /quý", () => {
    expect(formatQuantityWithUnit(5, "/quý")).toBe("5 /quý");
  });
});
