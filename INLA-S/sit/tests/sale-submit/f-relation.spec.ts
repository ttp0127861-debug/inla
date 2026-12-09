import {
  test,
  expect,
  useSitCustomer,
  ensureSitCustomer,
  expectStillDraft,
  removeSalesRelation,
  salesEmail,
  openNewFormForSitCustomer,
  fillLineViaUi,
  validLineSpec,
  errorBanner,
} from "../../lib/sale-submit.ts";
import { apiCall } from "../../lib/fixtures.ts";
import { codesCleanedAfterAll, rolePage } from "../../lib/prepare.ts";
import { hasAccount } from "../../lib/accounts.ts";
import type { Browser } from "@playwright/test";
import { RUN_TAG, openEdit, saveDraftAndWait, submitButton, toast } from "../../lib/app.ts";

/**
 * SS-F. Quan hệ Sales–khách phải còn hiệu lực lúc tạo, lưu nháp và gửi. Mất quan hệ → 400 `CUSTOMER_NOT_ASSIGNED`;
 * trên form «Lưu & xử lý» hiện toast «Khách hàng <tên> đã không gán cho bạn. Liên hệ admin để biết chi tiết.».
 * Trường hợp: Sales lưu nháp cho khách X, ADMIN gỡ quan hệ, Sales bấm «Lưu & xử lý».
 * Các case chỉ gọi API (SS-F1..F4) ở bộ IT (`INLA-S/it/tests/sale-submit/f-relation.spec.ts`).
 */
const sit = useSitCustomer();
const uiCodes = codesCleanedAfterAll();
const removeOwnRelation = async (browser: Browser) => removeSalesRelation(await rolePage(browser, "admin"), sit().code, salesEmail("sales"));

test.afterEach(async ({ browser }) => {
  const admin = await rolePage(browser, "admin");
  if (hasAccount("sales2")) {
    const res = await apiCall(admin, "POST", `/customers/${sit().code}/sales/${encodeURIComponent(salesEmail("sales2"))}/remove`, {});
    if (![200, 404, 409].includes(res.status)) console.warn(`Không gỡ được quan hệ sales2: ${res.status}`);
  }
  await ensureSitCustomer(admin); // trả quan hệ của sales và trạng thái chuẩn
});

test.describe("SS-F. Quan hệ Sales–khách", () => {
  test("SS-F5 UI: gỡ quan hệ khi form sửa đang mở, bấm «Lưu & xử lý» → toast có tên khách, không banner, ở lại form, nháp còn nguyên", async ({ page, browser }) => {
    test.setTimeout(45_000);
    await openNewFormForSitCustomer(page);
    await fillLineViaUi(page, 0, validLineSpec(`${RUN_TAG} F5`));
    const code = await saveDraftAndWait(page);
    uiCodes.push(code);
    await openEdit(page, code);
    await expect(submitButton(page)).toBeEnabled();
    await removeOwnRelation(browser);
    const put = page.waitForResponse((r) => r.request().method() === "PUT" && r.url().endsWith(`/quotations/${code}`), { timeout: 20_000 });
    await submitButton(page).click();
    expect((await put).status(), "PUT nháp bị chặn vì mất quan hệ").toBe(400);
    // Toast tự tắt sau 4,5 giây; chờ nó xuất hiện ngay sau response, không chờ nó biến mất.
    await expect(toast(page, `Khách hàng ${sit().name} đã không gán cho bạn. Liên hệ admin để biết chi tiết.`)).toBeVisible();
    await expect(errorBanner(page)).toHaveCount(0);
    await expect(page).toHaveURL(/\/edit$/);
    await expectStillDraft(page, code);
  });
});
