import type { Page } from "@playwright/test";
import { test, expect, useSitCustomer } from "../../lib/sale-submit.ts";
import { pageAs } from "../../lib/fixtures.ts";
import { RUN_TAG } from "../../lib/app.ts";
import {
  createExecutorQuotation,
  prepared,
  readExecutor,
  rolePage,
  workflowStatusOf,
} from "../../lib/executor.ts";

/**
 * EXEC-E. Form Tổng hợp trên UI (`/quotations/{code}/consolidation`, QUO-08), testid `executor-*` theo frontend.
 * Mỗi case một báo giá 2 SKU ở `executor_consolidation`, dựng song song một lần trong `beforeAll`.
 * Case điền form qua UI: 45 giây.
 */
test.describe.configure({ timeout: 45_000 });
const sit = useSitCustomer();
const KEYS = ["e3"] as const;
type Key = (typeof KEYS)[number];
const data = prepared(async (browser, codes) => {
  const list = await Promise.all(KEYS.map((k) => createExecutorQuotation(browser, sit(), codes, `${RUN_TAG} EXEC-${k.toUpperCase()}`, [3, 5])));
  return Object.fromEntries(KEYS.map((k, i) => [k, list[i]])) as Record<Key, string>;
});
const q = (key: Key) => data()[key];

const PUT_CONSOLIDATION = /\/executor\/consolidation$/;
const COMPLETE = /\/tasks\/executor_consolidation\/complete$/;

async function openPage(page: Page, code: string): Promise<void> {
  await page.goto(`/quotations/${code}/consolidation`);
  await expect(page.getByTestId("executor-line-1")).toBeVisible({ timeout: 15_000 });
}

/** Mở dòng `n`, chờ dữ liệu EXECUTOR tải xong (khối tệp EXECUTOR chỉ hiện khi dòng đã tải), không lỗi tải. */
async function openLine(page: Page, n: number): Promise<void> {
  await page.getByTestId(`executor-line-${n}`).getByRole("button", { name: `Mở rộng dòng ${n}` }).click();
  await expect(page.getByTestId(`executor-line-form-${n}`)).toBeVisible();
  await expect(page.getByTestId(`executor-attachments-${n}`)).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId(`executor-line-error-${n}`), `dòng ${n} không lỗi tải`).toHaveCount(0);
}

test.describe("EXEC-E. Form Tổng hợp trên UI", () => {
  test("EXEC-E3 (+F4 tải tệp EXECUTOR thật) Từ chối → ô Price thành ô Lý do từ chối trên hàng (tô đỏ, Hoàn thành tắt) → nhập lý do → bật → Hoàn thành → approved, về danh sách; Bỏ từ chối được", async ({ browser }) => {
    const code = q("e3");
    const exec = await pageAs(browser, "executor");
    try {
      const page = exec.page;
      await openPage(page, code);
      await openLine(page, 1);
      await openLine(page, 2);
      const complete = page.getByTestId("executor-complete");
      // EXEC-F4 (gộp): tải tệp EXECUTOR thật lên S3 qua UI, thẻ tệp hiện ra.
      const block = page.getByTestId("executor-attachments-1");
      await expect(block).toContainText("Tối đa 3 files");
      await block.locator("input[type=file]").setInputFiles({ name: "e3-ui.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\n%%EOF\n") });
      await expect(page.getByTestId("executor-file-1")).toContainText("e3-ui.pdf", { timeout: 15_000 });
      await page.getByTestId("executor-unit-price-1").fill("5200");

      await page.getByTestId("executor-unit-price-2").fill("100");
      await page.getByTestId("executor-reject-2").click();
      await expect(page.getByTestId("executor-unit-price-2"), "từ chối → ô Price biến mất").toHaveCount(0);
      await expect(page.getByTestId("executor-line-2").getByTestId("executor-rejection-reason-2"), "ô lý do trên hàng SKU").toBeVisible();
      await expect(page.getByTestId("executor-rejection-reason-2"), "thiếu lý do → tô đỏ").toHaveAttribute("aria-invalid", "true");
      await expect(page.getByTestId("executor-line-form-2").getByTestId("executor-rejection-reason-2"), "không nằm trong phần mở rộng").toHaveCount(0);
      await expect(complete, "từ chối thiếu lý do → tắt").toBeDisabled();

      // Bỏ từ chối rồi từ chối lại: giá bị xóa khi từ chối, lý do bị xóa khi bỏ từ chối.
      await page.getByTestId("executor-rejection-reason-2").fill("tạm");
      await page.getByTestId("executor-unreject-2").click();
      await expect(page.getByTestId("executor-rejection-reason-2")).toHaveCount(0);
      await expect(page.getByTestId("executor-unit-price-2"), "bỏ từ chối → giá trống").toHaveValue("");
      await page.getByTestId("executor-reject-2").click();
      await expect(page.getByTestId("executor-rejection-reason-2"), "lý do cũ đã xóa").toHaveValue("");

      await page.getByTestId("executor-rejection-reason-2").fill("E3 không đủ năng lực dòng hai");
      await expect(complete).toBeEnabled();
      await expect(page.getByTestId("executor-complete-hint")).toHaveCount(0);
      const put = page.waitForResponse((r) => r.request().method() === "PUT" && PUT_CONSOLIDATION.test(new URL(r.url()).pathname));
      const done = page.waitForResponse((r) => r.request().method() === "POST" && COMPLETE.test(new URL(r.url()).pathname));
      await complete.click();
      expect((await put).status(), "Hoàn thành lưu thay đổi trước").toBe(200);
      expect((await done).status(), "complete").toBe(200);

      const api = await rolePage(browser, "executor");
      expect(await workflowStatusOf(api, code)).toBe("approved");
      expect.soft(await readExecutor(api, code, 1)).toMatchObject({ unitPrice: 5200, rejected: false });
      expect.soft(await readExecutor(api, code, 2)).toMatchObject({ rejected: true, rejectionReason: "E3 không đủ năng lực dòng hai" });
      // Hoàn thành xong → về danh sách báo giá; mở lại tab Tổng hợp thì chỉ đọc.
      await expect(page, "về danh sách báo giá").toHaveURL(/\/quotations$/);
      await page.goto(`/quotations/${code}/consolidation`);
      await expect(page.getByTestId("executor-line-1")).toBeVisible({ timeout: 15_000 });
      await expect(page.getByTestId("executor-save"), "sau Hoàn thành chỉ đọc").toHaveCount(0);
    } finally {
      await exec.close();
    }
  });
});

