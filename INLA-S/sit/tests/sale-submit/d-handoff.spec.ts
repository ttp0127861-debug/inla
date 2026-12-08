import {
  test,
  expect,
  useSitCustomer,
  createDraftFor,
  uiReadyLine,
  submitViaApi,
  requireSales2,
  anyPageContains,
} from "../../lib/sale-submit.ts";
import { apiCall, pageAs } from "../../lib/fixtures.ts";
import { RUN_TAG, saveDraftButton, submitButton } from "../../lib/app.ts";
import { apiSession, prepared, rolePage } from "../../lib/prepare.ts";
import type { Role } from "../../lib/accounts.ts";

/**
 * SS-D. Chuyển giao sau submit (chỉ đọc, đúng phạm vi đã chốt): Sales thấy trạng thái, QA/R&D thấy task chung qa_rnd_review,
 * các role khác thấy báo giá nhưng không sửa được, Sales khác không thấy. Việc QA/R&D xử lý tiếp thuộc SIT khác.
 * Case API gọi qua phiên dùng lại theo role (20 giây); case UI mở phiên riêng (45 giây).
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

const READERS: Role[] = ["sales", "admin", "director", "executor", "qa", "rnd", "accounting"];

test.describe("SS-D. Chuyển giao sang role khác", () => {
  for (const role of READERS) {
    test(`SS-D1 ${role}: đọc được báo giá qa_rnd_review qua GET và danh sách`, async ({ browser }) => {
      const as = await apiSession(browser, role);
      try {
        const got = await apiCall(as.page, "GET", `/quotations/${code}`);
        expect(got.status).toBe(200);
        expect((got.json as { quotation: { workflowStatus: string } }).quotation.workflowStatus).toBe("qa_rnd_review");
        expect(await anyPageContains(as.page, "/quotations?workflowStatus=qa_rnd_review", code), "danh sách qa_rnd_review có báo giá").toBe(true);
      } finally {
        await as.close();
      }
    });
  }

  for (const role of ["qa", "rnd"] as const) {
    test(`SS-D1 ${role}: hộp task có báo giá với task chung qa_rnd_review`, async ({ browser }) => {
      const as = await apiSession(browser, role);
      try {
        // Hộp task sắp theo deadline: task mới nằm cuối, nên đọc mọi trang.
        expect(await anyPageContains(as.page, "/tasks", code), "hộp task có báo giá").toBe(true);
      } finally {
        await as.close();
      }
    });
  }

  test("SS-D1 sales2: không thấy báo giá (GET 404, danh sách không có)", async ({ browser }) => {
    requireSales2();
    const as = await apiSession(browser, "sales2");
    try {
      expect((await apiCall(as.page, "GET", `/quotations/${code}`)).status).toBe(404);
      expect(await anyPageContains(as.page, "/quotations?workflowStatus=qa_rnd_review", code), "danh sách của sales2").toBe(false);
    } finally {
      await as.close();
    }
  });

  for (const role of ["qa", "rnd", "admin", "director", "executor", "accounting"] as const) {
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
