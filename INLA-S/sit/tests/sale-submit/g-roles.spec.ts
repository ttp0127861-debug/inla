import type { Browser, Page } from "@playwright/test";
import {
  test,
  expect,
  useSitCustomer,
  createDraftFor,
  uiReadyLine,
  submitViaApi,
  expectStillDraft,
  pageAsSales2,
  requireSales2,
} from "../../lib/sale-submit.ts";
import { apiCall, apiNoAuth, API_URL, pageAs } from "../../lib/fixtures.ts";
import { NON_SALES_ROLES } from "../../lib/accounts.ts";
import { RUN_TAG, saveDraftButton, submitButton } from "../../lib/app.ts";
import { prepared, rolePage } from "../../lib/prepare.ts";

/**
 * SS-G. Ma trận quyền: 10 vai (sales chủ, sales2, 6 role khác, không token, token giả) × 5 endpoint ghi
 * × 3 trạng thái (nháp của chủ, nháp của Sales khác, báo giá đã gửi). Mã lỗi theo backend: `requireSales` chạy trước
 * nên role không phải SALES luôn 403; Sales không phải chủ thì 404; chủ thì theo trạng thái (409/400).
 * Chủ chỉ thử các thao tác BỊ TỪ CHỐI, không làm đổi hay xóa nháp.
 * Case API gọi qua phiên dùng lại theo role (20 giây); case UI mở phiên riêng (45 giây).
 */
const sit = useSitCustomer();

type Endpoint = { name: string; method: string; path: (c: string) => string; body: (c: string) => unknown };
const ENDPOINTS: Endpoint[] = [
  { name: "submit", method: "POST", path: (c) => `/quotations/${c}/submit`, body: () => ({}) },
  { name: "resubmit/submit", method: "POST", path: (c) => `/quotations/${c}/resubmit/submit`, body: () => ({ resubmitReason: "SIT" }) },
  { name: "resubmit/prepare", method: "POST", path: (c) => `/quotations/${c}/resubmit/prepare`, body: () => ({}) },
  { name: "PUT", method: "PUT", path: (c) => `/quotations/${c}`, body: () => ({ customerId: sit().id, contactId: sit().primaryContactId, lineItems: [{ lineNumber: 1 }] }) },
  { name: "DELETE", method: "DELETE", path: (c) => `/quotations/${c}`, body: () => undefined },
];

let own = "";
let submitted = "";

const ready = prepared(async (browser, codes) => {
  const sales = await rolePage(browser, "sales");
  [own, submitted] = await Promise.all([
    createDraftFor(sales, sit(), [uiReadyLine(1, `${RUN_TAG} G-own`)]),
    createDraftFor(sales, sit(), [uiReadyLine(1, `${RUN_TAG} G-sub`)]),
  ]);
  codes.push(own, submitted);
  expect((await submitViaApi(sales, submitted)).status).toBe(200);
});
test.beforeEach(() => ready());

/** Case API: phiên dùng lại của role (không mở context mới mỗi case). */
async function withApiRole(browser: Browser, role: (typeof NON_SALES_ROLES)[number] | "sales", fn: (page: Page) => Promise<void>): Promise<void> {
  await fn(await rolePage(browser, role));
}

/** Case UI: phiên riêng, đóng khi xong. */
async function withRole(browser: Browser, role: (typeof NON_SALES_ROLES)[number] | "sales", fn: (page: Page) => Promise<void>): Promise<void> {
  const as = await pageAs(browser, role);
  try {
    await fn(as.page);
  } finally {
    await as.close();
  }
}

