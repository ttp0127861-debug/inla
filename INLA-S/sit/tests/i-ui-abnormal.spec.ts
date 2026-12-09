import { test, expect } from "../lib/fixtures.ts";
import { isApiHost } from "../lib/net.ts";

/**
 * I. UI bất thường (Sales): chỉ còn I1 (phiên thật).
 * Đã chuyển unit test: I2 (401 → đăng xuất) `api/http.test.ts`; I3, I4, I5, I6, I10 `lib/draftSaveQueue.test.ts` và
 * `SaleQuoteForm.draftSave.integration.test.tsx`; I7 (mã không tồn tại → không tìm thấy) `SaleQuoteForm.draftSave.integration.test.tsx`, I8 (báo giá đã gửi) `SaleQuoteForm.test.tsx`,
 * I9 (bấm đúp ở màn sửa) `SaleQuoteForm.test.tsx`.
 */
test.describe("I. UI bất thường (Sales)", () => {
  test("I1 chưa đăng nhập: mở màn tạo/sửa nháp → về trang đăng nhập, không gọi API", async ({ browser }) => {
    const context = await browser.newContext({ storageState: { cookies: [], origins: [] } });
    const page = await context.newPage();
    const apiCalls: string[] = [];
    page.on("request", (r) => {
      if (isApiHost(new URL(r.url()).hostname) && r.method() !== "OPTIONS") apiCalls.push(`${r.method()} ${r.url()}`);
    });
    try {
      for (const path of ["/quotations/new", "/quotations/QUO-000101-000-01/edit", "/dashboard"]) {
        await page.goto(path);
        await expect(page.getByPlaceholder("nhapemail@inla.vn"), path).toBeVisible({ timeout: 20_000 });
      }
      expect(apiCalls).toEqual([]);
    } finally {
      await context.close();
    }
  });
});
