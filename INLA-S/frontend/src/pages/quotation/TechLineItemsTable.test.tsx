import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { LineItem } from "../../api/quotations";
import { TechLineItemsTable } from "./TechLineItemsTable";

const headers = () => screen.getAllByRole("columnheader").map((th) => th.textContent?.trim() ?? "");

describe("TechLineItemsTable", () => {
  afterEach(cleanup);

  it("cột: Tên SP, Loại thùng, Kiểu dáng thùng (mô tả sản phẩm Sales), Sóng; chỉ một bảng", () => {
    const line = {
      lineNumber: 1,
      itemName: "Thùng A",
      fluteType: "B",
      boxCategory: "Thùng",
      boxStyle: "Thùng A1",
    } as LineItem;
    render(<TechLineItemsTable lines={[line]} expanded={new Set()} onToggleLine={() => undefined} renderExpand={() => null} />);
    expect(screen.getAllByRole("table")).toHaveLength(1);
    expect(headers()).toEqual(["", "#", "Tên SP", "Loại thùng", "Kiểu dáng thùng", "Sóng"]);
    expect(screen.getByText("Thùng")).toBeInTheDocument();
    expect(screen.getByText("Thùng A1")).toBeInTheDocument();
  });

  it("thiếu mô tả sản phẩm → «—»", () => {
    const line = { lineNumber: 1, itemName: "Thùng A", fluteType: "B" } as LineItem;
    render(<TechLineItemsTable lines={[line]} expanded={new Set()} onToggleLine={() => undefined} renderExpand={() => null} />);
    expect(screen.getAllByText("—")).toHaveLength(2);
  });

  it("mở dòng: gọi onToggleLine và hiện thân dòng; ô header đầu chứa expandHeader", () => {
    const lines = [{ lineNumber: 1, itemName: "A", fluteType: "B" }, { lineNumber: 2, itemName: "B", fluteType: "E" }] as LineItem[];
    const onToggle = vi.fn();
    render(
      <TechLineItemsTable
        lines={lines}
        expanded={new Set([2])}
        onToggleLine={onToggle}
        expandHeader={<span data-testid="hdr">in</span>}
        renderExpand={(line) => <div data-testid={`body-${line.lineNumber}`} />}
      />,
    );
    expect(screen.getByTestId("hdr").closest("th")).not.toBeNull();
    expect(screen.queryByTestId("body-1")).toBeNull();
    expect(screen.getByTestId("body-2")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Mở rộng dòng 1" }));
    expect(onToggle).toHaveBeenCalledWith(1);
    expect(screen.getByTestId("qa-line-1")).toBeInTheDocument();
  });
});
