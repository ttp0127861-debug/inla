import { describe, expect, it } from "vitest";
import { canAccessPath, mapPermittedURLs } from "./routeAccess";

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
    expect(urls).toContain("/quotations/:code/qa");
    expect(urls).toContain("/quotations/:code/rnd");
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
    expect(urls).toContain("/quotations/:code/send");
    expect(urls).toContain("/admin");
    expect(urls).toContain("/dashboard/admin");
    expect(urls).not.toContain("/quotations/:code/accounting");
    expect(urls).not.toContain("/quotations/:code/approval");
    expect(urls).not.toContain("/quotations/:code/qa");
    expect(urls).not.toContain("/quotations/:code/rnd");
  });
});

describe("canAccessPath", () => {
  it("approves a concrete path only when the resolved pattern is in the list", () => {
    const permitted = ["/quotations/:code", "/quotations/:code/edit", "/dashboard"];
    expect(canAccessPath(permitted, "/quotations/BG-1042")).toBe(true);
    expect(canAccessPath(permitted, "/quotations/BG-1042/edit")).toBe(true);
    expect(canAccessPath(permitted, "/dashboard")).toBe(true);
    expect(canAccessPath(permitted, "/dashboard/qa")).toBe(false);
    expect(canAccessPath(permitted, "/quotations/BG-1042/send")).toBe(false);
  });

  it("does not let :code approve a static route missing from the list", () => {
    expect(canAccessPath(["/quotations/:code"], "/quotations/new")).toBe(false);
    expect(canAccessPath(["/quotations/:code"], "/quotations/clone")).toBe(false);
    expect(canAccessPath(["/quotations/:code"], "/quotations/similar-product")).toBe(false);
    expect(canAccessPath(["/customers/:code"], "/customers/new")).toBe(false);
  });

  it("does not let the quotation record splat open the QA / R&D edit routes", () => {
    const view = ["/quotations/:code/*"];
    expect(canAccessPath(view, "/quotations/BG-1042")).toBe(true);
    expect(canAccessPath(view, "/quotations/BG-1042/files")).toBe(true);
    expect(canAccessPath(view, "/quotations/BG-1042/qa")).toBe(false);
    expect(canAccessPath(view, "/quotations/BG-1042/rnd")).toBe(false);

    const edit = [
      ...view,
      "/quotations/:code/qa",
      "/quotations/:code/rnd",
    ];
    expect(canAccessPath(edit, "/quotations/BG-1042/qa")).toBe(true);
    expect(canAccessPath(edit, "/quotations/BG-1042/rnd")).toBe(true);
  });

  it("matches static segments case-sensitively and keeps the param value", () => {
    expect(canAccessPath(["/quotations/new"], "/quotations/new")).toBe(true);
    expect(canAccessPath(["/quotations/new"], "/Quotations/new")).toBe(false);
    expect(canAccessPath(["/quotations/:code"], "/quotations/BG-1042")).toBe(true);
    expect(canAccessPath(["/dashboard"], "/Dashboard")).toBe(false);
  });

  it("ignores a query, a hash, and a trailing slash", () => {
    expect(canAccessPath(["/quotations/new"], "/quotations/new/")).toBe(true);
    expect(canAccessPath(["/quotations/new"], "/quotations/new?source=BG-1")).toBe(true);
    expect(canAccessPath(["/quotations/new"], "/quotations/new#details")).toBe(true);
    expect(canAccessPath(["/quotations/:code/edit"], "/quotations/BG-1042/edit/?x=1#y")).toBe(true);
  });

  it("decodes the pathname before matching", () => {
    expect(canAccessPath(["/quotations/:code"], "/quotations/BG%2D1042")).toBe(true);
    expect(canAccessPath(["/admin/users/:username/edit"], "/admin/users/a%20b/edit")).toBe(true);
  });

  it("rejects a path that is only a prefix of a permitted pattern", () => {
    expect(canAccessPath(["/quotations/:code/edit"], "/quotations/BG-1042")).toBe(false);
    expect(canAccessPath(["/quotations/:code/edit"], "/quotations/BG-1042/edit/extra")).toBe(false);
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
    [["SALES"], "/quotations/BG-1042/edit", true],
    [["SALES"], "/quotations/BG-1042/send", true],
    [["SALES"], "/quotations/BG-1042", true],
    [["SALES"], "/quotations/BG-1042/qa", false],
    [["SALES"], "/quotations/BG-1042/rnd", false],
    [["SALES"], "/quotations/BG-1042/consolidation", false],
    [["SALES"], "/quotations/BG-1042/accounting", false],
    [["SALES"], "/quotations/BG-1042/approval", false],
    [["SALES"], "/quotations/BG-1042/revisions/3", true],
    [["SALES"], "/customers", true],
    [["SALES"], "/customers/new", true],
    [["SALES"], "/customers/KH01/contacts/9/edit", true],
    [["SALES"], "/tasks", false],
    [["SALES"], "/reports", false],
    [["SALES"], "/reports/departments", false],
    [["SALES"], "/admin", false],
    [["SALES"], "/profile", true],

    [["QA"], "/dashboard/qa", true],
    [["QA"], "/dashboard", false],
    [["QA"], "/quotations", true],
    [["QA"], "/quotations/new", false],
    [["QA"], "/quotations/BG-1042", true],
    [["QA"], "/quotations/BG-1042/edit", false],
    [["QA"], "/quotations/BG-1042/send", false],
    [["QA"], "/quotations/BG-1042/qa", true],
    [["QA"], "/quotations/BG-1042/rnd", true],
    [["QA"], "/quotations/BG-1042/consolidation", false],
    [["QA"], "/quotations/BG-1042/accounting", false],
    [["QA"], "/quotations/BG-1042/approval", false],
    [["QA"], "/quotations/BG-1042/not-a-tab", true],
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
    [["R&D"], "/quotations/BG-1042", true],
    [["R&D"], "/quotations/BG-1042/qa", true],
    [["R&D"], "/quotations/BG-1042/rnd", true],
    [["R&D"], "/quotations/BG-1042/edit", false],
    [["R&D"], "/quotations/BG-1042/consolidation", false],
    [["R&D"], "/quotations/BG-1042/accounting", false],
    [["R&D"], "/quotations/BG-1042/approval", false],
    [["R&D"], "/quotations", true],
    [["R&D"], "/quotations/new", false],
    [["R&D"], "/tasks", true],

    [["ADMIN"], "/dashboard/admin", true],
    [["ADMIN"], "/dashboard", false],
    [["ADMIN"], "/quotations/new", false],
    [["ADMIN"], "/quotations/BG-1042/edit", false],
    [["ADMIN"], "/quotations/BG-1042/send", false],
    [["ADMIN"], "/quotations", true],
    [["ADMIN"], "/quotations/clone", true],
    [["ADMIN"], "/quotations/similar-product", false],
    [["ADMIN"], "/quotations/new", false],
    [["ADMIN"], "/quotations/BG-1042", true],
    [["ADMIN"], "/quotations/BG-1042/files", true],
    [["ADMIN"], "/quotations/BG-1042/history", true],
    [["ADMIN"], "/quotations/BG-1042/revisions", true],
    [["ADMIN"], "/quotations/BG-1042/revisions/3", true],
    [["ADMIN"], "/quotations/BG-1042/sla", true],
    [["ADMIN"], "/quotations/BG-1042/snapshot", true],
    [["ADMIN"], "/quotations/BG-1042/qa", false],
    [["ADMIN"], "/quotations/BG-1042/rnd", false],
    [["ADMIN"], "/quotations/BG-1042/consolidation", false],
    [["ADMIN"], "/quotations/BG-1042/approval", false],
    [["ADMIN"], "/quotations/BG-1042/accounting", false],
    [["ADMIN"], "/quotations/BG-1042/edit", false],
    [["ADMIN"], "/quotations/BG-1042/send", false],
    [["ADMIN"], "/admin/users/alice/edit", true],
    [["ADMIN"], "/admin/sla/history", true],
    [["ADMIN"], "/customers/KH01", true],
    [["ADMIN"], "/reports/departments", true],
    [["ADMIN"], "/tasks", true],

    [["DIRECTOR"], "/dashboard/director", true],
    [["DIRECTOR"], "/quotations/new", false],
    [["DIRECTOR"], "/quotations/BG-1042/send", false],
    [["DIRECTOR"], "/quotations/BG-1042/edit", false],
    [["DIRECTOR"], "/quotations", true],
    [["DIRECTOR"], "/quotations/BG-1042", true],
    [["DIRECTOR"], "/quotations/BG-1042/files", true],
    [["DIRECTOR"], "/quotations/BG-1042/history", true],
    [["DIRECTOR"], "/quotations/BG-1042/revisions", true],
    [["DIRECTOR"], "/quotations/BG-1042/revisions/3", true],
    [["DIRECTOR"], "/quotations/BG-1042/sla", true],
    [["DIRECTOR"], "/quotations/BG-1042/snapshot", true],
    [["DIRECTOR"], "/quotations/BG-1042/approval", true],
    [["DIRECTOR"], "/quotations/BG-1042/qa", false],
    [["DIRECTOR"], "/quotations/BG-1042/rnd", false],
    [["DIRECTOR"], "/quotations/BG-1042/consolidation", false],
    [["DIRECTOR"], "/quotations/BG-1042/accounting", false],
    [["DIRECTOR"], "/reports/business", true],
    [["DIRECTOR"], "/tasks", false],
    [["DIRECTOR"], "/customers", false],
    [["DIRECTOR"], "/admin", false],

    [["EXECUTOR"], "/dashboard/executor", true],
    [["EXECUTOR"], "/dashboard/accounting", false],
    [["EXECUTOR"], "/quotations", true],
    [["EXECUTOR"], "/quotations/BG-1042", true],
    [["EXECUTOR"], "/quotations/BG-1042/consolidation", true],
    [["EXECUTOR"], "/quotations/BG-1042/edit", false],
    [["EXECUTOR"], "/quotations/BG-1042/qa", false],
    [["EXECUTOR"], "/quotations/BG-1042/rnd", false],
    [["EXECUTOR"], "/quotations/BG-1042/approval", false],
    [["EXECUTOR"], "/quotations/BG-1042/accounting", false],
    [["EXECUTOR"], "/quotations/new", false],
    [["EXECUTOR"], "/tasks", true],
    [["EXECUTOR"], "/reports/resubmit", true],
    [["EXECUTOR"], "/customers", false],

    [["ACCOUNTING"], "/dashboard/executor", false],
    [["ACCOUNTING"], "/dashboard/accounting", true],
    [["ACCOUNTING"], "/quotations", true],
    [["ACCOUNTING"], "/quotations/BG-1042", true],
    [["ACCOUNTING"], "/quotations/BG-1042/snapshot", true],
    [["ACCOUNTING"], "/quotations/BG-1042/accounting", false],
    [["ACCOUNTING"], "/quotations/BG-1042/approval", false],
    [["ACCOUNTING"], "/quotations/BG-1042/edit", false],
    [["ACCOUNTING"], "/quotations/BG-1042/consolidation", false],
    [["ACCOUNTING"], "/quotations/BG-1042/qa", false],
    [["ACCOUNTING"], "/quotations/BG-1042/rnd", false],
    [["ACCOUNTING"], "/quotations/new", false],
    [["ACCOUNTING"], "/reports/resubmit", true],
    [["ACCOUNTING"], "/tasks", true],
    [["ACCOUNTING"], "/customers", false],

    [["SALES", "ADMIN"], "/quotations/new", true],
    [["SALES", "ADMIN"], "/quotations/BG-1042/edit", true],
    [["SALES", "ADMIN"], "/quotations/BG-1042/send", true],
    [["SALES", "ADMIN"], "/quotations/BG-1042/approval", false],
    [["SALES", "ADMIN"], "/quotations/BG-1042/qa", false],
    [["QA", "SALES"], "/quotations/BG-1042/qa", true],
    [["QA", "SALES"], "/quotations/BG-1042/rnd", true],
    [["SALES", "ADMIN"], "/admin", true],
    [["SALES", "ADMIN"], "/dashboard", true],
    [["SALES", "ADMIN"], "/dashboard/admin", true],
    [["ADMIN", "SALES"], "/quotations/new", true],

    [["QA", "SALES"], "/tasks", true],
    [["QA", "SALES"], "/quotations/new", true],
    [["QA", "SALES"], "/dashboard/qa", true],
    [["SALES", "QA"], "/customers/KH01/quotes", true],

    [["QA"], "/quotations/BG-1042/files", true],
    [["QA"], "/quotations/BG-1042/history", true],
    [["QA"], "/quotations/BG-1042/sla", true],
    [["QA"], "/quotations/BG-1042/approval", false],
    [["QA"], "/quotations/BG-1042/revisions", true],
    [["ADMIN"], "/quotations/resubmit", false],
    [["ADMIN"], "/quotations/similar-customer", false],
    [["SALES"], "/quotations/BG-1042/files", true],
    [["SALES"], "/quotations/BG-1042/history", true],
    [["SALES"], "/quotations/BG-1042/sla", true],
    [["SALES"], "/quotations/BG-1042/approval", false],
    [["SALES"], "/quotations/BG-1042/revisions", true],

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
    [["SALES"], "/shared/approve", true],
    [["SALES"], "/shared/reject", true],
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
    [[], "/shared/approve", false],
    [[], "/shared/reject", false],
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
