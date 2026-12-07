import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import type { Browser, Page } from "@playwright/test";
import { test, apiCall, pageAs } from "../../lib/fixtures.ts";
import type { Role } from "../../lib/accounts.ts";
import type { CustomerListResponse, Quotation } from "../../lib/api/index.ts";

/**
 * UX capture (project `ux`, không phải SIT): chụp các màn hình theo role và cỡ màn hình, kèm nội dung hộp
 * `alert`/`confirm` gốc (không chụp được). Kết quả: $UX_SHOTS_DIR (mặc định ux-shots/) gồm PNG và manifest.json,
 * workflow Claude UX Scan đọc. Chỉ mở trang và form, không lưu, không gửi: không tạo nháp, không đổi dữ liệu.
 * Không assert nội dung màn hình: dữ liệu dev thay đổi, màn nào lỗi thì ảnh lỗi chính là bằng chứng UX.
 */
const OUT = resolve(process.env.UX_SHOTS_DIR || "ux-shots");
const VIEWPORTS = { desktop: { width: 1440, height: 900 }, mobile: { width: 390, height: 844 } } as const;
type Viewport = keyof typeof VIEWPORTS;
type Who = Role | "guest";
type Shot = { file: string; role: Who; viewport: Viewport; screen: string; url: string; source: string[]; dialogs: string[]; note?: string };
const shots: Shot[] = [];

const FE = "INLA-S/frontend/src";
const SHELL = [`${FE}/components/ui/AppShell.tsx`, `${FE}/components/ui/Sidebar.tsx`, `${FE}/components/ui/Header.tsx`];
const SOURCES = {
  auth: [`${FE}/pages/auth/AuthPages.tsx`, `${FE}/auth/cognito.ts`],
  dashboard: [`${FE}/pages/dashboard/DashboardPages.tsx`, `${FE}/pages/dashboard/dashboardShared.tsx`, ...SHELL],
  profile: [`${FE}/pages/dashboard/DashboardPages.tsx`, ...SHELL],
  quotations: [`${FE}/pages/quotation/QuotePages.tsx`, `${FE}/pages/quotation/quotationListUi.tsx`, ...SHELL],
  quotation: [`${FE}/pages/quotation/QuotationLayout.tsx`, `${FE}/pages/quotation/QuotePages.tsx`, `${FE}/pages/quotation/Bm02LineItemsView.tsx`, ...SHELL],
  quotationNew: [`${FE}/pages/quotation/QuotePages.tsx`, `${FE}/pages/quotation/sales/SaleQuoteForm.tsx`, `${FE}/pages/quotation/Bm02LineItemsEditor.tsx`, ...SHELL],
  tasks: [`${FE}/pages/history/HistoryPages.tsx`, ...SHELL],
  reports: [`${FE}/pages/reports/ReportPages.tsx`, `${FE}/pages/reports/ReportFilters.tsx`, ...SHELL],
  customers: [`${FE}/pages/customer/CustomerPages.tsx`, ...SHELL],
  customerNew: [`${FE}/pages/customer/CustomerCreateForm.tsx`, `${FE}/pages/customer/CustomerPages.tsx`, ...SHELL],
  admin: [`${FE}/pages/admin/AdminPages.tsx`, ...SHELL],
  forbidden: [`${FE}/pages/shared/SharedPages.tsx`, `${FE}/App.tsx`, `${FE}/auth/routeAccess.ts`],
} satisfies Record<string, string[]>;

/** Một màn cần chụp. `path` nhận mã báo giá / khách mẫu của role; trả null thì bỏ (role không có dữ liệu mẫu). */
type Screen = {
  screen: string;
  path: string | ((s: Samples) => string | null);
  source: string[];
  mobile?: boolean;
  note?: string;
};
type Samples = { quotation: string | null; customer: string | null };

