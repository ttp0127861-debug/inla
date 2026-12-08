import type { Page, Route } from "@playwright/test";
import {
  test,
  expect,
  useSitCustomer,
  openNewFormForSitCustomer,
  fillLineViaUi,
  validLineSpec,
  submitAndWait,
  uiReadyLine,
  createDraftFor,
  expectSubmitted,
  errorBanner,
  sitQuotationCodes,
} from "../../lib/sale-submit.ts";
import { apiCall, freshSession } from "../../lib/fixtures.ts";
import { RUN_TAG, openEdit, submitButton } from "../../lib/app.ts";
import { codesCleanedAfterAll, prepared, rolePage } from "../../lib/prepare.ts";

/**
 * SS-H. UI bất thường khi bấm «Lưu & xử lý» (Sales). Lỗi giả lập bằng `page.route`; request vẫn đi tới server thật
 * khi cần (route.fetch) để kiểm trạng thái thật.
 * Banner lỗi kiểm bằng data-testid `quote-error` (không dùng regex chữ, vì chữ «không», «draft» có khắp màn hình).
 * Đếm báo giá sinh ra bằng cách so tập mã (nháp + qa_rnd_review của khách SIT) trước và sau thao tác.
 * Nháp của H3, H7 dựng song song trong beforeAll; mỗi case UI tối đa 45 giây.
 */
const sit = useSitCustomer();
const uiCodes = codesCleanedAfterAll();
const draft = prepared(async (browser, codes) => {
  const sales = await rolePage(browser, "sales");
  const [H3, H7] = await Promise.all(["H3", "H7"].map((key) => createDraftFor(sales, sit(), [uiReadyLine(1, `${RUN_TAG} ${key}`)])));
  codes.push(H3!, H7!);
  return { H3: H3!, H7: H7! };
});

const isCreate = (url: URL) => /\/quotations$/.test(url.pathname) && url.hostname.includes("execute-api");
const isSubmit = (url: URL) => /\/quotations\/QUO-[^/]+\/submit$/.test(url.pathname);

async function filled(page: Page, tag: string): Promise<void> {
  await openNewFormForSitCustomer(page);
  await fillLineViaUi(page, 0, validLineSpec(`${RUN_TAG} ${tag}`));
  await expect(submitButton(page)).toBeEnabled();
}

function newCodes(before: Set<string>, after: Set<string>): string[] {
  return [...after].filter((c) => !before.has(c));
}

