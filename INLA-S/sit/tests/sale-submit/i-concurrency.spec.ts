import { test, expect, useSitCustomer, createDraftFor, uiReadyLine, revisionsOf, errorBanner } from "../../lib/sale-submit.ts";
import { apiCall } from "../../lib/fixtures.ts";
import { RUN_TAG, openEdit, submitButton } from "../../lib/app.ts";
import { prepared, rolePage } from "../../lib/prepare.ts";

/** SS-I. Song song và idempotency (UI). Hai submit song song qua API (SS-I1) ở bộ IT. */
const sit = useSitCustomer();
const draft = prepared(async (browser, codes) => {
  const sales = await rolePage(browser, "sales");
  const I2 = await createDraftFor(sales, sit(), [uiReadyLine(1, `${RUN_TAG} I2`)]);
  codes.push(I2);
  return { I2 };
});

test.describe("SS-I. Song song", () => {
  test("SS-I2 hai tab: tab A gửi trước, tab B bấm «Lưu & xử lý» → PUT 409, banner, trạng thái không đổi thêm", async ({ page, context }) => {
    test.setTimeout(45_000);
    const code = draft().I2;
    const tabB = await context.newPage();
    try {
      await openEdit(page, code);
      await openEdit(tabB, code);
      await submitButton(page).click();
      await expect(page).toHaveURL(new RegExp(`/quotations/${code}$`), { timeout: 45_000 });
      const put = tabB.waitForResponse((r) => r.request().method() === "PUT" && r.url().endsWith(`/quotations/${code}`), { timeout: 20_000 });
      await submitButton(tabB).click();
      expect((await put).status()).toBe(409);
      await expect(errorBanner(tabB)).toBeVisible({ timeout: 20_000 });
      expect(await revisionsOf(page, code)).toHaveLength(1);
      expect((await apiCall(page, "GET", `/quotations/${code}`)).status).toBe(200);
    } finally {
      await tabB.close();
    }
  });
});
