import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { businessOutcomeListCell } from "./quotationListHelpers";

describe("businessOutcomeListCell", () => {
  it("lost không có lý do: chỉ hiện badge, không tooltip, không lộ chữ kỹ thuật", () => {
    const { container } = render(<>{businessOutcomeListCell({ businessOutcome: "lost" })}</>);

    expect(screen.queryByRole("tooltip")).toBeNull();
    expect(container.textContent).not.toBe("");
    expect(container.innerHTML).not.toMatch(/TODO|businessOutcomeReason|lostReason/);
  });

  it("lost có lý do: tooltip hiện lý do", () => {
    render(<>{businessOutcomeListCell({ businessOutcome: "lost", lostReason: "Giá cao" })}</>);

    expect(screen.getByRole("tooltip").textContent).toBe("Giá cao");
  });
});
