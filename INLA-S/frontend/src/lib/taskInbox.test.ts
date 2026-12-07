import { describe, expect, it } from "vitest";
import { taskTabHref } from "./taskInbox";

describe("taskTabHref", () => {
  const code = "QUO-260101-963-01";

  it("sends the shared QA + R&D task to the qa tab", () => {
    expect(taskTabHref(code, "qa_rnd_review")).toBe("/quotations/QUO-260101-963-01/qa");
  });

  it("sends executor_consolidation to consolidation", () => {
    expect(taskTabHref(code, "executor_consolidation")).toBe("/quotations/QUO-260101-963-01/consolidation");
  });

  it("sends director_review to approval", () => {
    expect(taskTabHref(code, "director_review")).toBe("/quotations/QUO-260101-963-01/approval");
  });

  it("sends accounting_review to the view path", () => {
    const href = taskTabHref(code, "accounting_review");
    expect(href).toBe("/quotations/QUO-260101-963-01");
    expect(href.endsWith("/accounting")).toBe(false);
  });
});
