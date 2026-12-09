import type { Page } from "@playwright/test";
import {
  test,
  expect,
  apiCall,
  ATTACHMENTS_BUCKET,
  cleanupDrafts,
  objectStatus,
  presignGetUrl,
  readDraft,
  readLineSales,
  urlStatus,
} from "../lib/fixtures.ts";
import { storageStatePath } from "../lib/accounts.ts";
import {
  RUN_TAG,
  addLine,
  attachToOpenLine,
  collapseLine,
  expandLine,
  fillLine,
  openEdit,
  openNewDraft,
  removeLine,
  saveDraftAndWait,
} from "../lib/app.ts";
import { makeFile } from "../lib/files.ts";
import type { NetLog } from "../lib/net.ts";
import { s3Key } from "../lib/net.ts";

/**
 * Một nháp dùng chung, các bước chạy nối tiếp: L1 có b1.png, L2 có b2.png, L3 không file.
 * Bước sau dựa trên trạng thái bước trước; một bước lỗi thì các bước sau bị bỏ qua.
 *
 * Gom main flow sửa nháp / xem nháp trên UI thật (S3, DB, layout): C1 tải file, B4 thay ảnh, B6 xóa dòng đã mở + thêm dòng,
 * E3 màn xem, E4 header dính + cuộn ngang (E5 hiện giờ tải lên: unit test `SalesImageUpload.test.tsx`).
 * Đã chuyển unit test (`SaleQuoteForm.draftSave.integration.test.tsx`, `Bm02LineItemsEditor.test.tsx`, `draftSaveQueue.test.ts`):
 * B1 đếm GET, B3 `includesSalesDetail:false`, B4b PUT lỗi, B5/B5b xóa rồi chọn lại cùng tên, B7 xóa dòng chưa mở,
 * B8 mở lại khi đang lưu, B9/B9b hỏi khi đóng tab, C5 / C9 / C9b mất mạng, C6 / C6b (403: UT + IT `it/tests/draft/g-roles.spec.ts`),
 * C7 (gộp vào A2), C8 upload lỗi một phần, E1 / E2 mở thu dòng.
 */
test.describe.configure({ mode: "serial" });

type PutBody = { lineItems: { lineNumber: number; includesSalesDetail?: boolean }[] };

const toggles = (page: Page) => page.getByRole("button", { name: /Mở rộng dòng|Thu gọn dòng/ });

/** Chỉ request PUT `/quotations/{code}` (cùng path với GET; handler lọc theo method). */
const putPath = (code: string) => new RegExp(`/quotations/${code}$`);

async function downloadFrom(page: Page, net: NetLog, fileName: string): Promise<void> {
  const mark = net.mark();
  const download = page.waitForEvent("download");
  await page.getByRole("listitem").filter({ hasText: fileName }).getByRole("button", { name: "Tải xuống" }).click();
  expect((await download).suggestedFilename()).toBe(fileName);
  const presign = net.presign("get", mark);
  expect(presign.length, "lần tải đầu trong trang phải xin presign get").toBeGreaterThanOrEqual(1);
  expect(presign.every((p) => p.status === 200)).toBe(true);
  // Phản hồi S3 ghi nhận bất đồng bộ (requestfinished), có thể đến sau sự kiện download: chờ thay vì đọc ngay.
  await expect
    .poll(() => net.s3("GET", mark).map((g) => g.status ?? g.failed ?? "pending"), { message: "trạng thái các S3 GET", timeout: 10_000 })
    .toContain(200);
}

