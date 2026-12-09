import { describe, expect, it } from "vitest";
import type { BusinessReportResponse, DepartmentReportRow } from "../../api/reports";
import { isBusinessEmpty, isResubmitEmpty, mapBusinessReport, mapDepartmentsReport, mapResubmitReport, monthsInRange } from "./reportMappers";

const base: BusinessReportResponse = {
  fromDate: "2026-11-01",
  toDate: "2026-11-30",
  periodAnchor: "quotationCreatedAt",
  sent: 3,
  won: 2,
  lost: 1,
  winRate: 2 / 3,
  skuSent: 8,
  skuWon: 3,
  skuLost: 5,
  skuWinRate: 3 / 8,
};

describe("mapBusinessReport (RPT-02)", () => {
  it("tỷ lệ thắng / thua tính theo SKU, hàng báo giá chỉ hiện số lượng", () => {
    const view = mapBusinessReport(base);
    expect(view.skuKpis.map((kpi) => [kpi.label, kpi.value, kpi.hint])).toEqual([
      ["SKU đã chốt", "8", "SKU có kết quả won / lost"],
      ["SKU thành công (Won)", "3", "Tỷ lệ thắng 37,5%"],
      ["SKU thất bại (Lost)", "5", "Tỷ lệ thua 62,5%"],
    ]);
    expect(view.quotationKpis.map((kpi) => [kpi.label, kpi.value])).toEqual([
      ["Báo giá đã chốt", "3"],
      ["Báo giá thành công", "2"],
      ["Báo giá thất bại", "1"],
    ]);
    expect(view.quotationKpis.some((kpi) => kpi.hint.includes("%"))).toBe(false);
    expect(view.outcomeSplit.map((segment) => [segment.label, segment.value])).toEqual([
      ["Thành công", 3],
      ["Thất bại", 5],
    ]);
  });

  it("có báo giá chốt nhưng chưa có SKU chốt (báo giá cũ) → tỷ lệ «—», không có donut, không coi là rỗng", () => {
    const view = mapBusinessReport({ ...base, skuSent: 0, skuWon: 0, skuLost: 0, skuWinRate: null });
    expect(view.skuKpis[0]!.hint).toBe("Chưa có SKU chốt kết quả trong kỳ");
    expect(view.skuKpis[1]!.hint).toBe("Tỷ lệ thắng —");
    expect(view.skuKpis[2]!.hint).toBe("Tỷ lệ thua —");
    expect(view.outcomeSplit).toEqual([]);
    expect(isBusinessEmpty(view)).toBe(false);
  });

  it("số lớn định dạng vi-VN", () => {
    const view = mapBusinessReport({ ...base, skuSent: 1500, skuWon: 1200, skuLost: 300, skuWinRate: 0.8 });
    expect(view.skuKpis[0]!.value).toBe("1.500");
    expect(view.skuKpis[1]!.hint).toBe("Tỷ lệ thắng 80,0%");
  });
});

describe("mapBusinessReport — donut (RPT-02)", () => {
  it("giữa vòng là tỷ lệ thắng theo SKU; khúc mang màu badge thành công / thất bại", () => {
    const view = mapBusinessReport(base);
    expect(view.skuWinRateLabel).toBe("37,5%");
    expect(view.skuSentLabel).toBe("8 SKU đã chốt");
    expect(view.outcomeSplit[0]).toMatchObject({ label: "Thành công", color: "var(--color-chart-1)", softColor: "var(--color-chart-5)" });
    expect(view.outcomeSplit[1]).toMatchObject({ label: "Thất bại", color: "var(--color-chart-4)", softColor: "var(--color-chart-5)" });
  });

  it("chưa có SKU chốt → tỷ lệ «—»", () => {
    const view = mapBusinessReport({ ...base, skuSent: 0, skuWon: 0, skuLost: 0, skuWinRate: null });
    expect(view.skuWinRateLabel).toBe("—");
  });
});

describe("mapDepartmentsReport (RPT-03)", () => {
  const meta = { fromDate: "2026-11-01", toDate: "2026-11-30", periodAnchor: "quotationCreatedAt" as const };
  const row = (patch: Partial<DepartmentReportRow>): DepartmentReportRow => ({
    taskType: "qa_rnd_review",
    departmentLabel: "QA / R&D",
    avgDurationHours: 10,
    avgSlaHours: 24,
    completedTasks: 8,
    overSlaCount: 1,
    ...patch,
  });

  it("vượt định mức khi trung bình > SLA trung bình, không phải khi chỉ có task trễ", () => {
    const view = mapDepartmentsReport({
      ...meta,
      departments: [row({}), row({ taskType: "executor_consolidation", departmentLabel: "Tổng hợp", avgDurationHours: 30.25, overSlaCount: 0 })],
    });
    expect(view.departments[0]).toMatchObject({ overSla: false, overSlaLabel: "1 task trễ hạn (12,5%)", avgLabel: "10,0", slaLabel: "24,0" });
    expect(view.departments[1]).toMatchObject({ overSla: true, overSlaLabel: "0 task trễ hạn (0,0%)", avgLabel: "30,3" });
  });

  it("tên phòng theo thuật ngữ app (taskTypeLabel); loại lạ giữ nhãn API", () => {
    const view = mapDepartmentsReport({
      ...meta,
      departments: [row({ taskType: "executor_consolidation", departmentLabel: "Tổng hợp" }), row({ taskType: "other", departmentLabel: "Khác" })],
    });
    expect(view.departments.map((d) => d.name)).toEqual(["Tổng hợp báo giá", "Khác"]);
  });

  it("thiếu giờ → «—», không coi là vượt; bỏ phòng không có task hoàn thành", () => {
    const view = mapDepartmentsReport({
      ...meta,
      departments: [row({ avgDurationHours: null, avgSlaHours: null }), row({ taskType: "sales_closing", completedTasks: 0 })],
    });
    expect(view.departments).toHaveLength(1);
    expect(view.departments[0]).toMatchObject({ avgLabel: "—", slaLabel: "—", overSla: false });
  });
});

