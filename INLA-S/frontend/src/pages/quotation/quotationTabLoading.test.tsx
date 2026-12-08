import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { CONSOLIDATION_ACTIONS_HEADER, CONSOLIDATION_COLUMN_HEADERS } from "./consolidationColumns";
import { QuoteConsolidationTabLoading } from "./quotationTabLoading";

describe("QUO-08 tab Tổng hợp đang tải: chữ tĩnh hiện ngay, chỉ dữ liệu API shimmer", () => {
  afterEach(cleanup);

  it("tiêu đề và mọi header cột hiện ngay (không phải shimmer)", () => {
    render(<QuoteConsolidationTabLoading />);
    expect(screen.getByRole("heading", { name: "Tổng hợp Thông tin & Đơn giá" })).toBeInTheDocument();
    const headers = screen.getAllByRole("columnheader").map((th) => th.textContent);
    expect(headers).toEqual(["", "#", ...Object.values(CONSOLIDATION_COLUMN_HEADERS), CONSOLIDATION_ACTIONS_HEADER]);
  });

  it("thân bảng là hàng SKU shimmer cùng số cột với header, không còn một khối shimmer phủ cả bảng", () => {
    const { container } = render(<QuoteConsolidationTabLoading />);
    const table = screen.getByRole("table");
    const cols = within(table).getAllByRole("columnheader").length;
    const rows = [0, 1, 2].map((i) => screen.getByTestId(`executor-line-loading-${i}`));
    for (const row of rows) {
      const cells = row.querySelectorAll("td");
      expect(cells).toHaveLength(cols);
      // Mỗi ô dữ liệu là shimmer riêng, không có chữ.
      for (const td of cells) {
        expect(td.querySelector(".skeleton-shimmer")).not.toBeNull();
        expect(td.textContent).toBe("");
      }
    }
    // Không còn khối shimmer to nằm ngoài bảng (thay cho bảng).
    const outside = [...container.querySelectorAll(".skeleton-shimmer")].filter((el) => !table.contains(el) && el.className.includes("h-40"));
    expect(outside).toHaveLength(0);
  });
});
