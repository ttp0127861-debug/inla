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
} from "../../lib/sale-submit.ts";
import { apiCall, freshSession } from "../../lib/fixtures.ts";
import { RUN_TAG, openEdit, submitButton } from "../../lib/app.ts";

/**
 * SS-H. UI bất thường khi bấm «Lưu & xử lý» (Sales). Lỗi giả lập bằng `page.route`; request vẫn đi tới server thật
 * khi cần (route.fetch) để kiểm trạng thái thật.
 */
const sit = useSitCustomer();

const isCreate = (url: URL) => /\/quotations$/.test(url.pathname) && url.hostname.includes("execute-api");
const isSubmit = (url: URL) => /\/quotations\/QUO-[^/]+\/submit$/.test(url.pathname);
const BANNER = /Internal|lỗi|thất bại|không|Conflict|draft|Network|Failed|fetch/i;

async function filled(page: Page, tag: string): Promise<void> {
  await openNewFormForSitCustomer(page);
  await fillLineViaUi(page, 0, validLineSpec(`${RUN_TAG} ${tag}`));
  await expect(submitButton(page)).toBeEnabled();
}

/** Mã các nháp còn lại của Sales với tên SP của case (để dọn và đếm). */
async function draftsNamed(page: Page, tag: string): Promise<string[]> {
  const res = await apiCall(page, "GET", "/quotations?pageSize=100");
  const rows = (res.json as { quotations: { code: string }[] }).quotations;
  const out: string[] = [];
  for (const r of rows) {
    const d = await apiCall(page, "GET", `/quotations/${r.code}`);
    if (JSON.stringify(d.json).includes(`${RUN_TAG} ${tag}`)) out.push(r.code);
  }
  return out;
}

test.describe("SS-H. UI bất thường", () => {
  test("SS-H1 tạo thành công nhưng submit 500: banner, ở lại form; bấm lại KHÔNG sinh nháp thứ hai", async ({ page, net, tracked }) => {
    await filled(page, "H1");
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
    await expect(page.getByText(BANNER).first()).toBeVisible({ timeout: 20_000 });
    await expect(page).toHaveURL(/\/quotations\/new$/);
    await expect(submitButton(page)).toBeEnabled();
    await submitButton(page).click();
    await expect(page).toHaveURL(/\/quotations\/QUO-\d{6}-\d{3}-\d{2,3}$/, { timeout: 45_000 });
    const code = page.url().match(/QUO-\d{6}-\d{3}-\d{2,3}/)![0];
    tracked.push(code);
    const found = await draftsNamed(page, "H1");
    tracked.push(...found);
    expect(net.api("POST", /\/quotations$/, mark), "bấm lại không được POST tạo lần nữa (dùng lại mã đã tạo hoặc clientRequestId)").toHaveLength(1);
    expect(new Set(found).size, "chỉ được có 1 báo giá cho lần gửi này").toBe(1);
    await expectSubmitted(page, code);
  });

  test("SS-H2 tạo 500: không có báo giá nào; bấm lại tạo đúng 1 và gửi được", async ({ page, net, tracked }) => {
    await filled(page, "H2");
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
    await expect(page.getByText(BANNER).first()).toBeVisible({ timeout: 20_000 });
    expect(await draftsNamed(page, "H2"), "tạo lỗi thì không có báo giá").toHaveLength(0);
    const mark = net.mark();
    const code = await submitAndWait(page);
    tracked.push(code);
    expect(net.api("POST", /\/quotations$/, mark)).toHaveLength(1);
    expect(net.api("POST", /\/submit$/, mark)).toHaveLength(1);
  });

  test("SS-H3 submit 409 (đã gửi ở nơi khác): banner đọc được, không treo, nút bật lại", async ({ page, tracked }) => {
    const code = await createDraftFor(page, sit(), [uiReadyLine(1, `${RUN_TAG} H3`)]);
    tracked.push(code);
    await openEdit(page, code);
    // Nơi khác gửi trước.
    expect((await apiCall(page, "POST", `/quotations/${code}/submit`, {})).status).toBe(200);
    await submitButton(page).click();
    await expect(page.getByText(BANNER).first()).toBeVisible({ timeout: 20_000 });
    await expect(page).toHaveURL(/\/edit$|\/quotations\/QUO-/);
  });

  test("SS-H4 submit trả 401: app đăng xuất về trang đăng nhập (phiên riêng), không để lại báo giá đã gửi", async ({ browser }) => {
    const fresh = await freshSession(browser, "sales");
    const { page } = fresh;
    try {
      await filled(page, "H4");
      await page.route(isSubmit, (route) =>
        route.fulfill({ status: 401, contentType: "application/json", body: JSON.stringify({ message: "Unauthorized" }) }),
      );
      await submitButton(page).click();
      await expect(page).toHaveURL(/\/($|login|auth)/, { timeout: 20_000 });
      const sales = await freshSession(browser, "sales");
      try {
        const left = await draftsNamed(sales.page, "H4");
        for (const c of left) await apiCall(sales.page, "DELETE", `/quotations/${c}`);
      } finally {
        await sales.close();
      }
    } finally {
      await fresh.close();
    }
  });

  test("SS-H5 mất mạng khi gửi: banner; bật mạng bấm lại gửi được, không có báo giá trùng", async ({ page, context, tracked }) => {
    await filled(page, "H5");
    await context.setOffline(true);
    await submitButton(page).click();
    await expect(page.getByText(BANNER).first()).toBeVisible({ timeout: 20_000 });
    await expect(submitButton(page)).toBeEnabled();
    await context.setOffline(false);
    const code = await submitAndWait(page);
    tracked.push(code);
    const found = await draftsNamed(page, "H5");
    tracked.push(...found);
    expect(new Set(found).size).toBe(1);
  });

  test("SS-H6 mạng chậm: trong lúc chờ nút «Lưu & xử lý» và Hủy bị khóa, không gửi lần hai", async ({ page, net, tracked }) => {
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
    tracked.push(page.url().match(/QUO-\d{6}-\d{3}-\d{2,3}/)![0]);
    expect(net.api("POST", /\/submit$/, mark)).toHaveLength(1);
  });

  test("SS-H7 server đã nhận submit nhưng mất phản hồi, bấm lại gặp 409: UI coi là thành công và sang màn xem", async ({ page, tracked }) => {
    const code = await createDraftFor(page, sit(), [uiReadyLine(1, `${RUN_TAG} H7`)]);
    tracked.push(code);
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
    await expect(page.getByText(BANNER).first()).toBeVisible({ timeout: 20_000 });
    await submitButton(page).click(); // lần này server trả 409 vì đã qa_rnd_review
    await expect(page, "409 khi báo giá đã qa_rnd_review phải được coi là đã gửi xong").toHaveURL(new RegExp(`/quotations/${code}$`), { timeout: 20_000 });
    await expectSubmitted(page, code);
  });
});