test.describe("B. Sửa nháp và xem (UI thật)", () => {
  let code = "";
  const leftovers: string[] = [];

  test.beforeAll(async ({ browser }) => {
    const context = await browser.newContext({ storageState: storageStatePath("sales") });
    const page = await context.newPage();
    await openNewDraft(page);
    await fillLine(page, 0, { name: `${RUN_TAG} B-1` });
    await addLine(page);
    await fillLine(page, 1, { name: `${RUN_TAG} B-2` });
    await addLine(page);
    await fillLine(page, 2, { name: `${RUN_TAG} B-3` });
    await expandLine(page, 0);
    await attachToOpenLine(page, [makeFile("b1.png")]);
    await collapseLine(page, 0);
    await expandLine(page, 1);
    await attachToOpenLine(page, [makeFile("b2.png")]);
    code = await saveDraftAndWait(page);
    leftovers.push(code);
    await context.close();
  });

  test.afterAll(async ({ browser }) => {
    await cleanupDrafts(browser, leftovers);
  });

  test("C1 (T19 14) tải file đã lưu ở màn sửa và màn xem (presign get → S3 GET 200)", async ({ page, net }) => {
    await openEdit(page, code);
    await expandLine(page, 0);
    await downloadFrom(page, net, "b1.png");

    await page.goto(`/quotations/${code}`);
    await expandLine(page, 0);
    await downloadFrom(page, net, "b1.png");
  });

  test("B4 (T19 7) xóa ảnh + thêm ảnh mới: PUT DB xong mới upload và DELETE S3, ảnh cũ bị xóa mềm", async ({ page, net }) => {
    await openEdit(page, code);
    await expandLine(page, 0);
    const card = page.getByRole("listitem").filter({ hasText: "b1.png" });
    await card.getByRole("button", { name: "Xóa" }).click();
    await attachToOpenLine(page, [makeFile("b1-new.png")]);
    const mark = net.mark();
    await saveDraftAndWait(page);
    const put = net.api("PUT", putPath(code), mark);
    expect(put).toHaveLength(1);
    expect(put[0]!.status).toBe(200);
    const putEnd = put[0]!.endSeq!;
    const presign = net.presign("put", mark);
    const s3Put = net.s3("PUT", mark);
    const s3Del = net.s3("DELETE", mark);
    expect(s3Put.map(s3Key)).toEqual([`quotations/${code}/1/sales/b1-new.png`]);
    expect(s3Del.map(s3Key)).toEqual([`quotations/${code}/1/sales/b1.png`]);
    expect([200, 204]).toContain(s3Del[0]!.status);
    const storage = [...net.api("POST", /\/storage\/presign$/, mark), ...s3Put, ...s3Del];
    expect(storage.filter((e) => e.seq < putEnd).map((e) => `${e.method} ${e.url.pathname}`), "presign/S3 chỉ bắt đầu sau khi PUT DB trả 200").toEqual([]);
    expect(presign).toHaveLength(1);

    await openEdit(page, code);
    await expandLine(page, 0);
    await expect(page.getByText("b1-new.png").first()).toBeVisible();
    await expect(page.getByText("b1.png", { exact: true })).toHaveCount(0);
    // Mục D: ảnh cũ không còn trong danh sách (deleted_at khác NULL), object S3 cũ đã xóa.
    expect(await readLineSales(page, code, 1)).toEqual({ status: 200, files: ["b1-new.png"] });
    expect(await objectStatus(page, `quotations/${code}/1/sales/b1.png`)).not.toBe(200);
  });

  test("B6 (T19 9) xóa dòng 2 (đã mở) rồi thêm dòng: dòng mới lineNumber 4, dòng 2 và file của nó bị xóa", async ({ page, net }) => {
    await openEdit(page, code);
    await expandLine(page, 1);
    await expect(page.getByText("b2.png").first()).toBeVisible();
    // Sau khi lưu dòng 2 không còn nên presign get → 404; lấy URL trước để kiểm object S3 đã xóa.
    const b2Url = await presignGetUrl(page, `quotations/${code}/2/sales/b2.png`);
    await removeLine(page, 1);
    await addLine(page);
    await fillLine(page, 2, { name: `${RUN_TAG} B-4` });
    const mark = net.mark();
    await saveDraftAndWait(page);
    const put = net.api("PUT", putPath(code), mark)[0]!;
    expect((put.body as PutBody).lineItems.map((l) => l.lineNumber)).toEqual([1, 3, 4]);
    const del = net.s3("DELETE", mark);
    expect(del.map(s3Key)).toEqual([`quotations/${code}/2/sales/b2.png`]);
    expect(del[0]!.seq > put.endSeq!).toBe(true);
    // Mục D: không còn line 2 và attachment của nó; object S3 đã xóa.
    expect((await readDraft(page, code)).lineItems.map((l) => l.lineNumber)).toEqual([1, 3, 4]);
    expect((await readLineSales(page, code, 2)).status).toBe(404);
    expect(await readLineSales(page, code, 4)).toEqual({ status: 200, files: [] });
    expect(await urlStatus(page, b2Url)).not.toBe(200);
    expect(
      (await apiCall(page, "POST", "/storage/presign", { action: "get", bucket: ATTACHMENTS_BUCKET, objectKey: `quotations/${code}/2/sales/b2.png` })).status,
      "dòng đã xóa: presign get → 404",
    ).toBe(404);
  });

  test("E3 (T19 17) màn xem: mở 3 dòng, thu, mở lại; điều hướng bằng menu không treo", async ({ page }) => {
    await page.goto(`/quotations/${code}`);
    await expect(toggles(page).first()).toBeVisible({ timeout: 30_000 });
    for (const i of [0, 1, 2]) await expandLine(page, i);
    await expect(page.getByText("b1-new.png").first()).toBeVisible();
    for (const i of [0, 1, 2]) await collapseLine(page, i);
    for (const i of [0, 1, 2]) await expandLine(page, i);
    await page.mouse.wheel(0, 800);
    // Bấm menu bên trái (không goto) để bắt lỗi treo UI khi rời màn xem.
    await page.getByRole("link", { name: "Tổng quan" }).first().click();
    await expect(page).toHaveURL(/\/dashboard/);
    await expect(page.getByRole("row").filter({ hasText: code })).toBeVisible({ timeout: 15_000 });
  });

  test("E4 (T19 17) màn xem: header bảng tóm tắt dính khi cuộn dọc; thanh cuộn ngang (proxy) cuộn được bảng", async ({ page }) => {
    await page.setViewportSize({ width: 1100, height: 700 });
    await page.goto(`/quotations/${code}`);
    await expect(toggles(page).first()).toBeVisible({ timeout: 30_000 });
    for (const i of [0, 1, 2]) await expandLine(page, i);
    // aria-label nằm trên div cuộn bọc bảng (Bm02LineItemsView), không nằm trên <table>.
    const table = page.locator('[aria-label="Bảng quy cách sản phẩm"]').first();
    const head = table.locator("thead").first();
    const before = (await head.boundingBox())!;
    await table.hover();
    for (let k = 0; k < 6; k++) await page.mouse.wheel(0, 400);
    await page.waitForTimeout(500);
    const after = (await head.boundingBox())!;
    expect(after.y, "header vẫn trong khung nhìn sau khi cuộn").toBeGreaterThanOrEqual(0);
    expect(after.y, "header dính ở đầu vùng nội dung").toBeLessThan(260);
    expect(after.y <= before.y, "header không trôi xuống dưới khi cuộn").toBe(true);

    const proxy = page.locator(".bm02-hscroll-proxy").first();
    await expect(proxy, "bảng rộng hơn khung nhìn phải có thanh cuộn ngang").toBeVisible();
    const moved = await proxy.evaluate(async (el, tableAria) => {
      el.scrollLeft = 300;
      el.dispatchEvent(new Event("scroll"));
      await new Promise((r) => setTimeout(r, 300));
      const t = document.querySelector(`[aria-label="${tableAria}"] table`);
      let node: HTMLElement | null = t as HTMLElement | null;
      while (node && node.scrollLeft === 0) node = node.parentElement;
      return { proxy: el.scrollLeft, table: node?.scrollLeft ?? 0 };
    }, "Bảng quy cách sản phẩm");
    expect(moved.proxy).toBeGreaterThan(0);
    expect(moved.table, "cuộn proxy phải cuộn bảng theo").toBeGreaterThan(0);
  });
});
