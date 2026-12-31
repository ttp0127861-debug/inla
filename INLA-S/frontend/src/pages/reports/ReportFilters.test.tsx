import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ReportFilters } from "./ReportFilters";
import { defaultReportFilters } from "./reportConstants";

afterEach(cleanup);

describe("ReportFilters business variant", () => {
  it("does not render fake staff or customer-group filters", () => {
    const { container } = render(
      <ReportFilters
        variant="business"
        role="ADMIN"
        value={defaultReportFilters()}
        onChange={vi.fn()}
        onApply={vi.fn()}
      />,
    );
    expect(container.textContent).not.toContain("Nguyễn Minh Anh");
    expect(container.textContent).not.toContain("Trần Hoài Thu");
    expect(container.textContent).not.toContain("FMCG");
    expect(screen.queryByText("Nhân viên kinh doanh")).not.toBeInTheDocument();
    expect(screen.queryByText("Nhóm khách hàng")).not.toBeInTheDocument();
  });
});

describe("ReportFilters date range layout", () => {
  it("lets date inputs shrink and reserves width for the date column", () => {
    const { container } = render(
      <ReportFilters
        variant="ops"
        role="ADMIN"
        value={defaultReportFilters()}
        onChange={vi.fn()}
        onApply={vi.fn()}
      />,
    );
    const inputs = container.querySelectorAll('input[type="date"]');
    expect(inputs).toHaveLength(2);
    inputs.forEach((input) => expect(input).toHaveClass("min-w-0"));
    expect(container.querySelector(".form-grid")?.className).toContain("minmax(20rem,1.6fr)");
  });
});

describe("ReportFilters date range validation", () => {
  const renderWith = (fromDate: string, toDate: string) => {
    const onApply = vi.fn();
    render(
      <ReportFilters
        variant="ops"
        role="ADMIN"
        value={{ ...defaultReportFilters(), fromDate, toDate }}
        onChange={vi.fn()}
        onApply={onApply}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Áp dụng" }));
    return onApply;
  };

  it("blocks apply and explains when fromDate is after toDate", () => {
    const onApply = renderWith("2026-12-15", "2026-12-01");
    expect(onApply).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toHaveTextContent("Từ ngày phải trước hoặc bằng đến ngày");
  });

  it("applies when both dates are equal", () => {
    const onApply = renderWith("2026-12-15", "2026-12-15");
    expect(onApply).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
