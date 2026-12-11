import { describe, expect, it } from "vitest";
import { canAccessPath, canEditForm, canViewExecutorPrice, mapPermittedURLs, type QuotationForm } from "./routeAccess";

function opens(groups: string[], path: string): boolean {
  return canAccessPath(mapPermittedURLs(groups), path);
}

function sortedPatterns(groups: string[]): string[] {
  return [...mapPermittedURLs(groups)].sort();
}

describe("mapPermittedURLs", () => {
  it("returns a unique list when groups repeat or share patterns", () => {
    const urls = mapPermittedURLs(["SALES", "SALES", "QA"]);
    expect(new Set(urls).size).toBe(urls.length);
    expect(urls.filter((pattern) => pattern === "/quotations/:code/*")).toHaveLength(1);
  });

  it("unions patterns of every group and ignores which group is listed first", () => {
    expect(sortedPatterns(["ADMIN", "SALES"])).toEqual(sortedPatterns(["SALES", "ADMIN"]));
    const urls = mapPermittedURLs(["SALES", "QA"]);
    expect(urls).toContain("/quotations/new");
    expect(urls).toContain("/tasks");
    expect(urls).toContain("/dashboard");
    expect(urls).toContain("/dashboard/qa");
  });

  it("grants no business route when the user has no known group", () => {
    for (const groups of [[], ["NOBODY"], ["sales"]]) {
      const urls = mapPermittedURLs(groups);
      expect(urls).toContain("/shared/forbidden");
      expect(urls).toContain("/shared/not-found");
      expect(urls).not.toContain("/dashboard");
      expect(urls).not.toContain("/customers");
      expect(urls).not.toContain("/quotations");
      expect(urls).not.toContain("/quotations/new");
      expect(urls).not.toContain("/quotations/:code/edit");
    }
  });

  it("keeps an unknown group from adding routes on top of a known group", () => {
    expect(sortedPatterns(["SALES", "NOBODY"])).toEqual(sortedPatterns(["SALES"]));
  });

  it("gives SALES and ADMIN together both create and admin routes", () => {
    const urls = mapPermittedURLs(["ADMIN", "SALES"]);
    expect(urls).toContain("/quotations/new");
    expect(urls).toContain("/quotations/:code/edit");
    expect(urls).toContain("/admin");
    expect(urls).toContain("/dashboard/admin");
  });
});

