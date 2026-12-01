import { describe, expect, it } from "vitest";
import { taskTabHref } from "./taskInbox";

describe("taskTabHref", () => {
  const code = "BG-202601-001";

  it("sends qa_review and rnd_review to the qa tab", () => {
    expect(taskTabHref(code, "qa_review")).toBe("/quotations/BG-202601-001/qa");
    expect(taskTabHref(code, "rnd_review")).toBe("/quotations/BG-202601-001/qa");
  });

  it("sends executor_consolidation to consolidation", () => {
    expect(taskTabHref(code, "executor_consolidation")).toBe("/quotations/BG-202601-001/consolidation");
  });

  it("sends director_review to approval", () => {
    expect(taskTabHref(code, "director_review")).toBe("/quotations/BG-202601-001/approval");
  });

  it("sends accounting_review to the view path", () => {
    const href = taskTabHref(code, "accounting_review");
    expect(href).toBe("/quotations/BG-202601-001");
    expect(href.endsWith("/accounting")).toBe(false);
  });
});
