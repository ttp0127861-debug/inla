import type { Locator, Page } from "@playwright/test";
import { test, expect, useSitCustomer, createDraftFor, uiReadyLine, submitViaApi, readDetail } from "../../lib/sale-submit.ts";
import { RUN_TAG, CODE_RE, lineField, lineNumberOf, lineToggle } from "../../lib/app.ts";
import { pageAs } from "../../lib/fixtures.ts";
import { codesCleanedAfterAll, prepared, rolePage } from "../../lib/prepare.ts";

/**
 * CLN-S1, CLN-S2 (MAIN-FLOWS F-31, QUO-14), đặc tả clone làm lại 2026-12-17. Main flow clone trên UI thật:
 * - CLN-S1 Sales chủ: «Danh sách báo giá» → icon «Sao chép» ở hàng NHÁP của mình → xác nhận → `/quotations/<mã mới>/edit`;
 *   bản sao là nháp có khách + dòng, nhãn «Sao chép từ» hiện MÃ báo giá nguồn (không UUID).
 * - CLN-S2 ADMIN: icon «Sao chép» ở hàng báo giá KHÔNG phải nháp → popup chọn bước → «Sao chép» → màn chi tiết bản sao
 *   (`qa_rnd_review`, `clonedFromCode` = mã nguồn).
 *
 * Dữ liệu thật: 3 mã Sales (nguồn nháp dựng bằng API; bản sao của Sales qua UI; bản sao của ADMIN qua UI). Nguồn được gửi
 * (qua API, đầu CLN-S2, sau khi CLN-S1 xong) để làm nguồn non-draft cho ADMIN, nên một nguồn phục vụ cả hai case (serial).
 * Dọn: nháp do Sales chủ xóa, báo giá đã gửi do ADMIN cancel (cleanupTracked trong afterAll).
 * Không kiểm quyền / validation (IT `it/tests/resubmit/clone.spec.ts`; UT `QuoteClonePage.test.tsx`, `quotationAccess.test.ts`).
 * Chưa chạy được trên dev tới khi deploy backend quotation + frontend bản clone làm lại.
 */
const sit = useSitCustomer();
const tracked = codesCleanedAfterAll();
const productName = `${RUN_TAG} CLN-S1`;
let sourceCode = "";
const ready = prepared(async (browser, codes) => {
  const sales = await rolePage(browser, "sales");
  sourceCode = await createDraftFor(sales, sit(), [uiReadyLine(1, productName)]);
  codes.push(sourceCode);
});
test.beforeEach(() => ready());

/** Lọc danh sách theo mã và trả về hàng của mã đó (danh sách chỉ tải 50 dòng, không phân trang). */
async function rowOf(page: Page, code: string): Promise<Locator> {
  await page.goto("/quotations");
  await page.getByPlaceholder("Tìm theo Mã BG, Tên khách hàng...").fill(code);
  await page.getByRole("button", { name: "Lọc", exact: true }).click();
  const row = page.getByRole("row").filter({ hasText: code });
  await expect(row, `hàng ${code} có trong danh sách`).toBeVisible({ timeout: 30_000 });
  return row;
}

/** Icon «Sao chép» ở hàng (link hoặc nút tùy cách frontend dựng IconAction). */
const cloneIcon = (row: Locator): Locator =>
  row.getByRole("link", { name: "Sao chép", exact: true }).or(row.getByRole("button", { name: "Sao chép", exact: true }));

/** Hộp thoại clone đang mở (Modal của app là `section` có tiêu đề chứa «Sao chép»). */
const cloneModal = (page: Page): Locator => page.locator("section").filter({ has: page.getByRole("heading", { name: /Sao chép/ }) });

