import { describe, expect, it } from "vitest";
import { destinationFor, sectionsFor } from "./cognito";

const knownRoles = ["ADMIN", "DIRECTOR", "EXECUTOR", "SALES", "QA", "R&D", "ACCOUNTING"] as const;

describe("sectionsFor quotations menu", () => {
  it("shows the quotations section only for ADMIN", () => {
    expect(sectionsFor(["ADMIN"])).toContain("quotations");
    for (const role of knownRoles) {
      if (role === "ADMIN") continue;
      expect(sectionsFor([role])).not.toContain("quotations");
    }
  });

  it("hides the quotations section for an unknown role", () => {
    expect(sectionsFor(["NOBODY"])).not.toContain("quotations");
  });
});

describe("sectionsFor «Công việc» menu", () => {
  it.each(["SALES", "QA", "R&D", "EXECUTOR"])("shows «Công việc» for %s", (role) => {
    expect(sectionsFor([role])).toContain("tasks");
  });

  it.each(["ADMIN", "ACCOUNTING", "DIRECTOR"])("hides «Công việc» for %s", (role) => {
    expect(sectionsFor([role])).not.toContain("tasks");
  });

  it("locks the full menu of every role", () => {
    expect(Object.fromEntries(knownRoles.map((role) => [role, sectionsFor([role])]))).toEqual({
      ADMIN: ["overview", "quotations", "customers", "reports", "admin"],
      DIRECTOR: ["overview", "reports"],
      EXECUTOR: ["overview", "tasks", "reports"],
      SALES: ["overview", "tasks", "customers"],
      QA: ["overview", "tasks"],
      "R&D": ["overview", "tasks"],
      ACCOUNTING: ["overview", "reports"],
    });
  });
});

describe("sectionsFor unions every group", () => {
  it("shows «Công việc» to ADMIN+EXECUTOR", () => {
    expect(sectionsFor(["ADMIN", "EXECUTOR"])).toContain("tasks");
  });

  it("shows «Khách hàng», «Công việc», «Báo cáo» to DIRECTOR+SALES", () => {
    expect(sectionsFor(["DIRECTOR", "SALES"])).toEqual(expect.arrayContaining(["customers", "tasks", "reports"]));
  });

  it("does not add the SALES fallback for an unknown extra group", () => {
    expect(sectionsFor(["DIRECTOR", "NOBODY"])).toEqual(["overview", "reports"]);
  });
});

describe("destinationFor after login", () => {
  it("sends ADMIN home instead of resuming an error page", () => {
    expect(destinationFor(["ADMIN"], "/shared/not-found")).toBe("/dashboard/admin");
    expect(destinationFor(["ADMIN"], "/shared/forbidden")).toBe("/dashboard/admin");
  });

  it("still resumes a permitted work path", () => {
    expect(destinationFor(["ADMIN"], "/quotations")).toBe("/quotations");
  });

  it("does not send ADMIN to the sales dashboard", () => {
    expect(destinationFor(["ADMIN"])).toBe("/dashboard/admin");
    expect(destinationFor(["ADMIN"], "/dashboard")).toBe("/dashboard/admin");
  });
});
