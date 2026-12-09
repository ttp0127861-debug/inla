import { test, expect, apiCall, presignGetUrl, urlStatus } from "../lib/fixtures.ts";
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

/**
 * F. Xóa nháp: main flow chủ xóa trên dashboard (DELETE thật, file S3 được dọn).
 * Đã chuyển: F2/F3 (role khác không xóa được: DELETE 403 và danh sách không có nháp) sang IT `it/tests/draft/g-roles.spec.ts`
 * (G-api, G-list), nút «Xóa nháp» ẩn theo role sang unit test `quotationListUi.test.tsx`; F4 (Hủy hộp xác nhận) sang unit test
 * `quotationListUi.test.tsx`.
 */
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
});
