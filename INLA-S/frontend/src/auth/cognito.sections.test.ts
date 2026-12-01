import { describe, expect, it } from "vitest";
import { destinationFor, sectionsFor } from "./cognito";

const knownRoles = ["ADMIN", "DIRECTOR", "EXECUTOR", "SALES", "QA", "R&D", "ACCOUNTING"] as const;

describe("sectionsFor quotations menu", () => {
  it("shows the quotations section only for ADMIN", () => {
    expect(sectionsFor("ADMIN")).toContain("quotations");
    for (const role of knownRoles) {
      if (role === "ADMIN") continue;
      expect(sectionsFor(role)).not.toContain("quotations");
    }
  });

  it("hides the quotations section for an unknown role", () => {
    expect(sectionsFor("NOBODY")).not.toContain("quotations");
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
