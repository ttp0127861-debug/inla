import { test, expect, useSitCustomer } from "../../lib/sale-submit.ts";
import { pageAs } from "../../lib/fixtures.ts";
import { RUN_TAG } from "../../lib/app.ts";
import { prepared, quotationAt } from "../../lib/executor.ts";

/**
 * EXEC-F. Tệp EXECUTOR theo SKU (QUO-08, section `executor_consolidation`), phần giao diện. Các case chỉ gọi API
 * (EXEC-F1..F3: tải / giới hạn 3 tệp, quyền theo role, ngoài bước Tổng hợp) nằm ở bộ IT (`INLA-S/it/tests/executor/f-files.spec.ts`).
 *
 * Dữ liệu dựng một lần (`beforeAll`): báo giá 1 dòng ở `executor_consolidation`.
 */
test.describe.configure({ timeout: 45_000 });
const sit = useSitCustomer();
const data = prepared(async (browser, codes) => ({
  f4: await quotationAt(browser, sit(), codes, `${RUN_TAG} EXEC-F f4`, "executor_consolidation"),
}));
const q = (key: "f4") => data()[key];

test.describe("EXEC-F. Tệp EXECUTOR theo SKU", () => {
  test("EXEC-F4 UI: dòng SKU mở có khung tệp EXECUTOR (không còn tiêu đề «Tệp đính kèm EXECUTOR (n/3)»); EXECUTOR tải lên qua UI; role khác chỉ xem, không có nút Xóa", async ({ browser }) => {
    const code = q("f4");
    const exec = await pageAs(browser, "executor");
    try {
      await exec.page.goto(`/quotations/${code}/consolidation`);
      await exec.page.getByTestId("executor-line-1").getByRole("button", { name: "Mở rộng dòng 1" }).click();
      const block = exec.page.getByTestId("executor-attachments-1");
      await expect(block).toContainText("Tối đa 3 files", { timeout: 15_000 });
      await expect.soft(block, "không còn tiêu đề tệp EXECUTOR").not.toContainText("Tệp đính kèm EXECUTOR");
      await block.locator('input[type="file"]').setInputFiles({
        name: "f4-ui.pdf",
        mimeType: "application/pdf",
        buffer: Buffer.from("%PDF-1.4\n%%EOF\n"),
      });
      await expect(exec.page.getByTestId("executor-file-1")).toContainText("f4-ui.pdf", { timeout: 15_000 });
      await expect(exec.page.getByTestId("executor-file-delete-1")).toBeVisible();
    } finally {
      await exec.close();
    }
    const sales = await pageAs(browser, "sales");
    try {
      await sales.page.goto(`/quotations/${code}/consolidation`);
      await sales.page.getByTestId("executor-line-1").getByRole("button", { name: "Mở rộng dòng 1" }).click();
      await expect(sales.page.getByTestId("executor-attachments-1")).toContainText("f4-ui.pdf", { timeout: 15_000 });
      await expect(sales.page.getByTestId("executor-file-delete-1")).toHaveCount(0);
    } finally {
      await sales.close();
    }
  });
});
