import { describe, expect, it } from "vitest";
import { percentScaleMax, slaAxisTicks, slaScaleMax } from "./chartScale";

describe("chartScale (RPT-03)", () => {
  it("thang = max(thực tế, SLA) + 10%, bỏ qua null, tối thiểu 1 giờ", () => {
    expect(slaScaleMax([12, 24, null, 30])).toBeCloseTo(33, 5);
    expect(slaScaleMax([null, 0])).toBeCloseTo(1.1, 5);
  });

  it("mốc trục theo bước tròn giờ, tối đa 6 khoảng", () => {
    expect(slaAxisTicks(30.25)).toEqual([0, 6, 12, 18, 24, 30]);
    expect(slaAxisTicks(26.4)).toEqual([0, 6, 12, 18, 24]);
    expect(slaAxisTicks(5.5)).toEqual([0, 1, 2, 3, 4, 5]);
    expect(slaAxisTicks(100)).toEqual([0, 24, 48, 72, 96]);
  });
});

describe("percentScaleMax (RPT-04)", () => {
  it("chọn mốc tròn nhỏ nhất ≥ max + 10%", () => {
    expect(percentScaleMax([0.05, null])).toBe(0.1);
    expect(percentScaleMax([0.3])).toBe(0.5);
    expect(percentScaleMax([0.2])).toBe(0.25);
    expect(percentScaleMax([0.95])).toBe(1);
    expect(percentScaleMax([null])).toBe(0.1);
  });
});
