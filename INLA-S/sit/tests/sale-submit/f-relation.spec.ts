import {
  test,
  expect,
  useSitCustomer,
  ensureSitCustomer,
  uiReadyLine,
  createDraftFor,
  submitViaApi,
  expectStillDraft,
  expectSubmitted,
  removeSalesRelation,
  addSalesRelation,
  requireSales2,
  salesEmail,
  openNewFormForSitCustomer,
  fillLineViaUi,
  validLineSpec,
  errorBanner,
} from "../../lib/sale-submit.ts";
import { apiCall } from "../../lib/fixtures.ts";
import { codesCleanedAfterAll, prepared, rolePage } from "../../lib/prepare.ts";
import { hasAccount } from "../../lib/accounts.ts";
import type { Browser } from "@playwright/test";
import { RUN_TAG, openEdit, saveDraftAndWait, submitButton, toast } from "../../lib/app.ts";

/**
 * SS-F. Quan hệ Sales–khách phải còn hiệu lực lúc tạo, lưu nháp và gửi. Mất quan hệ → 400 `CUSTOMER_NOT_ASSIGNED`;
 * trên form «Lưu & xử lý» hiện toast «Khách hàng <tên> đã không gán cho bạn. Liên hệ admin để biết chi tiết.».
 * Trường hợp: Sales lưu nháp cho khách X, ADMIN gỡ quan hệ, Sales bấm «Lưu & xử lý».
 *
 * Không dùng mode serial: mỗi case tự tạo nháp riêng và `afterEach` trả quan hệ về chuẩn, nên các case độc lập.
 * Một case fail không được làm các case sau bị bỏ qua. Config chạy 1 worker và không fullyParallel, nên các case
 * vẫn chạy lần lượt theo thứ tự trong file và không giành nhau quan hệ của khách SIT.
 *
 * Nháp của các case API dựng song song một lần trong beforeAll (lúc quan hệ còn chuẩn); gọi API qua phiên dùng lại theo role.
 */
const sit = useSitCustomer();
const uiCodes = codesCleanedAfterAll();
const draft = prepared(async (browser, codes) => {
  const sales = await rolePage(browser, "sales");
  const keys = ["F1", "F2", "F2b", "F3", "F4"] as const;
  const made = await Promise.all(
    keys.map(async (key) => {
      const code = await createDraftFor(sales, sit(), [uiReadyLine(1, `${RUN_TAG} ${key}`)]);
      codes.push(code);
      return [key, code] as const;
    }),
  );
  return Object.fromEntries(made) as Record<(typeof keys)[number], string>;
});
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
  test("SS-F1 quan hệ còn hiệu lực: gửi được", async ({ browser }) => {
    const page = await rolePage(browser, "sales");
    const code = draft().F1;
    expect((await submitViaApi(page, code)).status).toBe(200);
    await expectSubmitted(page, code);
  });

  test("SS-F2 quan hệ bị gỡ sau khi lưu nháp: submit 400 CUSTOMER_NOT_ASSIGNED, nháp nguyên vẹn", async ({ browser }) => {
    const page = await rolePage(browser, "sales");
    const code = draft().F2;
    await removeOwnRelation(browser);
    const sub = await submitViaApi(page, code);
    expect(sub.status, `submit ${JSON.stringify(sub.json)}`).toBe(400);
    expect((sub.json as { error: { code: string; message: string } }).error).toMatchObject({
      code: "CUSTOMER_NOT_ASSIGNED",
      message: expect.stringMatching(/not assigned to you/i),
    });
    await expectStillDraft(page, code);
  });

  test("SS-F2b quan hệ bị gỡ: PUT nháp cũng bị chặn 400 CUSTOMER_NOT_ASSIGNED", async ({ browser }) => {
    const page = await rolePage(browser, "sales");
    const code = draft().F2b;
    await removeOwnRelation(browser);
    const put = await apiCall(page, "PUT", `/quotations/${code}`, {
      customerId: sit().id,
      contactId: sit().primaryContactId,
      lineItems: [uiReadyLine(1, `${RUN_TAG} F2b đổi`)],
    });
    expect(put.status, `PUT ${JSON.stringify(put.json)}`).toBe(400);
    expect((put.json as { error: { code: string } }).error.code).toBe("CUSTOMER_NOT_ASSIGNED");
  });

  test("SS-F2c tạo nháp mới cho khách đã gỡ quan hệ: 400, không tạo nháp", async ({ browser }) => {
    const page = await rolePage(browser, "sales");
    await removeOwnRelation(browser);
    const res = await apiCall(page, "POST", "/quotations", { customerId: sit().id, contactId: sit().primaryContactId, lineItems: [uiReadyLine(1, `${RUN_TAG} F2c`)] });
    expect(res.status, JSON.stringify(res.json)).toBe(400);
  });

  test("SS-F3 gỡ rồi gán lại quan hệ: gửi được", async ({ browser }) => {
    const page = await rolePage(browser, "sales");
    const code = draft().F3;
    const admin = await rolePage(browser, "admin");
    await removeSalesRelation(admin, sit().code, salesEmail("sales"));
    await addSalesRelation(admin, sit().code, salesEmail("sales"));
    expect((await submitViaApi(page, code)).status).toBe(200);
  });

  test("SS-F4 quan hệ chuyển sang sales2: sales bị chặn 400; sales2 không gửi được nháp của sales (404)", async ({ browser }) => {
    const page = await rolePage(browser, "sales");
    requireSales2();
    const code = draft().F4;
    const admin = await rolePage(browser, "admin");
    await removeSalesRelation(admin, sit().code, salesEmail("sales"));
    await addSalesRelation(admin, sit().code, salesEmail("sales2"));
    expect((await submitViaApi(await rolePage(browser, "sales2"), code)).status, "sales2 không phải chủ nháp").toBe(404);
    const sub = await submitViaApi(page, code);
    expect(sub.status, `sales submit ${JSON.stringify(sub.json)}`).toBe(400);
    expect((sub.json as { error: { code: string } }).error.code).toBe("CUSTOMER_NOT_ASSIGNED");
    await expectStillDraft(page, code);
  });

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