const quotationTab = (tab = "") => (s: Samples) => (s.quotation ? `/quotations/${encodeURIComponent(s.quotation)}${tab}` : null);
const COMMON = (home: string): Screen[] => [
  { screen: "home", path: home, source: SOURCES.dashboard, mobile: true },
  { screen: "quotations", path: "/quotations", source: SOURCES.quotations, mobile: true },
  { screen: "quotation", path: quotationTab(), source: SOURCES.quotation, mobile: true, note: "báo giá đầu tiên role này thấy" },
  { screen: "quotation-files", path: quotationTab("/files"), source: SOURCES.quotation },
  { screen: "quotation-history", path: quotationTab("/history"), source: SOURCES.quotation },
  { screen: "profile", path: "/profile", source: SOURCES.profile },
];
const TASKS: Screen = { screen: "tasks", path: "/tasks", source: SOURCES.tasks };
const REPORTS: Screen = { screen: "reports", path: "/reports", source: SOURCES.reports };
const FORBIDDEN = (path: string): Screen => ({ screen: "forbidden", path, source: SOURCES.forbidden, note: `mở ${path}, role không có quyền` });

/** Màn theo role, theo `INLA-S/frontend/src/auth/routeAccess.ts` (permittedByGroup) và `cognito.ts` (homeByGroup). */
const PLAN: Record<Exclude<Role, "sales2">, Screen[]> = {
  sales: [
    ...COMMON("/dashboard"),
    { screen: "quotation-new", path: "/quotations/new", source: SOURCES.quotationNew, mobile: true, note: "form mở, không lưu" },
    { screen: "customers", path: "/customers", source: SOURCES.customers },
    { screen: "customer", path: (s) => (s.customer ? `/customers/${encodeURIComponent(s.customer)}` : null), source: SOURCES.customers },
    { screen: "customer-new", path: "/customers/new", source: SOURCES.customerNew, note: "form mở, không gửi" },
    FORBIDDEN("/admin"),
  ],
  admin: [
    ...COMMON("/dashboard/admin"),
    TASKS,
    REPORTS,
    { screen: "customers", path: "/customers", source: SOURCES.customers },
    { screen: "admin-users", path: "/admin", source: SOURCES.admin },
    { screen: "admin-user-new", path: "/admin/users/new", source: SOURCES.admin, note: "form mở, không gửi" },
    { screen: "admin-sla", path: "/admin/sla", source: SOURCES.admin },
    FORBIDDEN("/quotations/new"),
  ],
  director: [...COMMON("/dashboard/director"), { screen: "quotation-approval", path: quotationTab("/approval"), source: SOURCES.quotation }, REPORTS, FORBIDDEN("/customers")],
  executor: [...COMMON("/dashboard/executor"), { screen: "quotation-consolidation", path: quotationTab("/consolidation"), source: SOURCES.quotation }, TASKS, REPORTS, FORBIDDEN("/customers")],
  qa: [...COMMON("/dashboard/qa"), { screen: "quotation-qa", path: quotationTab("/qa"), source: SOURCES.quotation }, TASKS, FORBIDDEN("/customers")],
  rnd: [...COMMON("/dashboard/rnd"), { screen: "quotation-qa", path: quotationTab("/qa"), source: SOURCES.quotation }, TASKS, FORBIDDEN("/customers")],
  accounting: [...COMMON("/dashboard/accounting"), TASKS, REPORTS, FORBIDDEN("/customers")],
};

test.describe.configure({ mode: "serial" });
test.setTimeout(300_000);

test.beforeAll(() => mkdirSync(OUT, { recursive: true }));
test.afterAll(() => {
  writeFileSync(join(OUT, "manifest.json"), JSON.stringify({ takenAt: new Date().toISOString(), shots }, null, 2));
});

async function settle(page: Page) {
  await page.waitForLoadState("networkidle", { timeout: 15_000 }).catch(() => {});
  await page.waitForTimeout(500);
}

