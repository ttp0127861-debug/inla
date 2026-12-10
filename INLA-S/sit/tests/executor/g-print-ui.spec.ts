import { readFile } from "node:fs/promises";
import type { Page } from "@playwright/test";
import { test, expect, useSitCustomer } from "../../lib/sale-submit.ts";
import { pageAs } from "../../lib/fixtures.ts";
import { RUN_TAG } from "../../lib/app.ts";
import { createExecutorQuotation, prepared } from "../../lib/executor.ts";

/**
 * PRINT-G. In form ra PDF trên UI (2026-12-09): bấm nút in ở đầu form (tab Kỹ thuật: nút in mở menu 2 mục «Quy định tiêu chuẩn kỹ thuật» / «Quy định phương án sản xuất chuẩn») → backend sinh PDF lên S3 (file-generator chạy đồng bộ, URL chỉ trả khi file đã có) →
 * trình duyệt tải file về. Một báo giá `executor_consolidation` (3 form đều in được), một lần gửi cho cả ba form
 * (tiết kiệm quota mã). Quyền và ma trận trạng thái ở IT (`it/tests/print`) và UT, không lặp ở đây.
 */
test.describe.configure({ timeout: 60_000 });
const sit = useSitCustomer();
const data = prepared(async (browser, codes) => createExecutorQuotation(browser, sit(), codes, `${RUN_TAG} PRINT-G`, [3]));

/** Bấm nút in (nếu có menu thì mở menu rồi chọn mục), bắt file tải về; trả tên file và 5 byte đầu. */
async function printAndRead(page: Page, testId: string): Promise<{ name: string; head: string }> {
  const download = page.waitForEvent("download", { timeout: 40_000 });
  if (testId !== "print-form-sales") await page.getByTestId("print-form-menu").click();
  await page.getByTestId(testId).click();
  const file = await download;
  const bytes = await readFile(await file.path());
  return { name: file.suggestedFilename(), head: bytes.subarray(0, 5).toString("latin1") };
}

test.describe("PRINT-G. In form ra PDF", () => {
  test("PRINT-G1 Sales (form Sales), QA (form QA) và R&D (form R&D) bấm nút in ở đầu form → tải về file PDF", async ({ browser }) => {
    const code = data();
    const sales = await pageAs(browser, "sales");
    const qa = await pageAs(browser, "qa");
    const rnd = await pageAs(browser, "rnd");
    try {
      await sales.page.goto(`/quotations/${code}`);
      await expect(sales.page.getByTestId("print-form-sales")).toBeVisible({ timeout: 20_000 });
      const s = await printAndRead(sales.page, "print-form-sales");
      expect(s.name, "tên file Sales").toBe(`YCBG-${code}.pdf`);
      expect(s.head, "Sales: PDF").toBe("%PDF-");

      await qa.page.goto(`/quotations/${code}/qa`);
      await expect(qa.page.getByTestId("tech-form-block")).toBeVisible({ timeout: 20_000 });
      const q = await printAndRead(qa.page, "print-form-qa");
      expect(q.name, "tên file QA").toBe(`TCKT-${code}.pdf`);
      expect(q.head, "QA: PDF").toBe("%PDF-");

      await rnd.page.goto(`/quotations/${code}/qa`);
      await expect(rnd.page.getByTestId("tech-form-block")).toBeVisible({ timeout: 20_000 });
      const r = await printAndRead(rnd.page, "print-form-rnd");
      expect(r.name, "tên file R&D").toBe(`PASX-${code}.pdf`);
      expect(r.head, "R&D: PDF").toBe("%PDF-");
    } finally {
      await sales.close();
      await qa.close();
      await rnd.close();
    }
  });
});
