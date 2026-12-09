import type { Browser, Page } from "@playwright/test";
import { test, expect, useSitCustomer, createDraftFor, uiReadyLine, submitViaApi, pageAsSales2 } from "../../lib/sale-submit.ts";
import { pageAs } from "../../lib/fixtures.ts";
import { NON_SALES_ROLES } from "../../lib/accounts.ts";
import { RUN_TAG, saveDraftButton, submitButton } from "../../lib/app.ts";
import { prepared, rolePage } from "../../lib/prepare.ts";

/**
 * SS-G. Ma trận quyền trên UI: role không phải SALES và Sales khác không vào được form tạo / sửa, không có nút gửi.
 * Ma trận API (role × endpoint ghi × trạng thái, không token, token giả) ở bộ IT. Case UI mở phiên riêng (45 giây).
 */
const sit = useSitCustomer();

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

/** Case UI: phiên riêng, đóng khi xong. */
async function withRole(browser: Browser, role: (typeof NON_SALES_ROLES)[number] | "sales", fn: (page: Page) => Promise<void>): Promise<void> {
  const as = await pageAs(browser, role);
  try {
    await fn(as.page);
  } finally {
    await as.close();
  }
}

test.describe("SS-G. Ma trận role: UI", () => {
  test.describe.configure({ timeout: 45_000 });
  // Từng role đã có unit test (routeAccess.test.ts, canEditForm) và ma trận API ở bộ IT; SIT chỉ kiểm nối dây thật với một role đại diện.
  for (const role of ["accounting"] as const satisfies readonly (typeof NON_SALES_ROLES)[number][]) {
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