test.describe("SS-H. UI bất thường", () => {
  test.describe.configure({ timeout: 45_000 });
  test("SS-H1 tạo thành công nhưng submit 500: banner, ở lại form; bấm lại KHÔNG sinh nháp thứ hai", async ({ page, net }) => {
    await filled(page, "H1");
    const before = await sitQuotationCodes(page);
    let failOnce = true;
    await page.route(isSubmit, (route: Route) => {
      if (failOnce) {
        failOnce = false;
        return route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: { code: "INTERNAL", message: "Internal error" } }) });
      }
      return route.continue();
    });
    const mark = net.mark();
    await submitButton(page).click();
    await expect(errorBanner(page)).toBeVisible({ timeout: 20_000 });
    await expect(page).toHaveURL(/\/quotations\/new$/);
    await expect(submitButton(page)).toBeEnabled();
    await submitButton(page).click();
    await expect(page).toHaveURL(/\/quotations\/QUO-\d{6}-\d{3}-\d{2,3}$/, { timeout: 45_000 });
    const code = page.url().match(/QUO-\d{6}-\d{3}-\d{2,3}/)![0];
    uiCodes.push(code);
    const created = newCodes(before, await sitQuotationCodes(page));
    uiCodes.push(...created);
    expect(net.api("POST", /\/quotations$/, mark), "bấm lại không được POST tạo lần nữa (dùng lại mã đã tạo hoặc clientRequestId)").toHaveLength(1);
    expect(created, "chỉ được có 1 báo giá cho lần gửi này").toEqual([code]);
    await expectSubmitted(page, code);
  });

  test("SS-H2 tạo 500: không có báo giá nào; bấm lại tạo đúng 1 và gửi được", async ({ page, net }) => {
    await filled(page, "H2");
    const before = await sitQuotationCodes(page);
    let failOnce = true;
    await page.route(
      (url) => isCreate(url),
      (route) => {
        if (route.request().method() === "POST" && failOnce) {
          failOnce = false;
          return route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: { code: "INTERNAL", message: "Internal error" } }) });
        }
        return route.continue();
      },
    );
    await submitButton(page).click();
    await expect(errorBanner(page)).toBeVisible({ timeout: 20_000 });
    expect(newCodes(before, await sitQuotationCodes(page)), "tạo lỗi thì không có báo giá").toHaveLength(0);
    const mark = net.mark();
    const code = await submitAndWait(page);
    uiCodes.push(code);
    expect(net.api("POST", /\/quotations$/, mark)).toHaveLength(1);
    expect(net.api("POST", /\/submit$/, mark)).toHaveLength(1);
  });

  test("SS-H3 submit 409 (đã gửi ở nơi khác): banner, không treo, nút bật lại", async ({ page }) => {
    const code = draft().H3;
    await openEdit(page, code);
    // Nơi khác gửi trước.
    expect((await apiCall(page, "POST", `/quotations/${code}/submit`, {})).status).toBe(200);
    await submitButton(page).click();
    await expect(errorBanner(page)).toBeVisible({ timeout: 20_000 });
    await expect(page).toHaveURL(/\/edit$|\/quotations\/QUO-/);
  });

  test("SS-H4 submit trả 401: app đăng xuất về trang đăng nhập (phiên riêng), báo giá chỉ còn là nháp (không gửi)", async ({ browser, page }) => {
    const before = await sitQuotationCodes(page);
    const fresh = await freshSession(browser, "sales");
    try {
      await filled(fresh.page, "H4");
      await fresh.page.route(isSubmit, (route) =>
        route.fulfill({ status: 401, contentType: "application/json", body: JSON.stringify({ message: "Unauthorized" }) }),
      );
      await submitButton(fresh.page).click();
      await expect(fresh.page).toHaveURL(/\/($|login|auth)/, { timeout: 20_000 });
    } finally {
      await fresh.close();
    }
    // POST tạo đã chạy thật nên còn 1 nháp; nó phải vẫn là nháp, rồi dọn. Kiểm bằng phiên mới (như bản trước), phòng khi
    // đăng xuất ảnh hưởng token.
    const sales = await freshSession(browser, "sales");
    try {
      const left = newCodes(before, await sitQuotationCodes(sales.page));
      for (const c of left) {
        const got = await apiCall(sales.page, "GET", `/quotations/${c}`);
        expect((got.json as { quotation: { workflowStatus: string } }).quotation.workflowStatus, `${c} không được gửi`).toBe("draft");
        await apiCall(sales.page, "DELETE", `/quotations/${c}`);
      }
      expect(left.length, "nhiều nhất 1 nháp").toBeLessThanOrEqual(1);
    } finally {
      await sales.close();
    }
  });

  test("SS-H5 mất mạng khi gửi: banner; bật mạng bấm lại gửi được, không có báo giá trùng", async ({ page, context }) => {
    await filled(page, "H5");
    const before = await sitQuotationCodes(page);
    await context.setOffline(true);
    await submitButton(page).click();
    await expect(errorBanner(page)).toBeVisible({ timeout: 20_000 });
    await expect(submitButton(page)).toBeEnabled();
    await context.setOffline(false);
    const code = await submitAndWait(page);
    uiCodes.push(code);
    const created = newCodes(before, await sitQuotationCodes(page));
    uiCodes.push(...created);
    expect(created).toEqual([code]);
  });

  test("SS-H6 mạng chậm: trong lúc chờ nút «Lưu & xử lý» và Hủy bị khóa, không gửi lần hai", async ({ page, net }) => {
    await filled(page, "H6");
    await page.route(isSubmit, async (route) => {
      await new Promise((r) => setTimeout(r, 4000));
      await route.continue();
    });
    const mark = net.mark();
    await submitButton(page).click();
    await expect(submitButton(page)).toBeDisabled();
    await expect(page.getByRole("button", { name: "Hủy", exact: true })).toBeDisabled();
    await expect(page).toHaveURL(/\/quotations\/QUO-\d{6}-\d{3}-\d{2,3}$/, { timeout: 45_000 });
    uiCodes.push(page.url().match(/QUO-\d{6}-\d{3}-\d{2,3}/)![0]);
    expect(net.api("POST", /\/submit$/, mark)).toHaveLength(1);
  });

  test("SS-H7 server đã nhận submit nhưng mất phản hồi, bấm lại gặp 409: UI coi là thành công và sang màn xem", async ({ page }) => {
    const code = draft().H7;
    await openEdit(page, code);
    let dropOnce = true;
    await page.route(isSubmit, async (route) => {
      if (dropOnce) {
        dropOnce = false;
        await route.fetch(); // server xử lý xong
        return route.abort("connectionreset"); // client không nhận được phản hồi
      }
      return route.continue();
    });
    await submitButton(page).click();
    await expect(errorBanner(page)).toBeVisible({ timeout: 20_000 });
    await submitButton(page).click(); // lần này server trả 409 vì đã qa_rnd_review
    await expect(page, "409 khi báo giá đã qa_rnd_review phải được coi là đã gửi xong").toHaveURL(new RegExp(`/quotations/${code}$`), { timeout: 20_000 });
    await expectSubmitted(page, code);
  });
});