/** Ghi nội dung dialog gốc; dialog bị đóng (Cancel) nên không xác nhận gì. */
function watchDialogs(page: Page): string[] {
  const seen: string[] = [];
  page.on("dialog", (d) => {
    seen.push(`${d.type()}: ${d.message()}`);
    void d.dismiss().catch(() => {});
  });
  return seen;
}

async function snap(page: Page, dialogs: string[], s: Omit<Shot, "file" | "url" | "dialogs">) {
  await settle(page);
  const file = `${s.role}-${s.viewport}-${s.screen}.png`;
  await page.screenshot({ path: join(OUT, file), fullPage: true });
  shots.push({ ...s, file, url: new URL(page.url()).pathname, dialogs: dialogs.splice(0) });
}

async function guestPage(browser: Browser, viewport: Viewport) {
  const context = await browser.newContext({ storageState: { cookies: [], origins: [] }, viewport: VIEWPORTS[viewport] });
  const page = await context.newPage();
  return { page, close: () => context.close() };
}

/** Báo giá và khách đầu tiên role này đọc được (qua API, như frontend). Không có thì các màn cần chúng bị bỏ. */
async function samplesFor(page: Page, role: Role): Promise<Samples> {
  const list = await apiCall(page, "GET", "/quotations?page=1&pageSize=5");
  const quotations = list.status === 200 ? ((list.json as { quotations?: Quotation[] }).quotations ?? []) : [];
  const quotation = quotations.find((q) => q.code)?.code ?? null;
  let customer: string | null = null;
  if (role === "sales") {
    const res = await apiCall(page, "GET", "/customers?status=1&pageSize=1");
    if (res.status === 200) customer = (res.json as CustomerListResponse).customers[0]?.code ?? null;
  }
  return { quotation, customer };
}

for (const viewport of Object.keys(VIEWPORTS) as Viewport[]) {
  test(`UX khách ${viewport}: đăng nhập, lỗi, quên mật khẩu`, async ({ browser }) => {
    const { page, close } = await guestPage(browser, viewport);
    const dialogs = watchDialogs(page);
    const base = { role: "guest" as const, viewport, source: SOURCES.auth };
    const login = page.getByRole("button", { name: "Đăng nhập", exact: true });
    try {
      await page.goto("/");
      await snap(page, dialogs, { ...base, screen: "login" });
      await login.click();
      await snap(page, dialogs, { ...base, screen: "login-empty", note: "bấm Đăng nhập khi chưa nhập gì" });
      await page.getByPlaceholder("nhapemail@inla.vn").fill("ux-khong-ton-tai@inla.vn");
      await page.getByPlaceholder("Nhập mật khẩu").fill("SaiMatKhau123");
      await login.click();
      await page.waitForTimeout(3_000);
      await snap(page, dialogs, { ...base, screen: "login-wrong", note: "email không tồn tại, mật khẩu sai" });
      for (const [screen, path] of [
        ["forgot", "/forgot"],
        ["reset", "/reset"],
        ["session-expired", "/session-expired"],
        ["login-required", "/login-required"],
      ] as const) {
        await page.goto(path);
        await snap(page, dialogs, { ...base, screen });
      }
    } finally {
      await close();
    }
  });
}

for (const viewport of Object.keys(VIEWPORTS) as Viewport[]) {
  for (const role of Object.keys(PLAN) as (keyof typeof PLAN)[]) {
    test(`UX ${role} ${viewport}`, async ({ browser }) => {
      const { page, close } = await pageAs(browser, role);
      try {
        await page.setViewportSize(VIEWPORTS[viewport]);
        const dialogs = watchDialogs(page);
        await page.goto("/profile");
        const samples = await samplesFor(page, role);
        for (const s of PLAN[role]) {
          if (viewport === "mobile" && !s.mobile) continue;
          const path = typeof s.path === "string" ? s.path : s.path(samples);
          if (!path) continue;
          await page.goto(path);
          await snap(page, dialogs, { role, viewport, screen: s.screen, source: s.source, note: s.note });
        }
      } finally {
        await close();
      }
    });
  }
}
