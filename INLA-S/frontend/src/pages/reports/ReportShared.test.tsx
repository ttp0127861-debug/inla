import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { workflowStatusLabel, workflowStatusVariantClass } from "../../lib/quotationLabels";
import type { WorkflowStatus } from "../../api/quotations";
import { DonutChart, SlaDepartmentBars, VerticalBarChart, WorkflowStatusBarChart } from "./ReportShared";
import type { DeptReportRowView } from "./reportMappers";
import { donutArcs, type DonutSegment } from "./donutGeometry";

const won: DonutSegment = { label: "Thành công", value: 30, color: "#047857", lightColor: "#34d399", softColor: "#ecfdf5" };
const lost: DonutSegment = { label: "Thất bại", value: 18, color: "#b91c1c", lightColor: "#f87171", softColor: "#fef2f2" };

describe("WorkflowStatusBarChart (RPT-01)", () => {
  afterEach(cleanup);

  const statuses: WorkflowStatus[] = ["draft", "qa_rnd_review", "executor_consolidation", "approved", "rejected", "closed", "cancelled"];

  it("mỗi cột tô đúng màu badge của trạng thái và nhãn dưới cột là badge đó", () => {
    render(
      <WorkflowStatusBarChart bars={statuses.map((status, i) => ({ status, label: workflowStatusLabel(status), value: i + 1 }))} />,
    );
    const bars = screen.getAllByTestId("report-bar");
    expect(bars).toHaveLength(statuses.length);
    statuses.forEach((status, i) => {
      const bar = bars[i]!;
      const column = bar.children[1] as HTMLElement;
      for (const cls of workflowStatusVariantClass(status).split(" ")) expect(column).toHaveClass(cls);
      expect(column).toHaveClass("border-current");
      expect(column).not.toHaveClass("bg-[var(--color-brand-primary)]");
      const badge = bar.children[2] as HTMLElement;
      expect(badge).toHaveTextContent(workflowStatusLabel(status));
      for (const cls of workflowStatusVariantClass(status).split(" ")) expect(badge).toHaveClass(cls);
      expect(bar.children[0]).toHaveTextContent(String(i + 1));
    });
  });

  it("VerticalBarChart không truyền màu → giữ màu thương hiệu và nhãn chữ", () => {
    render(<VerticalBarChart bars={[{ label: "Tháng 1", value: 3 }]} />);
    const bar = screen.getByTestId("report-bar");
    expect(bar.children[1]).toHaveClass("bg-[var(--color-brand-primary)]");
    expect(bar.children[2]).toHaveTextContent("Tháng 1");
  });
});

describe("DonutChart (RPT-02, phương án A)", () => {
  afterEach(cleanup);

  it("vẽ mỗi khúc bo tròn, có khe; số ở giữa và chú giải đọc được bằng chữ", () => {
    render(<DonutChart segments={[won, lost]} centerValue="62,5%" centerLabel="Tỷ lệ thắng" centerHint="48 SKU đã chốt" unit="SKU" />);
    const svg = screen.getByTestId("donut-chart");
    expect(svg).toHaveAttribute("aria-label", "Tỷ lệ thắng 62,5%. Thành công: 30 SKU (62,5%). Thất bại: 18 SKU (37,5%). 48 SKU đã chốt");
    const arcs = screen.getAllByTestId("donut-segment");
    expect(arcs).toHaveLength(2);
    for (const arc of arcs) expect(arc).toHaveAttribute("stroke-linecap", "round");
    const items = screen.getAllByTestId("donut-legend-item");
    expect(items[0]).toHaveTextContent("Thành công30 SKU · 62,5%");
    expect(items[1]).toHaveTextContent("Thất bại18 SKU · 37,5%");
  });

  it("độ dài khúc tỷ lệ với giá trị, trừ khe và đầu bo; khúc sau bắt đầu sau khúc trước", () => {
    const c = 2 * Math.PI * 84;
    const [a, b] = donutArcs([won, lost]);
    expect(a!.dash).toBeCloseTo(c * 0.625 - 38, 5);
    expect(b!.dash).toBeCloseTo(c * 0.375 - 38, 5);
    expect(a!.offset).toBeCloseTo(-19, 5);
    expect(b!.offset).toBeCloseTo(-(c * 0.625 + 19), 5);
  });

  it("chỉ một khúc có giá trị → vòng kín, không bo, không vẽ khúc 0", () => {
    render(<DonutChart segments={[{ ...won, value: 5 }, { ...lost, value: 0 }]} centerValue="100,0%" centerLabel="Tỷ lệ thắng" />);
    const arcs = screen.getAllByTestId("donut-segment");
    expect(arcs).toHaveLength(1);
    expect(arcs[0]).toHaveAttribute("stroke-linecap", "butt");
  });
});

describe("SlaDepartmentBars (RPT-03)", () => {
  afterEach(cleanup);
  const dept = (patch: Partial<DeptReportRowView>): DeptReportRowView => ({
    taskType: "qa_rnd_review",
    name: "QA / R&D đánh giá",
    avgHours: 12,
    slaHours: 24,
    avgLabel: "12,0",
    slaLabel: "24,0",
    completedTasks: 8,
    overSlaCount: 1,
    overSlaLabel: "1 task trễ hạn (12,5%)",
    overSla: false,
    ...patch,
  });

  it("thang theo dữ liệu (không cắt ở 5 giờ): thanh và vạch SLA đúng tỷ lệ", () => {
    render(<SlaDepartmentBars departments={[dept({}), dept({ taskType: "executor_consolidation", avgHours: 30, slaHours: 24, overSla: true })]} />);
    const bars = screen.getAllByTestId("sla-dept-bar");
    const markers = screen.getAllByTestId("sla-dept-marker");
    const scale = 30 * 1.1;
    expect(parseFloat(bars[0]!.style.width)).toBeCloseTo((12 / scale) * 100, 5);
    expect(parseFloat(bars[1]!.style.width)).toBeCloseTo((30 / scale) * 100, 5);
    expect(parseFloat(markers[0]!.style.left)).toBeCloseTo((24 / scale) * 100, 5);
    expect(bars[1]).toHaveClass("bg-[var(--color-semantic-error)]");
    expect(bars[0]).toHaveClass("bg-[var(--color-brand-primary)]");
  });

  it("hiện số task hoàn thành, task trễ, nhãn Vượt định mức chỉ khi overSla, và chú giải vạch SLA", () => {
    render(<SlaDepartmentBars departments={[dept({}), dept({ taskType: "sales_closing", name: "Chốt kết quả", overSla: true })]} />);
    const rows = screen.getAllByTestId("sla-dept-row");
    expect(rows[0]).toHaveTextContent("8 task hoàn thành · 1 task trễ hạn (12,5%)");
    expect(rows[0]).not.toHaveTextContent("Vượt định mức");
    expect(rows[1]).toHaveTextContent("Vượt định mức");
    expect(screen.getByTestId("sla-legend")).toHaveTextContent("Định mức SLA trung bình");
  });

  it("thiếu SLA → không vẽ vạch, giờ hiện «—»", () => {
    render(<SlaDepartmentBars departments={[dept({ avgHours: null, slaHours: null, avgLabel: "—", slaLabel: "—" })]} />);
    expect(screen.queryByTestId("sla-dept-marker")).toBeNull();
    expect(screen.getByTestId("sla-dept-row")).toHaveTextContent("— / — giờ SLA");
  });
});