describe("canAccessPath", () => {
  it("approves a concrete path only when the resolved pattern is in the list", () => {
    const permitted = ["/quotations/:code", "/quotations/:code/edit", "/dashboard"];
    expect(canAccessPath(permitted, "/quotations/QUO-261201-963-01")).toBe(true);
    expect(canAccessPath(permitted, "/quotations/QUO-261201-963-01/edit")).toBe(true);
    expect(canAccessPath(permitted, "/dashboard")).toBe(true);
    expect(canAccessPath(permitted, "/dashboard/qa")).toBe(false);
    expect(canAccessPath(permitted, "/quotations/QUO-261201-963-01/send")).toBe(false);
  });

  it("does not let :code approve a static route missing from the list", () => {
    expect(canAccessPath(["/quotations/:code"], "/quotations/new")).toBe(false);
    expect(canAccessPath(["/quotations/:code"], "/quotations/clone")).toBe(false);
    expect(canAccessPath(["/quotations/:code"], "/quotations/similar-product")).toBe(false);
    expect(canAccessPath(["/customers/:code"], "/customers/new")).toBe(false);
  });

  it("opens every tab of a quotation from the record splat, but not the draft editor", () => {
    const view = ["/quotations/:code/*"];
    expect(canAccessPath(view, "/quotations/QUO-261201-963-01")).toBe(true);
    expect(canAccessPath(view, "/quotations/QUO-261201-963-01/files")).toBe(true);
    for (const tab of ["qa", "consolidation", "history"]) {
      expect(canAccessPath(view, `/quotations/QUO-261201-963-01/${tab}`)).toBe(true);
    }
    expect(canAccessPath(view, "/quotations/QUO-261201-963-01/edit")).toBe(false);
  });

  it("matches static segments case-sensitively and keeps the param value", () => {
    expect(canAccessPath(["/quotations/new"], "/quotations/new")).toBe(true);
    expect(canAccessPath(["/quotations/new"], "/Quotations/new")).toBe(false);
    expect(canAccessPath(["/quotations/:code"], "/quotations/QUO-261201-963-01")).toBe(true);
    expect(canAccessPath(["/dashboard"], "/Dashboard")).toBe(false);
  });

  it("ignores a query, a hash, and a trailing slash", () => {
    expect(canAccessPath(["/quotations/new"], "/quotations/new/")).toBe(true);
    expect(canAccessPath(["/quotations/new"], "/quotations/new?source=QUO-261201-963-01")).toBe(true);
    expect(canAccessPath(["/quotations/new"], "/quotations/new#details")).toBe(true);
    expect(canAccessPath(["/quotations/:code/edit"], "/quotations/QUO-261201-963-01/edit/?x=1#y")).toBe(true);
  });

  it("decodes the pathname before matching", () => {
    expect(canAccessPath(["/quotations/:code"], "/quotations/QUO%2D261201%2D963%2D01")).toBe(true);
    expect(canAccessPath(["/admin/users/:username/edit"], "/admin/users/a%20b/edit")).toBe(true);
  });

  it("rejects a path that is only a prefix of a permitted pattern", () => {
    expect(canAccessPath(["/quotations/:code/edit"], "/quotations/QUO-261201-963-01")).toBe(false);
    expect(canAccessPath(["/quotations/:code/edit"], "/quotations/QUO-261201-963-01/edit/extra")).toBe(false);
    expect(canAccessPath(["/reports"], "/reports/business")).toBe(false);
    expect(canAccessPath(["/quotations"], "/quotations-extra")).toBe(false);
  });

  it("rejects every path when the permitted list is empty", () => {
    expect(canAccessPath([], "/shared/forbidden")).toBe(false);
    expect(canAccessPath([], "/quotations/new")).toBe(false);
  });

  it("leaves a broken escape sequence unmatched rather than throwing", () => {
    expect(canAccessPath(["/quotations/:code"], "/%")).toBe(false);
  });

  it("keeps the more specific pattern when a weaker one is listed later", () => {
    expect(canAccessPath(["/:a/:b"], "/quotations/new")).toBe(false);
    expect(canAccessPath(["/quotations/new", "/:a/:b"], "/quotations/new")).toBe(true);
  });

  it("rejects an empty path and matches a one-character path only when that pattern is permitted", () => {
    expect(canAccessPath(["/dashboard"], "")).toBe(false);
    expect(canAccessPath(["/dashboard"], "#")).toBe(false);
    expect(canAccessPath(["/"], "/")).toBe(true);
    expect(canAccessPath(["/dashboard"], "/")).toBe(false);
  });
});

describe("quotation tabs and removed routes", () => {
  const groups = ["ADMIN", "DIRECTOR", "EXECUTOR", "SALES", "QA", "R&D", "ACCOUNTING"];

  it.each(groups)("lets %s open every tab", (group) => {
    for (const tab of ["", "/qa", "/consolidation", "/files", "/history"]) {
      expect(opens([group], `/quotations/QUO-261201-963-01${tab}`)).toBe(true);
    }
  });

  it.each(groups)("keeps %s out of the removed accounting, send and approval routes", (group) => {
    expect(opens([group], "/quotations/QUO-261201-963-01/accounting")).toBe(false);
    expect(opens([group], "/quotations/QUO-261201-963-01/send")).toBe(false);
    expect(opens([group], "/quotations/QUO-261201-963-01/approval")).toBe(false);
  });
});

