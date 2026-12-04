import { test, expect, apiCall, objectStatus, pageAs } from "../lib/fixtures.ts";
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
    expect(await objectStatus(page, key), "file có trên S3 trước khi xóa").toBe(200);

    await deleteDraftViaDashboard(page, code);
    expect((await apiCall(page, "GET", `/quotations/${code}`)).status).toBe(404);

    // Lambda s3 dọn bất đồng bộ: chờ tối đa 60 giây.
    await expect
      .poll(() => objectStatus(page, key), { timeout: 60_000, intervals: [2000, 5000] })
      .not.toBe(200);
  });

  test("F2 Sales khác: không thấy nháp, không có nút xóa, DELETE qua API → 404", async ({ browser, page, created }) => {
    await openNewDraft(page);
    await fillLine(page, 0, { name: `${RUN_TAG} F2` });
    const code = await saveDraftAndWait(page);
    created.push(code);

    const other = await pageAs(browser, "sales2");
    try {
      await other.page.goto("/dashboard");
      await expect(other.page.getByRole("row").filter({ hasText: code })).toHaveCount(0);
      expect((await apiCall(other.page, "DELETE", `/quotations/${code}`)).status).toBe(404);
    } finally {
      await other.close();
    }
    // Nháp vẫn còn với chủ.
    expect((await apiCall(page, "GET", `/quotations/${code}`)).status).toBe(200);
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
