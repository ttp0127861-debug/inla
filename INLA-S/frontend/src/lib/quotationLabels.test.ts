import { describe, expect, it } from "vitest";
import { workflowActionLabel } from "./quotationLabels";

describe("workflowActionLabel", () => {
  it("maps known action types to Vietnamese", () => {
    expect(workflowActionLabel("submit")).toBe("Gửi duyệt");
    expect(workflowActionLabel("close")).toBe("Kết thúc");
  });
  it("falls back to the raw value", () => {
    expect(workflowActionLabel("unknown_x")).toBe("unknown_x");
  });
});
