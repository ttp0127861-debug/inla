import { test, expect, cleanupDrafts } from "../lib/fixtures.ts";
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
  saveDraftButton,
  submitButton,
} from "../lib/app.ts";
import { makeFile } from "../lib/files.ts";
import { isS3Host, s3Key } from "../lib/net.ts";

/** Chỉ request S3 tới object của báo giá (không chặn API Gateway). */
const s3Object = (url: URL) => isS3Host(url.hostname) && url.pathname.includes("/quotations/");

/**
 * Một nháp dùng chung, các bước chạy nối tiếp: L1 có b1.png, L2 có b2.png, L3 không file.
 * Bước sau dựa trên trạng thái bước trước; một bước lỗi thì các bước sau bị bỏ qua.
 */
test.describe.configure({ mode: "serial" });

type PutBody = { lineItems: { lineNumber: number; includesSalesDetail?: boolean }[] };

test.describe("B. Sửa nháp", () => {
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

  test("B1 mở sửa: 0 GET attachments; mỗi dòng mở đúng 1 GET line-items/{n}/sales", async ({ page, net }) => {
    await openEdit(page, code);
    await page.waitForTimeout(1500);
    expect(net.api("GET", /\/attachments/)).toHaveLength(0);
    expect(net.api("GET", /\/line-items\/\d+\/sales$/)).toHaveLength(0);
    await expandLine(page, 0);
    await expect(page.getByText("b1.png").first()).toBeVisible();
    await expandLine(page, 1);
    await expect(page.getByText("b2.png").first()).toBeVisible();
    expect(net.api("GET", new RegExp(`/quotations/${code}/line-items/1/sales$`))).toHaveLength(1);
    expect(net.api("GET", new RegExp(`/quotations/${code}/line-items/2/sales$`))).toHaveLength(1);
    expect(net.api("GET", /\/line-items\/3\/sales$/)).toHaveLength(0);
    expect(net.api("GET", /\/attachments/)).toHaveLength(0);
  });

  test("B2 chưa đổi gì: Lưu nháp bị khóa", async ({ page }) => {
    await openEdit(page, code);
    await expect(saveDraftButton(page)).toBeDisabled();
  });

  test("B3 dòng không mở gửi includesSalesDetail:false và giữ nguyên sales", async ({ page, net }) => {
    await openEdit(page, code);
    await expandLine(page, 0);
    await fillLine(page, 2, { name: `${RUN_TAG} B-3 sửa` });
    const mark = net.mark();
    await saveDraftAndWait(page);
    const put = net.api("PUT", new RegExp(`/quotations/${code}$`), mark);
    expect(put).toHaveLength(1);
    const lines = (put[0]!.body as PutBody).lineItems;
    expect(lines.find((l) => l.lineNumber === 1)?.includesSalesDetail).toBe(true);
    expect(lines.find((l) => l.lineNumber === 2)?.includesSalesDetail).toBe(false);
    expect(lines.find((l) => l.lineNumber === 3)?.includesSalesDetail).toBe(false);
    await openEdit(page, code);
    await expandLine(page, 1);
    await expect(page.getByText("b2.png").first(), "file của dòng không mở vẫn còn").toBeVisible();
  });

  test("B4 xóa ảnh + thêm ảnh mới: PUT DB và S3 PUT chạy song song, S3 DELETE sau khi DB 200", async ({ page, net }) => {
    await openEdit(page, code);
    await expandLine(page, 0);
    const card = page.getByRole("listitem").filter({ hasText: "b1.png" });
    await card.getByRole("button", { name: "Xóa" }).click();
    await attachToOpenLine(page, [makeFile("b1-new.png")]);
    const mark = net.mark();
    await saveDraftAndWait(page);
    const put = net.api("PUT", new RegExp(`/quotations/${code}$`), mark)[0]!;
    const presign = net.presign("put", mark);
    const s3Put = net.s3("PUT", mark);
    const s3Del = net.s3("DELETE", mark);
    expect(put.status).toBe(200);
    expect(s3Put.map(s3Key)).toEqual([`quotations/${code}/1/sales/b1-new.png`]);
    expect(presign[0]!.seq < put.endSeq!, "upload (presign) bắt đầu trước khi PUT DB xong, tức chạy song song").toBe(true);
    expect(s3Del.map(s3Key)).toEqual([`quotations/${code}/1/sales/b1.png`]);
    expect(s3Del[0]!.seq > put.endSeq!, "S3 DELETE chỉ chạy sau khi PUT DB trả 200").toBe(true);
    expect([200, 204]).toContain(s3Del[0]!.status);

    await openEdit(page, code);
    await expandLine(page, 0);
    await expect(page.getByText("b1-new.png").first()).toBeVisible();
    await expect(page.getByText("b1.png", { exact: true })).toHaveCount(0);
  });

  test("B5 chọn lại file cùng tên: «Thay thế tệp đã lưu», ghi đè, không DELETE", async ({ page, net }) => {
    await openEdit(page, code);
    await expandLine(page, 0);
    await attachToOpenLine(page, [makeFile("b1-new.png", 2048)]);
    await expect(page.getByText("Thay thế tệp đã lưu")).toBeVisible();
    const mark = net.mark();
    await saveDraftAndWait(page);
    expect(net.s3("PUT", mark).map(s3Key)).toEqual([`quotations/${code}/1/sales/b1-new.png`]);
    expect(net.s3("DELETE", mark)).toHaveLength(0);
  });

  test("B6 xóa dòng 2 (đã mở) rồi thêm dòng: dòng mới là lineNumber 4, file dòng 2 bị xóa trên S3", async ({ page, net }) => {
    await openEdit(page, code);
    await expandLine(page, 1);
    await expect(page.getByText("b2.png").first()).toBeVisible();
    await removeLine(page, 1);
    await addLine(page);
    await fillLine(page, 2, { name: `${RUN_TAG} B-4` });
    const mark = net.mark();
    await saveDraftAndWait(page);
    const put = net.api("PUT", new RegExp(`/quotations/${code}$`), mark)[0]!;
    expect((put.body as PutBody).lineItems.map((l) => l.lineNumber)).toEqual([1, 3, 4]);
    const del = net.s3("DELETE", mark);
    expect(del.map(s3Key)).toEqual([`quotations/${code}/2/sales/b2.png`]);
    expect(del[0]!.seq > put.endSeq!).toBe(true);
  });

  test("B7 xóa dòng chưa mở: không DELETE trên S3 (GAP đã chấp nhận)", async ({ page, net }) => {
    await openEdit(page, code);
    await removeLine(page, 0);
    const mark = net.mark();
    await saveDraftAndWait(page);
    const put = net.api("PUT", new RegExp(`/quotations/${code}$`), mark)[0]!;
    expect((put.body as PutBody).lineItems.map((l) => l.lineNumber)).toEqual([3, 4]);
    expect(net.s3("DELETE", mark)).toHaveLength(0);
  });

  test("B8 mở lại nháp khi đang lưu: «Đang lưu bản nháp… Vui lòng chờ.»", async ({ page }) => {
    await openEdit(page, code);
    await expandLine(page, 0);
    await attachToOpenLine(page, [makeFile("b8.png")]);
    await page.route(s3Object, async (route) => {
      if (route.request().method() === "PUT") await new Promise((r) => setTimeout(r, 8000));
      await route.continue();
    });
    await saveDraftButton(page).click();
    await expect(page).toHaveURL(/\/dashboard/);
    await page.getByRole("row").filter({ hasText: code }).getByRole("link", { name: code }).click();
    await expect(page.getByText("Đang lưu bản nháp… Vui lòng chờ.")).toBeVisible();
    await expect(page.getByText(`Đã lưu nháp ${code}.`).first()).toBeVisible({ timeout: 60_000 });
    await expect(page.getByText("Đang lưu bản nháp… Vui lòng chờ.")).toHaveCount(0);
    await page.unroute(s3Object);
  });

  test("B9 đóng tab khi đang upload: trình duyệt hỏi xác nhận rời trang", async ({ page }) => {
    await openEdit(page, code);
    await expandLine(page, 0);
    await attachToOpenLine(page, [makeFile("b9.png")]);
    await page.route(s3Object, async (route) => {
      if (route.request().method() === "PUT") await new Promise((r) => setTimeout(r, 15000));
      await route.continue().catch(() => undefined);
    });
    await saveDraftButton(page).click();
    await expect(page).toHaveURL(/\/dashboard/);
    const dialog = page.waitForEvent("dialog");
    await page.close({ runBeforeUnload: true });
    const d = await dialog;
    expect(d.type()).toBe("beforeunload");
    await d.dismiss();
    // Ở lại trang cho upload xong để không để lại trạng thái dở.
    await expect(page.getByText(`Đã lưu nháp ${code}.`).first()).toBeVisible({ timeout: 60_000 });
  });

  test("B10 bỏ file chờ thì tooltip Lưu & xử lý không còn đòi Lưu nháp", async ({ page }) => {
    await openEdit(page, code);
    await expandLine(page, 0);
    await attachToOpenLine(page, [makeFile("b10.png")]);
    await expect(submitButton(page)).toBeDisabled();
    await submitButton(page).locator("xpath=..").hover();
    await expect(page.getByText("Lưu nháp trước khi gửi xử lý.").first()).toBeVisible();
    const staged = page.getByRole("listitem").filter({ hasText: "b10.png" });
    await staged.getByRole("button", { name: "Xóa" }).click();
    await expect(staged).toHaveCount(0);
    await page.mouse.move(0, 0);
    await submitButton(page).locator("xpath=..").hover();
    await expect(page.getByText("Lưu nháp trước khi gửi xử lý.")).toHaveCount(0);
  });
});
