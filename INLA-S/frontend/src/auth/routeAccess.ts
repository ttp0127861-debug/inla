import { matchPath } from "react-router-dom";

/**
 * Route allow-list.
 *
 * mapPermittedURLs unions the pattern list of every known group the user
 * belongs to. canAccessPath resolves a pathname to the single most specific
 * declared pattern, then approves only when that pattern string is in the list.
 * A dynamic segment does not swallow a static route: /quotations/new stays
 * /quotations/new even though /quotations/:code would also match it.
 */

/** RequirePath sends a denial here. These stay open so the redirect does not loop. */
const sessionShellPatterns = ["/shared/forbidden", "/shared/not-found"] as const;

const profileAndSharedPatterns = [
  "/profile",
  "/shared/states",
  "/shared/loading",
  "/shared/empty",
  "/shared/validation",
  "/shared/forbidden",
  "/shared/not-found",
  "/shared/upload",
  "/shared/preview",
  "/shared/conflict",
  "/shared/cancel",
  "/shared/complete",
  "/shared/outcome",
  "/shared/resubmit-reason",
  "/shared/deactivate",
  "/shared/toasts",
] as const;

const customerPatterns = [
  "/customers",
  "/customers/new",
  "/customers/:code",
  "/customers/:code/edit",
  "/customers/:code/deactivate",
  "/customers/:code/contacts",
  "/customers/:code/contacts/new",
  "/customers/:code/contacts/:contactId/edit",
  "/customers/:code/contacts/:contactId/deactivate",
  "/customers/:code/sales",
  "/customers/:code/quotes",
  "/customers/:code/history",
] as const;

const reportPatterns = [
  "/reports",
  "/reports/business",
  "/reports/departments",
  "/reports/resubmit",
] as const;

/** Màn «Công việc»: chỉ SALES, QA, R&D, EXECUTOR (cùng `sectionsFor`). */
const taskPatterns = ["/tasks"] as const;

const adminPatterns = [
  "/admin",
  "/admin/users/new",
  "/admin/users/:username/edit",
  "/admin/users/:username/reset",
  "/admin/users/:username/replace",
  "/admin/sla",
  "/admin/sla/edit",
  "/admin/sla/history",
] as const;

/** Every tab of one quotation. Who may edit a form on a tab is `formEditGroups`. */
const quotationViewPattern = "/quotations/:code/*";

/** Create flows. SALES clones their own draft; ADMIN also gets clone (non-draft, picks a step). New and resubmit stay on SALES only. */
const quotationCreatePattern = [
  "/quotations/new",
  "/quotations/clone",
  "/quotations/resubmit",
] as const;

/**
 * Forms inside a quotation. Opening a tab needs no role beyond viewing the
 * quotation; these lists say which group may edit the form on it. The page adds
 * the record conditions (status, open task, owner).
 */
export type QuotationForm = "salesDraft" | "qa" | "rnd" | "consolidation";

const formEditGroups: Record<QuotationForm, readonly string[]> = {
  salesDraft: ["SALES"],
  qa: ["QA"],
  rnd: ["R&D"],
  consolidation: ["EXECUTOR"],
};

/**
 * Đơn giá EXECUTOR: ADMIN, DIRECTOR, EXECUTOR, SALES, ACCOUNTING xem được; QA và R&D (đứng riêng) không. Quyền là hợp các
 * nhóm. Backend cũng xóa `unitPrice` khỏi response của người không được xem; FE ẩn cột/dòng để không hiện «—» thừa.
 */
const EXECUTOR_PRICE_VIEW_GROUPS = ["ADMIN", "DIRECTOR", "EXECUTOR", "SALES", "ACCOUNTING"] as const;

export function canViewExecutorPrice(groups: readonly string[] | undefined): boolean {
  return EXECUTOR_PRICE_VIEW_GROUPS.some((group) => groups?.includes(group));
}

export function canEditForm(groups: readonly string[], form: QuotationForm): boolean {
  return formEditGroups[form].some((group) => groups.includes(group));
}

