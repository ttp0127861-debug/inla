import type { Page } from "@playwright/test";
import { test, expect, cleanupDrafts, pageAs } from "../lib/fixtures.ts";
import { NON_SALES_ROLES, storageStatePath } from "../lib/accounts.ts";
import { RUN_TAG, attachToOpenLine, expandLine, fillLine, openNewDraft, saveDraftAndWait } from "../lib/app.ts";
import { makeFile } from "../lib/files.ts";

/**
 * G. Ma trận quyền trên một nháp của Sales (phần UI): mọi role khác (ADMIN, DIRECTOR, QA, R&D, ACCOUNTING, EXECUTOR)
 * không vào được màn tạo/sửa, không thấy nháp ở danh sách và màn xem. Phần API (403/404, presign, nháp không đổi) ở IT
 * `it/tests/draft/g-roles.spec.ts`. Mỗi role mở phiên riêng.
 */
test.describe.configure({ mode: "serial" });

const NAME = `${RUN_TAG} G`;
const FILE = "g1.png";

/** Màn xem nháp với role không thấy nháp: chuyển trang lỗi hoặc báo không tìm thấy, không lộ dữ liệu. */
async function expectDraftHidden(page: Page, code: string): Promise<void> {
  await page.goto(`/quotations/${code}`);
  await expect
    .poll(
      async () =>
        /\/shared\/(not-found|forbidden)/.test(page.url()) ||
        (await page.getByText(/Không tìm thấy|không tồn tại|không có quyền/i).count()) > 0,
      { timeout: 20_000, message: "màn xem nháp phải báo không tìm thấy hoặc không có quyền" },
    )
    .toBe(true);
  await expect(page.getByText(NAME)).toHaveCount(0);
  await expect(page.getByText(FILE)).toHaveCount(0);
}

test.describe("G. Quyền theo role trên nháp", () => {
  let code = "";
  const leftovers: string[] = [];

  test.beforeAll(async ({ browser }) => {
    const context = await browser.newContext({ storageState: storageStatePath("sales") });
    const page = await context.newPage();
    await openNewDraft(page);
    await fillLine(page, 0, { name: NAME });
    await expandLine(page, 0);
    await attachToOpenLine(page, [makeFile(FILE)]);
    code = await saveDraftAndWait(page);
    leftovers.push(code);
    await context.close();
  });

  test.afterAll(async ({ browser }) => {
    await cleanupDrafts(browser, leftovers);
  });

  for (const role of NON_SALES_ROLES) {
    test(`G-${role} @role UI: không vào được màn tạo/sửa nháp, không thấy nháp ở danh sách và màn xem`, async ({ browser }) => {
      const { page, close } = await pageAs(browser, role);
      try {
        await page.goto("/quotations/new");
        await expect(page).toHaveURL(/\/shared\/forbidden/);
        await expect(page.getByRole("button", { name: "Lưu nháp", exact: true })).toHaveCount(0);

        await page.goto(`/quotations/${code}/edit`);
        await expect(page).toHaveURL(/\/shared\/forbidden/);

        await page.goto("/quotations");
        await expect(page.getByRole("button", { name: "Lưu nháp", exact: true })).toHaveCount(0);
        await page.waitForLoadState("networkidle");
        await expect(page.getByRole("row").filter({ hasText: code })).toHaveCount(0);
        await expect(page.getByRole("button", { name: "Xóa nháp" })).toHaveCount(0);

        await expectDraftHidden(page, code);
      } finally {
        await close();
      }
    });
  }
});
