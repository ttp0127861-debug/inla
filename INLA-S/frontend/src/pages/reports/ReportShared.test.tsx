import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { workflowStatusLabel, workflowStatusVariantClass } from "../../lib/quotationLabels";
import type { WorkflowStatus } from "../../api/quotations";
import { VerticalBarChart, WorkflowStatusBarChart } from "./ReportShared";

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
