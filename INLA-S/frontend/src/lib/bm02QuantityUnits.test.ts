import { describe, expect, it } from "vitest";
import {
  formatProductionVolumeWithUnit,
  formatQuantityWithUnit,
  normalizeProductionVolumeUnit,
  normalizeQuantityUnit,
  PRODUCTION_VOLUME_UNIT_OPTIONS,
  QUANTITY_UNIT_OPTIONS,
} from "./bm02QuantityUnits";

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

  it("đơn vị sản lượng giữ đủ 4 giá trị enum, giá trị lạ về rỗng", () => {
    for (const v of ["/đơn hàng", "/tháng", "/quý", "/năm"]) expect(normalizeProductionVolumeUnit(v)).toBe(v);
    expect(PRODUCTION_VOLUME_UNIT_OPTIONS.map((o) => o.value)).toEqual(["/đơn hàng", "/tháng", "/quý", "/năm"]);
    expect(normalizeProductionVolumeUnit("/tuần")).toBe("");
    expect(normalizeProductionVolumeUnit(null)).toBe("");
  });
  it("format sản lượng với /đơn hàng", () => {
    expect(formatProductionVolumeWithUnit(1000, "/đơn hàng")).toBe("1.000 /đơn hàng");
  });
});
