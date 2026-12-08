import { describe, expect, it } from "vitest";
import { countAxis, slaAxisTicks, slaScaleMax } from "./chartScale";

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

describe("countAxis (RPT-04)", () => {
  it("bước tròn, tối đa 5 khoảng, trần ≥ giá trị lớn nhất + 15%", () => {
    expect(countAxis([28, 12, 0])).toEqual({ max: 40, ticks: [0, 10, 20, 30, 40] });
    expect(countAxis([3])).toEqual({ max: 4, ticks: [0, 1, 2, 3, 4] });
    expect(countAxis([120])).toEqual({ max: 150, ticks: [0, 50, 100, 150] });
  });

  it("không có dữ liệu → trần tối thiểu", () => {
    expect(countAxis([])).toEqual({ max: 2, ticks: [0, 1, 2] });
  });
});