/**
 * QUO-01 list. Every known group may open this exact path.
 * The sidebar item stays on ADMIN only (`sectionsFor` in cognito.ts).
 * `/quotations/:code/accounting`, `/send` and `/approval` (Director step, migration `055`) no longer exist; they stay in the catalog
 * so the view pattern does not open them.
 * Draft, owner, and workflow status stay on the page and the API.
 */
const quotationListPattern = "/quotations";
const blockedQuotationPatterns = [
  "/quotations/:code/accounting",
  "/quotations/:code/send",
  "/quotations/:code/approval",
] as const;
const permittedByGroup: Record<string, readonly string[]> = {
  ADMIN: [
    "/dashboard/admin",
    quotationListPattern,
    "/quotations/clone",
    quotationViewPattern,
    ...customerPatterns,
    ...reportPatterns,
    ...adminPatterns,
    ...profileAndSharedPatterns,
  ],
  DIRECTOR: [
    "/dashboard/director",
    quotationListPattern,
    quotationViewPattern,
    ...reportPatterns,
    ...profileAndSharedPatterns,
  ],
  EXECUTOR: [
    "/dashboard/executor",
    quotationListPattern,
    quotationViewPattern,
    ...taskPatterns,
    ...reportPatterns,
    ...profileAndSharedPatterns,
  ],
  SALES: [
    "/dashboard",
    quotationListPattern,
    quotationViewPattern,
    ...quotationCreatePattern,
    "/quotations/similar-product",
    "/quotations/similar-customer",
    "/quotations/:code/edit",
    ...taskPatterns,
    ...customerPatterns,
    ...profileAndSharedPatterns,
  ],
  QA: [
    "/dashboard/qa",
    quotationListPattern,
    quotationViewPattern,
    ...taskPatterns,
    ...profileAndSharedPatterns,
  ],
  "R&D": [
    "/dashboard/rnd",
    quotationListPattern,
    quotationViewPattern,
    ...taskPatterns,
    ...profileAndSharedPatterns,
  ],
  ACCOUNTING: [
    "/dashboard/accounting",
    quotationListPattern,
    quotationViewPattern,
    ...reportPatterns,
    ...profileAndSharedPatterns,
  ],
};

const routeCatalog: readonly string[] = uniquePatterns([
  ...sessionShellPatterns,
  ...blockedQuotationPatterns,
  ...Object.values(permittedByGroup).flat(),
]);

export function mapPermittedURLs(groups: string[]): string[] {
  const permitted = new Set<string>(sessionShellPatterns);
  for (const group of groups) {
    const patterns = permittedByGroup[group];
    if (!patterns) continue;
    for (const pattern of patterns) permitted.add(pattern);
  }
  return [...permitted];
}

export function canAccessPath(permittedURLs: string[], path: string): boolean {
  const normalized = normalizePath(path);
  const pattern = resolvePattern(normalized, permittedURLs);
  if (!pattern) return false;
  return permittedURLs.includes(pattern);
}

function normalizePath(path: string): string {
  const withoutHash = path.split("#")[0] ?? "";
  const withoutQuery = withoutHash.split("?")[0] ?? "";
  let decoded = withoutQuery;
  try {
    decoded = decodeURIComponent(withoutQuery);
  } catch {
    decoded = withoutQuery;
  }
  if (decoded.length > 1) decoded = decoded.replace(/\/+$/, "");
  return decoded;
}

function resolvePattern(path: string, permittedURLs: string[]): string | null {
  const candidates = uniquePatterns([...routeCatalog, ...permittedURLs]);
  let best: string | null = null;
  let bestRank = -1;
  for (const pattern of candidates) {
    const matched = matchPath({ path: pattern, end: true, caseSensitive: true }, path);
    if (!matched) continue;
    const rank = patternRank(pattern);
    if (rank > bestRank) {
      best = pattern;
      bestRank = rank;
    }
  }
  return best;
}

function patternRank(pattern: string): number {
  const segments = pattern.split("/").filter(Boolean);
  let staticCount = 0;
  for (const segment of segments) {
    if (!segment.startsWith(":") && !segment.startsWith("*")) staticCount += 1;
  }
  return staticCount * 1000 - segments.length;
}

function uniquePatterns(patterns: readonly string[]): string[] {
  return [...new Set(patterns)];
}
