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

  test("E1 màn tạo: thêm dòng không thu gọn dòng đang mở; mở/thu độc lập; xóa dòng không reset dòng mở", async ({ page }) => {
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

  test("E2 màn sửa: mở/thu độc lập; mở lại dòng không GET lại; thêm dòng không thu gọn", async ({ page, net }) => {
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

  test("E3 màn xem: mở 3 dòng, mỗi dòng 1 GET, mở lại không GET; điều hướng không treo", async ({ page, net }) => {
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
});