test.describe("CLN-S. Sao chép báo giá (F-31)", () => {
  test.describe.configure({ mode: "serial", timeout: 60_000 });

  test("CLN-S1 Sales chủ: danh sách → icon Sao chép ở nháp của mình → xác nhận → /quotations/<mã mới>/edit, nhãn «Sao chép từ» hiện mã nguồn", async ({ page, browser }) => {
    const row = await rowOf(page, sourceCode);
    await cloneIcon(row).click();

    // Xác nhận trong hộp thoại (luôn hiện khi bấm icon) rồi vào form nháp của mã mới (khác mã nguồn).
    const modal = cloneModal(page);
    await expect(modal).toBeVisible({ timeout: 15_000 });
    await modal.getByRole("button", { name: /^Sao chép$/ }).click();
    await expect(page).toHaveURL(/\/quotations\/QUO-\d{6}-\d{3}-\d{2,3}\/edit$/, { timeout: 45_000 });
    const newCode = page.url().match(CODE_RE)![0];
    tracked.push(newCode);
    expect(newCode, "mã mới khác mã nguồn").not.toBe(sourceCode);
    await expect(page.getByText(`${newCode} · Bản nháp`)).toBeVisible({ timeout: 30_000 });

    // Khách và dòng Sales được sao chép.
    await expect(page.getByTestId("quote-customer")).toHaveValue(new RegExp(sit().name), { timeout: 30_000 });
    await expect(lineToggle(page, 0)).toBeVisible({ timeout: 30_000 });
    const n = await lineNumberOf(page, 0);
    await expect(lineField(page, n, "itemName")).toHaveValue(productName);
    await expect(lineField(page, n, "quantity")).toHaveValue(/1[.,]?000/);

    // Nhãn «Sao chép từ» hiện MÃ nguồn, không phải UUID.
    await expect(page.getByText("Sao chép từ", { exact: true })).toBeVisible();
    await expect(page.getByText(sourceCode, { exact: true }), "nhãn Sao chép từ hiện mã nguồn").toBeVisible();
    await expect(page.locator("body")).not.toContainText(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i);

    // Dữ liệu sau thao tác (API đọc): hợp đồng trả clonedFromCode.
    const sales = await rolePage(browser, "sales");
    expect((await readDetail(sales, newCode)).quotation.clonedFromCode).toBe(sourceCode);
  });

  test("CLN-S2 ADMIN: danh sách → icon Sao chép ở báo giá không phải nháp → popup chọn bước → Sao chép → chi tiết bản sao", async ({ browser }) => {
    // Nguồn non-draft: gửi nguồn của CLN-S1 (qua API, Sales chủ).
    const sales = await rolePage(browser, "sales");
    expect((await submitViaApi(sales, sourceCode)).status, "gửi báo giá nguồn").toBe(200);

    const admin = await pageAs(browser, "admin");
    try {
      const page = admin.page;
      const row = await rowOf(page, sourceCode);
      await cloneIcon(row).click();

      // Popup chọn bước (từ clone-options): nguồn mới gửi nên có 2 bước (sales_draft, sales_submitted); chọn bước thứ hai.
      const modal = cloneModal(page);
      await expect(modal).toBeVisible({ timeout: 30_000 });
      const steps = modal.getByRole("radio");
      await expect(steps, "popup liệt kê các bước nguồn đã qua").toHaveCount(2, { timeout: 30_000 });
      await steps.nth(1).check();
      await modal.getByRole("button", { name: /^Sao chép$/ }).click();

      // Tới chi tiết bản sao (không phải /edit vì bản sao đã qua bước gửi).
      await expect(page).toHaveURL(/\/quotations\/QUO-\d{6}-\d{3}-\d{2,3}(\/[a-z-]+)?$/, { timeout: 45_000 });
      const newCode = page.url().match(CODE_RE)![0];
      tracked.push(newCode);
      expect(newCode, "mã mới khác mã nguồn").not.toBe(sourceCode);

      // Kết quả nghiệp vụ qua API: trạng thái theo bước, nguồn gốc.
      const detail = (await readDetail(sales, newCode)).quotation;
      expect(detail.workflowStatus).toBe("qa_rnd_review");
      expect(detail.clonedFromCode).toBe(sourceCode);
    } finally {
      await admin.close();
    }
  });
});
