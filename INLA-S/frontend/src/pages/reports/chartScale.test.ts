import { describe, expect, it } from "vitest";
import { slaAxisTicks, slaScaleMax } from "./chartScale";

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
