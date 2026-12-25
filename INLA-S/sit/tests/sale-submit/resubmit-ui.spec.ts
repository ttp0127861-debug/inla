import { test, expect, useSitCustomer, readDetail, submitAndWait } from "../../lib/sale-submit.ts";
import { RUN_TAG } from "../../lib/app.ts";
import { codesCleanedAfterAll, prepared, rolePage } from "../../lib/prepare.ts";
import { advanceTo, createRndQuotation } from "../../lib/rnd.ts";

/**
 * RSB-S1 (MAIN-FLOWS F-28, F-29, QUO-13): Sales chủ «Báo giá lại» một báo giá bị từ chối trên UI thật:
 * tab «Kết quả» → nhập lý do → `/quotations/<mã>/edit` (Bản nháp, chu kỳ re_submit) → «Lưu & xử lý» → `qa_rnd_review`.
 *
 * Dữ liệu thật: 1 mã, dựng bằng API (QA, R&D đủ; EXECUTOR từ chối mọi SKU → rejected). Dọn: ADMIN cancel sau khi gửi lại.
 * Không kiểm quyền / validation (IT `it/tests/resubmit/a-flow.spec.ts`; UT `QuoteClosingPage.test.tsx`).
 */
const sit = useSitCustomer();
const tracked = codesCleanedAfterAll();
let code = "";
const ready = prepared(async (browser, codes) => {
  code = await createRndQuotation(browser, sit(), codes, `${RUN_TAG} RSB-S1`, [3]);
  await advanceTo(browser, code, 1, "rejected");
});
test.beforeEach(() => ready());

test.describe("RSB-S. Báo giá lại (F-28, F-29)", () => {
  test("RSB-S1 Sales chủ: tab Kết quả → Báo giá lại + lý do → sửa nháp → Lưu & xử lý → qa_rnd_review", async ({ page, browser }) => {
    test.setTimeout(90_000);
    tracked.push(code);
    await page.goto(`/quotations/${code}/closing`);
    await page.getByTestId("closing-resubmit").click();
    await page.getByTestId("resubmit-reason").fill(`${RUN_TAG} khách đổi giấy`);
    await page.getByTestId("resubmit-confirm").click();

    await expect(page).toHaveURL(new RegExp(`/quotations/${code}/edit$`), { timeout: 30_000 });
    await expect(page.getByText(`${code} · Bản nháp`)).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId("quote-resubmit-reason")).toHaveValue(`${RUN_TAG} khách đổi giấy`);

    expect(await submitAndWait(page)).toBe(code);
    const detail = await readDetail(await rolePage(browser, "sales"), code);
    expect(detail.quotation).toMatchObject({ workflowStatus: "qa_rnd_review", currentCycleType: "re_submit" });
  });
});