describe("mapDepartmentsReport — KPI tổng (RPT-03)", () => {
  const meta = { fromDate: "2026-11-01", toDate: "2026-11-30", periodAnchor: "quotationCreatedAt" as const };
  it("cộng task hoàn thành / trễ của các phòng; liệt kê phòng vượt định mức", () => {
    const view = mapDepartmentsReport({
      ...meta,
      departments: [
        { taskType: "qa_rnd_review", departmentLabel: "QA / R&D", avgDurationHours: 14.2, avgSlaHours: 24, completedTasks: 42, overSlaCount: 3 },
        { taskType: "executor_consolidation", departmentLabel: "Tổng hợp", avgDurationHours: 27.5, avgSlaHours: 24, completedTasks: 38, overSlaCount: 11 },
        { taskType: "sales_closing", departmentLabel: "Sales chốt kết quả", avgDurationHours: 9.8, avgSlaHours: 24, completedTasks: 30, overSlaCount: 2 },
      ],
    });
    expect(view.kpis.map((kpi) => [kpi.label, kpi.value, kpi.hint])).toEqual([
      ["Task hoàn thành", "110", "trong kỳ, 3 phòng ban"],
      ["Đúng hạn", "85,5%", "94 / 110 task"],
      ["Trễ hạn", "16", "task · 14,5%"],
      ["Phòng vượt định mức", "1 / 3", "Tổng hợp báo giá"],
    ]);
  });

  it("không phòng nào vượt → «Không có phòng nào»", () => {
    const view = mapDepartmentsReport({
      ...meta,
      departments: [{ taskType: "qa_rnd_review", departmentLabel: "QA / R&D", avgDurationHours: 2, avgSlaHours: 24, completedTasks: 1, overSlaCount: 0 }],
    });
    expect(view.kpis[3]).toMatchObject({ value: "0 / 1", hint: "Không có phòng nào" });
  });
});

describe("mapResubmitReport (RPT-04)", () => {
  const base = {
    fromDate: "2026-09-15",
    toDate: "2026-12-08",
    periodAnchor: "quotationCreatedAt" as const,
    avgResubmitRate: 0.25,
    avgCyclesPerQuotation: 1.3,
    submittedQuotations: 40,
    quotationsWithResubmit: 10,
    monthlySeries: [
      { month: "2026-09", submittedQuotations: 8, quotationsWithResubmit: 1, resubmitRate: 0.125 },
      { month: "2026-11", submittedQuotations: 20, quotationsWithResubmit: 6, resubmitRate: 0.3 },
    ],
  };

  it("KPI đúng nghĩa: số vòng trung bình trên mọi báo giá đã gửi, kèm số báo giá phải gửi lại", () => {
    const view = mapResubmitReport(base);
    expect(view.kpis.map((kpi) => [kpi.label, kpi.value, kpi.hint])).toEqual([
      ["Báo giá đã gửi", "40", "báo giá có vòng gửi trong kỳ"],
      ["Báo giá phải gửi lại", "25,0%", "10 / 40 báo giá có vòng Re-submit"],
      ["Số vòng trung bình", "1,3 vòng", "trên mỗi báo giá đã gửi · 10 báo giá phải gửi lại"],
    ]);
  });

  it("đủ mọi tháng trong kỳ; tháng không có dữ liệu là null (không phải 0%)", () => {
    const view = mapResubmitReport(base);
    expect(view.trend.map((p) => [p.label, p.rate, p.rateLabel, p.countLabel])).toEqual([
      ["T9", 0.125, "12,5%", "1/8 báo giá"],
      ["T10", null, "—", "—"],
      ["T11", 0.3, "30,0%", "6/20 báo giá"],
      ["T12", null, "—", "—"],
    ]);
  });

  it("kỳ qua nhiều năm → nhãn tháng kèm năm", () => {
    const view = mapResubmitReport({ ...base, fromDate: "2025-12-01", toDate: "2026-01-31", monthlySeries: [] });
    expect(view.trend.map((p) => p.label)).toEqual(["T12/2025", "T1/2026"]);
  });

  it("rỗng khi không có báo giá đã gửi", () => {
    expect(isResubmitEmpty(mapResubmitReport({ ...base, submittedQuotations: 0, quotationsWithResubmit: 0, avgResubmitRate: null, monthlySeries: [] }))).toBe(true);
    expect(isResubmitEmpty(mapResubmitReport(base))).toBe(false);
  });

  it("monthsInRange giới hạn 36 tháng, ngày sai → rỗng", () => {
    expect(monthsInRange("2020-01-01", "2026-12-31")).toHaveLength(36);
    expect(monthsInRange("", "2026-12-31")).toEqual([]);
  });
});
