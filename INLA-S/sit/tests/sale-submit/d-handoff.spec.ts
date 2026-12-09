import {
  test,
  expect,
  useSitCustomer,
  createDraftFor,
  uiReadyLine,
  submitViaApi,
} from "../../lib/sale-submit.ts";
import { pageAs } from "../../lib/fixtures.ts";
import { RUN_TAG, saveDraftButton, submitButton } from "../../lib/app.ts";
import { prepared, rolePage } from "../../lib/prepare.ts";

/**
 * SS-D. Chuyển giao sau submit (chỉ đọc, đúng phạm vi đã chốt): các role khác thấy báo giá trên màn xem nhưng không sửa được.
 * Phần đọc qua API (SS-D1: GET, danh sách, hộp task, Sales khác không thấy) ở bộ IT. Case UI mở phiên riêng (45 giây).
 */
const sit = useSitCustomer();
let code = "";
const ready = prepared(async (browser, codes) => {
  const sales = await rolePage(browser, "sales");
  code = await createDraftFor(sales, sit(), [uiReadyLine(1, `${RUN_TAG} D`)]);
  codes.push(code);
  expect((await submitViaApi(sales, code)).status).toBe(200);
});
test.beforeEach(() => ready());

test.describe("SS-D. Chuyển giao sang role khác", () => {
  // Quyền theo từng role đã có unit test (routeAccess.test.ts) và ma trận API ở bộ IT; SIT chỉ kiểm nối dây thật với một role đại diện.
  for (const role of ["executor"] as const) {
    test(`SS-D2 ${role} (UI): mở màn xem thấy báo giá, không có nút sửa; /edit bị chặn`, async ({ browser }) => {
      test.setTimeout(45_000);
      const as = await pageAs(browser, role);
      try {
        await as.page.goto(`/quotations/${code}`);
        await expect(as.page.getByText(`${RUN_TAG} D`).first()).toBeVisible({ timeout: 30_000 });
        await expect(submitButton(as.page)).toHaveCount(0);
        await expect(saveDraftButton(as.page)).toHaveCount(0);
        await as.page.goto(`/quotations/${code}/edit`);
        // Bị chuyển khỏi form sửa (về màn xem hoặc trang cấm), không chỉ «không có nút bật».
        await expect(as.page).not.toHaveURL(/\/edit$/, { timeout: 20_000 });
        await as.page.waitForLoadState("networkidle");
        await expect(submitButton(as.page).and(as.page.locator(":enabled"))).toHaveCount(0);
        await expect(saveDraftButton(as.page).and(as.page.locator(":enabled"))).toHaveCount(0);
      } finally {
        await as.close();
      }
    });
  }

  test("SS-D3 sales chủ (UI): xem được báo giá, mọi nút sửa bị khóa hoặc ẩn", async ({ page }) => {
    test.setTimeout(45_000);
    await page.goto(`/quotations/${code}`);
    await expect(page.getByText(`${RUN_TAG} D`).first()).toBeVisible({ timeout: 30_000 });
    await expect(submitButton(page).and(page.locator(":enabled"))).toHaveCount(0);
    await expect(saveDraftButton(page).and(page.locator(":enabled"))).toHaveCount(0);
  });
});