describe("canEditForm", () => {
  const owners: Record<QuotationForm, string> = {
    salesDraft: "SALES",
    qa: "QA",
    rnd: "R&D",
    consolidation: "EXECUTOR",
  };
  const groups = ["ADMIN", "DIRECTOR", "EXECUTOR", "SALES", "QA", "R&D", "ACCOUNTING"];

  it.each(Object.entries(owners))("opens the %s form to %s only", (form, owner) => {
    for (const group of groups) {
      expect(canEditForm([group], form as QuotationForm)).toBe(group === owner);
    }
    expect(canEditForm([], form as QuotationForm)).toBe(false);
  });
});

describe("QUO-01 list route", () => {
  const knownGroups = ["ADMIN", "DIRECTOR", "EXECUTOR", "SALES", "QA", "R&D", "ACCOUNTING"];

  it("allows /quotations for every known group", () => {
    for (const group of knownGroups) {
      expect(opens([group], "/quotations")).toBe(true);
    }
  });

  it("rejects /quotations for an unknown group", () => {
    expect(opens([], "/quotations")).toBe(false);
    expect(opens(["NOBODY"], "/quotations")).toBe(false);
  });
});

describe("route access by group", () => {
  const cases: Array<[groups: string[], path: string, allowed: boolean]> = [
    [[], "/dashboard", false],
    [[], "/customers", false],
    [[], "/quotations/new", false],
    [[], "/shared/forbidden", true],
    [[], "/shared/not-found", true],
    [["NOBODY"], "/profile", false],

    [["SALES"], "/dashboard", true],
    [["SALES"], "/dashboard/qa", false],
    [["SALES"], "/quotations/new", true],
    [["SALES"], "/quotations", true],
    [["SALES"], "/quotations/clone", true],
    [["SALES"], "/quotations/resubmit", true],
    [["SALES"], "/quotations/similar-product", true],
    [["SALES"], "/quotations/similar-customer", true],
    [["SALES"], "/quotations/QUO-261201-963-01/edit", true],
    [["SALES"], "/quotations/QUO-261201-963-01", true],
    [["SALES"], "/quotations/QUO-261201-963-01/qa", true],
    [["SALES"], "/quotations/QUO-261201-963-01/rnd", true],
    [["SALES"], "/quotations/QUO-261201-963-01/consolidation", true],
    [["SALES"], "/quotations/QUO-261201-963-01/approval", false],
    [["SALES"], "/quotations/QUO-261201-963-01/revisions/3", true],
    [["SALES"], "/customers", true],
    [["SALES"], "/customers/new", true],
    [["SALES"], "/customers/KH01/contacts/9/edit", true],
    [["SALES"], "/tasks", true],
    [["SALES"], "/reports", false],
    [["SALES"], "/reports/departments", false],
    [["SALES"], "/admin", false],
    [["SALES"], "/profile", true],

    [["QA"], "/dashboard/qa", true],
    [["QA"], "/dashboard", false],
    [["QA"], "/quotations", true],
    [["QA"], "/quotations/new", false],
    [["QA"], "/quotations/QUO-261201-963-01", true],
    [["QA"], "/quotations/QUO-261201-963-01/edit", false],
    [["QA"], "/quotations/QUO-261201-963-01/qa", true],
    [["QA"], "/quotations/QUO-261201-963-01/rnd", true],
    [["QA"], "/quotations/QUO-261201-963-01/consolidation", true],
    [["QA"], "/quotations/QUO-261201-963-01/approval", false],
    [["QA"], "/quotations/QUO-261201-963-01/not-a-tab", true],
    [["QA"], "/quotations/clone", false],
    [["QA"], "/quotations/resubmit", false],
    [["R&D"], "/quotations/clone", false],
    [["R&D"], "/quotations/resubmit", false],
    [["EXECUTOR"], "/quotations/clone", false],
    [["EXECUTOR"], "/quotations/resubmit", false],
    [["ACCOUNTING"], "/quotations/clone", false],
    [["ACCOUNTING"], "/quotations/resubmit", false],
    [["DIRECTOR"], "/quotations/clone", false],
    [["DIRECTOR"], "/quotations/resubmit", false],
    [["QA"], "/quotations/similar-product", false],
    [["QA"], "/tasks", true],
    [["QA"], "/customers", false],
    [["QA"], "/reports", false],

    [["R&D"], "/dashboard/rnd", true],
    [["R&D"], "/quotations/QUO-261201-963-01", true],
    [["R&D"], "/quotations/QUO-261201-963-01/qa", true],
    [["R&D"], "/quotations/QUO-261201-963-01/rnd", true],
    [["R&D"], "/quotations/QUO-261201-963-01/edit", false],
    [["R&D"], "/quotations/QUO-261201-963-01/consolidation", true],
    [["R&D"], "/quotations/QUO-261201-963-01/approval", false],
    [["R&D"], "/quotations", true],
    [["R&D"], "/quotations/new", false],
    [["R&D"], "/tasks", true],

    [["ADMIN"], "/dashboard/admin", true],
    [["ADMIN"], "/dashboard", false],
    [["ADMIN"], "/quotations/new", false],
    [["ADMIN"], "/quotations/QUO-261201-963-01/edit", false],
    [["ADMIN"], "/quotations", true],
    [["ADMIN"], "/quotations/clone", true],
    [["ADMIN"], "/quotations/similar-product", false],
    [["ADMIN"], "/quotations/new", false],
    [["ADMIN"], "/quotations/QUO-261201-963-01", true],
    [["ADMIN"], "/quotations/QUO-261201-963-01/files", true],
    [["ADMIN"], "/quotations/QUO-261201-963-01/history", true],
    [["ADMIN"], "/quotations/QUO-261201-963-01/revisions", true],
    [["ADMIN"], "/quotations/QUO-261201-963-01/revisions/3", true],
    [["ADMIN"], "/quotations/QUO-261201-963-01/sla", true],
    [["ADMIN"], "/quotations/QUO-261201-963-01/snapshot", true],
    [["ADMIN"], "/quotations/QUO-261201-963-01/qa", true],
    [["ADMIN"], "/quotations/QUO-261201-963-01/rnd", true],
    [["ADMIN"], "/quotations/QUO-261201-963-01/consolidation", true],
    [["ADMIN"], "/quotations/QUO-261201-963-01/approval", false],
    [["ADMIN"], "/quotations/QUO-261201-963-01/edit", false],
    [["ADMIN"], "/admin/users/alice/edit", true],
    [["ADMIN"], "/admin/sla/history", true],
    [["ADMIN"], "/customers/KH01", true],
    [["ADMIN"], "/reports/departments", true],
    [["ADMIN"], "/tasks", false],

    [["DIRECTOR"], "/dashboard/director", true],
    [["DIRECTOR"], "/quotations/new", false],
    [["DIRECTOR"], "/quotations/QUO-261201-963-01/edit", false],
    [["DIRECTOR"], "/quotations", true],
    [["DIRECTOR"], "/quotations/QUO-261201-963-01", true],
    [["DIRECTOR"], "/quotations/QUO-261201-963-01/files", true],
    [["DIRECTOR"], "/quotations/QUO-261201-963-01/history", true],
    [["DIRECTOR"], "/quotations/QUO-261201-963-01/revisions", true],
    [["DIRECTOR"], "/quotations/QUO-261201-963-01/revisions/3", true],
    [["DIRECTOR"], "/quotations/QUO-261201-963-01/sla", true],
    [["DIRECTOR"], "/quotations/QUO-261201-963-01/snapshot", true],
    [["DIRECTOR"], "/quotations/QUO-261201-963-01/approval", false],
    [["DIRECTOR"], "/quotations/QUO-261201-963-01/qa", true],
    [["DIRECTOR"], "/quotations/QUO-261201-963-01/rnd", true],
    [["DIRECTOR"], "/quotations/QUO-261201-963-01/consolidation", true],
    [["DIRECTOR"], "/reports/business", true],
    [["DIRECTOR"], "/tasks", false],
    [["DIRECTOR"], "/customers", false],
    [["DIRECTOR"], "/admin", false],

    [["EXECUTOR"], "/dashboard/executor", true],
    [["EXECUTOR"], "/dashboard/accounting", false],
    [["EXECUTOR"], "/quotations", true],
    [["EXECUTOR"], "/quotations/QUO-261201-963-01", true],
    [["EXECUTOR"], "/quotations/QUO-261201-963-01/consolidation", true],
    [["EXECUTOR"], "/quotations/QUO-261201-963-01/edit", false],
    [["EXECUTOR"], "/quotations/QUO-261201-963-01/qa", true],
    [["EXECUTOR"], "/quotations/QUO-261201-963-01/rnd", true],
    [["EXECUTOR"], "/quotations/QUO-261201-963-01/approval", false],
    [["EXECUTOR"], "/quotations/new", false],
    [["EXECUTOR"], "/tasks", true],
    [["EXECUTOR"], "/reports/resubmit", true],
    [["EXECUTOR"], "/customers", false],

    [["ACCOUNTING"], "/dashboard/executor", false],
    [["ACCOUNTING"], "/dashboard/accounting", true],
    [["ACCOUNTING"], "/quotations", true],
    [["ACCOUNTING"], "/quotations/QUO-261201-963-01", true],
    [["ACCOUNTING"], "/quotations/QUO-261201-963-01/snapshot", true],
    [["ACCOUNTING"], "/quotations/QUO-261201-963-01/approval", false],
    [["ACCOUNTING"], "/quotations/QUO-261201-963-01/edit", false],
    [["ACCOUNTING"], "/quotations/QUO-261201-963-01/consolidation", true],
    [["ACCOUNTING"], "/quotations/QUO-261201-963-01/qa", true],
    [["ACCOUNTING"], "/quotations/QUO-261201-963-01/rnd", true],
    [["ACCOUNTING"], "/quotations/new", false],
    [["ACCOUNTING"], "/reports/resubmit", true],
    [["ACCOUNTING"], "/tasks", false],
    [["ACCOUNTING"], "/customers", false],

    [["SALES", "ADMIN"], "/quotations/new", true],
    [["SALES", "ADMIN"], "/quotations/QUO-261201-963-01/edit", true],
    [["SALES", "ADMIN"], "/quotations/QUO-261201-963-01/approval", false],
    [["SALES", "ADMIN"], "/quotations/QUO-261201-963-01/qa", true],
    [["QA", "SALES"], "/quotations/QUO-261201-963-01/qa", true],
    [["QA", "SALES"], "/quotations/QUO-261201-963-01/rnd", true],
    [["SALES", "ADMIN"], "/admin", true],
    [["SALES", "ADMIN"], "/dashboard", true],
    [["SALES", "ADMIN"], "/dashboard/admin", true],
    [["ADMIN", "SALES"], "/quotations/new", true],

    [["QA", "SALES"], "/tasks", true],
    [["QA", "SALES"], "/quotations/new", true],
    [["QA", "SALES"], "/dashboard/qa", true],
    [["SALES", "QA"], "/customers/KH01/quotes", true],

    [["QA"], "/quotations/QUO-261201-963-01/files", true],
    [["QA"], "/quotations/QUO-261201-963-01/history", true],
    [["QA"], "/quotations/QUO-261201-963-01/sla", true],
    [["QA"], "/quotations/QUO-261201-963-01/approval", false],
    [["QA"], "/quotations/QUO-261201-963-01/revisions", true],
    [["ADMIN"], "/quotations/resubmit", false],
    [["ADMIN"], "/quotations/similar-customer", false],
    [["SALES"], "/quotations/QUO-261201-963-01/files", true],
    [["SALES"], "/quotations/QUO-261201-963-01/history", true],
    [["SALES"], "/quotations/QUO-261201-963-01/sla", true],
    [["SALES"], "/quotations/QUO-261201-963-01/approval", false],
    [["SALES"], "/quotations/QUO-261201-963-01/revisions", true],

    [["SALES"], "/customers/KH01/edit", true],
    [["SALES"], "/customers/KH01/deactivate", true],
    [["SALES"], "/customers/KH01/contacts", true],
    [["SALES"], "/customers/KH01/contacts/new", true],
    [["SALES"], "/customers/KH01/contacts/9/deactivate", true],
    [["SALES"], "/customers/KH01/sales", true],
    [["SALES"], "/customers/KH01/history", true],
    [["QA"], "/customers/KH01/edit", false],
    [["QA"], "/customers/KH01/deactivate", false],
    [["QA"], "/customers/KH01/contacts", false],
    [["QA"], "/customers/KH01/contacts/new", false],
    [["QA"], "/customers/KH01/contacts/9/deactivate", false],
    [["QA"], "/customers/KH01/sales", false],
    [["QA"], "/customers/KH01/history", false],

    [["ADMIN"], "/admin/users/new", true],
    [["ADMIN"], "/admin/users/alice/reset", true],
    [["ADMIN"], "/admin/users/alice/replace", true],
    [["ADMIN"], "/admin/sla", true],
    [["ADMIN"], "/admin/sla/edit", true],
    [["SALES"], "/admin/users/new", false],
    [["SALES"], "/admin/users/alice/reset", false],
    [["SALES"], "/admin/users/alice/replace", false],
    [["SALES"], "/admin/sla", false],
    [["SALES"], "/admin/sla/edit", false],

    [["DIRECTOR"], "/reports", true],
    [["EXECUTOR"], "/reports", true],
    [["ACCOUNTING"], "/reports", true],
    [["ADMIN"], "/reports", true],

    [["SALES"], "/shared/states", true],
    [["SALES"], "/shared/loading", true],
    [["SALES"], "/shared/empty", true],
    [["SALES"], "/shared/validation", true],
    [["SALES"], "/shared/upload", true],
    [["SALES"], "/shared/preview", true],
    [["SALES"], "/shared/conflict", true],
    [["SALES"], "/shared/cancel", true],
    [["SALES"], "/shared/complete", true],
    [["SALES"], "/shared/outcome", true],
    [["SALES"], "/shared/resubmit-reason", true],
    [["SALES"], "/shared/deactivate", true],
    [["SALES"], "/shared/toasts", true],
    [[], "/shared/states", false],
    [[], "/shared/loading", false],
    [[], "/shared/empty", false],
    [[], "/shared/validation", false],
    [[], "/shared/upload", false],
    [[], "/shared/preview", false],
    [[], "/shared/conflict", false],
    [[], "/shared/cancel", false],
    [[], "/shared/complete", false],
    [[], "/shared/outcome", false],
    [[], "/shared/resubmit-reason", false],
    [[], "/shared/deactivate", false],
    [[], "/shared/toasts", false],
  ];

  it.each(cases)("%j %s → %s", (groups, path, allowed) => {
    expect(opens(groups, path)).toBe(allowed);
  });
});

describe("canViewExecutorPrice", () => {
  it("ADMIN, DIRECTOR, EXECUTOR, SALES, ACCOUNTING xem được; QA, R&D và không nhóm thì không", () => {
    for (const g of ["ADMIN", "DIRECTOR", "EXECUTOR", "SALES", "ACCOUNTING"]) {
      expect(canViewExecutorPrice([g]), g).toBe(true);
    }
    for (const groups of [["QA"], ["R&D"], ["QA", "R&D"], []]) {
      expect(canViewExecutorPrice(groups), groups.join("+") || "(không nhóm)").toBe(false);
    }
    expect(canViewExecutorPrice(undefined)).toBe(false);
  });

  it("quyền là hợp các nhóm: QA + EXECUTOR vẫn xem được", () => {
    expect(canViewExecutorPrice(["QA", "EXECUTOR"])).toBe(true);
  });
});
