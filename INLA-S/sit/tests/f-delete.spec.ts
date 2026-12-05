import { test, expect, apiCall, presignGetUrl, pageAs, urlStatus } from "../lib/fixtures.ts";
import { NON_SALES_ROLES } from "../lib/accounts.ts";
import {
  RUN_TAG,
  attachToOpenLine,
  deleteDraftViaDashboard,
  expandLine,
  fillLine,
  openNewDraft,
  saveDraftAndWait,
} from "../lib/app.ts";
import { makeFile } from "../lib/files.ts";

test.describe("F. Xóa nháp (chỉ Sales chủ)", () => {
  test("F1 chủ xóa từ dashboard: DELETE 204, mất khỏi dashboard, file S3 được dọn", async ({ page }) => {
    await openNewDraft(page);
    await fillLine(page, 0, { name: `${RUN_TAG} F1` });
    await expandLine(page, 0);
    await attachToOpenLine(page, [makeFile("f1.png")]);
    const code = await saveDraftAndWait(page);
    const key = `quotations/${code}/1/sales/f1.png`;
    // Xóa nháp rồi thì presign get → 404 (báo giá cha không còn): lấy URL trước để kiểm object S3 được dọn.
    const url = await presignGetUrl(page, key);
    expect(await urlStatus(page, url), "file có trên S3 trước khi xóa").toBe(200);

    await deleteDraftViaDashboard(page, code);
    expect((await apiCall(page, "GET", `/quotations/${code}`)).status).toBe(404);

    // Lambda s3 dọn bất đồng bộ: chờ tối đa 60 giây.
    await expect
      .poll(() => urlStatus(page, url), { timeout: 30_000, intervals: [2000, 3000] })
      .not.toBe(200);
  });

  test("F2 DIRECTOR, QA, R&D, ACCOUNTING: không thấy nháp, không có nút xóa, DELETE qua API → 403, nháp còn", async ({ browser, page, created }) => {
    await openNewDraft(page);
    await fillLine(page, 0, { name: `${RUN_TAG} F2` });
    const code = await saveDraftAndWait(page);
    created.push(code);

    for (const role of NON_SALES_ROLES.filter((r) => r !== "admin")) {
      const other = await pageAs(browser, role);
      try {
        await other.page.goto("/quotations");
        await expect(other.page.getByRole("row").filter({ hasText: code }), role).toHaveCount(0);
        await expect(other.page.getByRole("button", { name: "Xóa nháp" }), role).toHaveCount(0);
        expect((await apiCall(other.page, "DELETE", `/quotations/${code}`)).status, role).toBe(403);
      } finally {
        await other.close();
      }
    }
    expect((await apiCall(page, "GET", `/quotations/${code}`)).status, "nháp vẫn còn với chủ").toBe(200);
  });

  test("F3 ADMIN: không xóa được nháp (DELETE qua API → 403)", async ({ browser, page, created }) => {
    await openNewDraft(page);
    await fillLine(page, 0, { name: `${RUN_TAG} F3` });
    const code = await saveDraftAndWait(page);
    created.push(code);

    const admin = await pageAs(browser, "admin");
    try {
      await admin.page.goto("/quotations");
      await expect(admin.page.getByRole("button", { name: "Xóa nháp" })).toHaveCount(0);
      expect((await apiCall(admin.page, "DELETE", `/quotations/${code}`)).status).toBe(403);
    } finally {
      await admin.close();
    }
    expect((await apiCall(page, "GET", `/quotations/${code}`)).status).toBe(200);
  });

  test("F4 hủy trong hộp xác nhận: không gọi DELETE, nháp còn", async ({ page, created, net }) => {
    await openNewDraft(page);
    await fillLine(page, 0, { name: `${RUN_TAG} F4` });
    const code = await saveDraftAndWait(page);
    created.push(code);
    const row = page.getByRole("row").filter({ hasText: code });
    await row.getByRole("button", { name: "Xóa nháp" }).click();
    const mark = net.mark();
    await page.getByRole("button", { name: "Hủy", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Xác nhận xóa nháp" })).toHaveCount(0);
    expect(net.api("DELETE", /\/quotations\//, mark)).toHaveLength(0);
    await expect(row).toBeVisible();
  });
});
