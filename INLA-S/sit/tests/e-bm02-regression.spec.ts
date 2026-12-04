import type { Page } from "@playwright/test";
import { test, expect, cleanupDrafts } from "../lib/fixtures.ts";
import { storageStatePath } from "../lib/accounts.ts";
import {
  RUN_TAG,
  addLine,
  attachToOpenLine,
  collapseLine,
  expandLine,
  fillLine,
  openEdit,
  openNewDraft,
  removeLine,
  saveDraftAndWait,
} from "../lib/app.ts";
import { makeFile } from "../lib/files.ts";

const toggles = (page: Page) => page.getByRole("button", { name: /Mở rộng dòng|Thu gọn dòng/ });
const expanded = (page: Page, i: number) => expect(toggles(page).nth(i)).toHaveAttribute("aria-expanded", "true");


/** Regression gate BM02 (`frontend/.cursor/rules/bm02-editor-regression-gate.mdc`) trên 3 màn. */
test.describe.configure({ mode: "serial" });

test.describe("E. Regression BM02", () => {
  let code = "";
  const leftovers: string[] = [];

  test.beforeAll(async ({ browser }) => {
    const context = await browser.newContext({ storageState: storageStatePath("sales") });
    const page = await context.newPage();
    await openNewDraft(page);
    for (const n of [1, 2, 3]) {
      if (n > 1) await addLine(page);
      await fillLine(page, n - 1, { name: `${RUN_TAG} E-${n}` });
    }
    await expandLine(page, 0);
    await attachToOpenLine(page, [makeFile("e1.png")]);
    code = await saveDraftAndWait(page);
    leftovers.push(code);
    await context.close();
  });

  test.afterAll(async ({ browser }) => {
    await cleanupDrafts(browser, leftovers);
  });

  test("E1 (T19 17) màn tạo: thêm dòng không thu gọn dòng đang mở; mở/thu độc lập; xóa dòng không reset dòng mở", async ({ page }) => {
    await openNewDraft(page);
    await fillLine(page, 0, { name: `${RUN_TAG} E1-1` });
    await expandLine(page, 0);
    await addLine(page);
    await expanded(page, 0);
    await addLine(page);
    await expanded(page, 0);
    await expandLine(page, 1);
    await collapseLine(page, 0);
    await expanded(page, 1);
    await expandLine(page, 0);
    await removeLine(page, 2);
    await expanded(page, 0);
    await expanded(page, 1);
    await expect(page.getByLabel("Tên SP", { exact: true }).first()).toHaveValue(`${RUN_TAG} E1-1`);
  });

  test("E2 (T19 17) màn sửa: mở/thu độc lập; mở lại dòng không GET lại; thêm dòng không thu gọn", async ({ page, net }) => {
    await openEdit(page, code);
    await expandLine(page, 0);
    await expandLine(page, 1);
    await collapseLine(page, 0);
    await expanded(page, 1);
    await expandLine(page, 0);
    expect(net.api("GET", new RegExp(`/quotations/${code}/line-items/1/sales$`))).toHaveLength(1);
    await addLine(page);
    await expanded(page, 0);
    await expanded(page, 1);
    await removeLine(page, 2);
    await expanded(page, 0);
    await expect(page.getByText("e1.png").first()).toBeVisible();
  });

  test("E3 (T19 17) màn xem: mở 3 dòng, mỗi dòng 1 GET, mở lại không GET; điều hướng không treo", async ({ page, net }) => {
    await page.goto(`/quotations/${code}`);
    await expect(toggles(page).first()).toBeVisible({ timeout: 30_000 });
    for (const i of [0, 1, 2]) await expandLine(page, i);
    await expect(page.getByText("e1.png").first()).toBeVisible();
    for (const i of [0, 1, 2]) await collapseLine(page, i);
    for (const i of [0, 1, 2]) await expandLine(page, i);
    for (const n of [1, 2, 3]) {
      expect(net.api("GET", new RegExp(`/quotations/${code}/line-items/${n}/sales$`)), `dòng ${n}`).toHaveLength(1);
    }
    await page.mouse.wheel(0, 800);
    // Bấm menu bên trái (không goto) để bắt lỗi treo UI khi rời màn xem.
    await page.getByRole("link", { name: "Tổng quan" }).first().click();
    await expect(page).toHaveURL(/\/dashboard/);
    await expect(page.getByRole("row").filter({ hasText: code })).toBeVisible({ timeout: 15_000 });
  });

  test("E4 (T19 17) màn xem: header bảng tóm tắt dính khi cuộn dọc; thanh cuộn ngang (proxy) cuộn được bảng", async ({ page }) => {
    await page.setViewportSize({ width: 1100, height: 700 });
    await page.goto(`/quotations/${code}`);
    await expect(toggles(page).first()).toBeVisible({ timeout: 30_000 });
    for (const i of [0, 1, 2]) await expandLine(page, i);
    // aria-label nằm trên div cuộn bọc bảng (Bm02LineItemsView), không nằm trên <table>.
    const table = page.locator('[aria-label="Bảng quy cách sản phẩm"]').first();
    const head = table.locator("thead").first();
    const before = (await head.boundingBox())!;
    await table.hover();
    for (let k = 0; k < 6; k++) await page.mouse.wheel(0, 400);
    await page.waitForTimeout(500);
    const after = (await head.boundingBox())!;
    expect(after.y, "header vẫn trong khung nhìn sau khi cuộn").toBeGreaterThanOrEqual(0);
    expect(after.y, "header dính ở đầu vùng nội dung").toBeLessThan(260);
    expect(after.y <= before.y, "header không trôi xuống dưới khi cuộn").toBe(true);

    const proxy = page.locator(".bm02-hscroll-proxy").first();
    await expect(proxy, "bảng rộng hơn khung nhìn phải có thanh cuộn ngang").toBeVisible();
    const moved = await proxy.evaluate(async (el, tableAria) => {
      el.scrollLeft = 300;
      el.dispatchEvent(new Event("scroll"));
      await new Promise((r) => setTimeout(r, 300));
      const t = document.querySelector(`[aria-label="${tableAria}"] table`);
      let node: HTMLElement | null = t as HTMLElement | null;
      while (node && node.scrollLeft === 0) node = node.parentElement;
      return { proxy: el.scrollLeft, table: node?.scrollLeft ?? 0 };
    }, "Bảng quy cách sản phẩm");
    expect(moved.proxy).toBeGreaterThan(0);
    expect(moved.table, "cuộn proxy phải cuộn bảng theo").toBeGreaterThan(0);
  });

  test("E5 file sales: màn xem hiện dung lượng và giờ tải lên; màn sửa chỉ hiện dung lượng", async ({ page }) => {
    await page.goto(`/quotations/${code}`);
    await expandLine(page, 0);
    const viewCard = page.getByRole("listitem").filter({ hasText: "e1.png" });
    await expect(viewCard).toContainText(/\d+(,\d+)?\s?(B|KB|MB)/);
    await expect(viewCard).toContainText(/\d{1,2}:\d{2}|\d{1,2}\/\d{1,2}\/\d{2,4}/);
    await openEdit(page, code);
    await expandLine(page, 0);
    const editCard = page.getByRole("listitem").filter({ hasText: "e1.png" });
    await expect(editCard).toContainText(/\d+(,\d+)?\s?(B|KB|MB)/);
    await expect(editCard).not.toContainText(/\d{1,2}:\d{2}/);
  });
});