test.describe("SS-G. Ma trận role: API", () => {
  for (const role of NON_SALES_ROLES) {
    for (const ep of ENDPOINTS) {
      for (const state of ["nháp của chủ", "báo giá đã gửi"] as const) {
        test(`SS-G ${role} ${ep.name} trên ${state} → 403`, async ({ browser }) => {
          const code = state === "nháp của chủ" ? own : submitted;
          await withApiRole(browser, role, async (page) => {
            const res = await apiCall(page, ep.method, ep.path(code), ep.body(code));
            expect(res.status, JSON.stringify(res.json)).toBe(403);
          });
        });
      }
    }
  }

  for (const ep of ENDPOINTS) {
    test(`SS-G sales2 ${ep.name} trên nháp và báo giá của sales → 404`, async ({ browser }) => {
      requireSales2();
      const other = await rolePage(browser, "sales2");
      for (const code of [own, submitted]) {
        const res = await apiCall(other, ep.method, ep.path(code), ep.body(code));
        expect(res.status, `${code} ${JSON.stringify(res.json)}`).toBe(404);
      }
    });
  }

  test("SS-G không token → 401 trên cả 5 endpoint, mọi trạng thái", async ({ browser }) => {
    const page = await rolePage(browser, "sales");
    for (const ep of ENDPOINTS) {
      for (const code of [own, submitted]) {
        expect(await apiNoAuth(page, ep.method, ep.path(code), ep.body(code)), `${ep.name} ${code}`).toBe(401);
      }
    }
  });

  test("SS-G token giả → 401 trên cả 5 endpoint", async ({ browser }) => {
    const page = await rolePage(browser, "sales");
    await page.goto("/dashboard");
    for (const ep of ENDPOINTS) {
      const status = await page.evaluate(
        async ({ url, method, body }) =>
          (
            await fetch(url, {
              method,
              headers: { authorization: "Bearer not-a-real-token", ...(body ? { "content-type": "application/json" } : {}) },
              body: body ? JSON.stringify(body) : undefined,
            })
          ).status,
        { url: `${API_URL}${ep.path(own)}`, method: ep.method, body: ep.body(own) },
      );
      expect(status, ep.name).toBe(401);
    }
  });

  test("SS-G sales chủ trên báo giá đã gửi: submit 409, PUT 409, DELETE 409, resubmit/prepare và resubmit/submit bị từ chối", async ({ browser }) => {
    const page = await rolePage(browser, "sales");
    expect((await apiCall(page, "POST", `/quotations/${submitted}/submit`, {})).status).toBe(409);
    expect((await apiCall(page, "PUT", `/quotations/${submitted}`, ENDPOINTS[3]!.body(submitted))).status).toBe(409);
    expect((await apiCall(page, "DELETE", `/quotations/${submitted}`)).status).toBe(409);
    expect([400, 409]).toContain((await apiCall(page, "POST", `/quotations/${submitted}/resubmit/prepare`, {})).status);
    expect([400, 409]).toContain((await apiCall(page, "POST", `/quotations/${submitted}/resubmit/submit`, { resubmitReason: "SIT" })).status);
  });

  test("SS-G sales chủ trên nháp NEW: resubmit/submit → 400 (nháp chỉ được submit, không re-submit); resubmit/prepare bị từ chối; nháp nguyên vẹn", async ({ browser }) => {
    const page = await rolePage(browser, "sales");
    const sub = await apiCall(page, "POST", `/quotations/${own}/resubmit/submit`, { resubmitReason: "SIT" });
    expect(sub.status, JSON.stringify(sub.json)).toBe(400);
    expect([400, 409]).toContain((await apiCall(page, "POST", `/quotations/${own}/resubmit/prepare`, {})).status);
    await expectStillDraft(page, own);
  });
});

test.describe("SS-G. Ma trận role: UI", () => {
  test.describe.configure({ timeout: 45_000 });
  for (const role of NON_SALES_ROLES) {
    test(`SS-G ${role} (UI): /quotations/new và /edit của nháp lẫn báo giá đã gửi bị chặn, không có nút «Lưu & xử lý»`, async ({ browser }) => {
      await withRole(browser, role, async (page) => {
        for (const path of ["/quotations/new", `/quotations/${own}/edit`, `/quotations/${submitted}/edit`]) {
          await page.goto(path);
          // Bị chuyển khỏi form (trang cấm hoặc màn xem), không chỉ «không có nút bật».
          await expect(page, path).not.toHaveURL(/\/(new|edit)$/, { timeout: 20_000 });
          await page.waitForLoadState("networkidle");
          await expect(submitButton(page).and(page.locator(":enabled")), path).toHaveCount(0);
          await expect(saveDraftButton(page).and(page.locator(":enabled")), path).toHaveCount(0);
        }
        await page.goto("/quotations/new");
        await expect(page).toHaveURL(/\/shared\/forbidden/);
      });
    });
  }

  test("SS-G sales2 (UI): /edit nháp và báo giá của sales → không tìm thấy, không có nút", async ({ browser }) => {
    const other = await pageAsSales2(browser);
    try {
      for (const code of [own, submitted]) {
        await other.page.goto(`/quotations/${code}/edit`);
        await other.page.waitForLoadState("networkidle");
        await expect(submitButton(other.page).and(other.page.locator(":enabled")), code).toHaveCount(0);
      }
    } finally {
      await other.close();
    }
  });
});
