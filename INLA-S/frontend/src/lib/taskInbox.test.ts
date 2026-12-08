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
});
