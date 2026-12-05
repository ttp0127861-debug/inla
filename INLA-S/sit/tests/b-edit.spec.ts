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
  saveDraftButton,
  submitButton,
} from "../lib/app.ts";
import { MB, makeFile } from "../lib/files.ts";
import { isApiHost, isS3Host, s3Key } from "../lib/net.ts";

/** Chỉ request S3 tới object của báo giá (không chặn API Gateway). */
const s3Object = (url: URL) => isS3Host(url.hostname) && url.pathname.includes("/quotations/");
/** `PUT /quotations/{code}` (cùng path với GET; handler lọc theo method). */
const isDraftPut = (code: string) => (url: URL) => isApiHost(url.hostname) && url.pathname.endsWith(`/quotations/${code}`);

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

  test("B1 (T19 5) mở sửa: 0 GET attachments; mỗi dòng mở đúng 1 GET line-items/{n}/sales", async ({ page, net }) => {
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

  test("B3 (T19 6) chỉ mở dòng 1, sửa header: dòng không mở gửi includesSalesDetail:false, sales còn nguyên", async ({ page, net }) => {
    await openEdit(page, code);
    // Chờ GET sales của dòng 1 xong: lưu khi sales chưa tải thì dòng đó gửi false (đúng đặc tả QUO-03), không phải điều B3 kiểm.
    const salesLoaded = page.waitForResponse(
      (r) => r.request().method() === "GET" && r.url().endsWith(`/quotations/${code}/line-items/1/sales`) && r.ok(),
    );
    await expandLine(page, 0);
    await salesLoaded;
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
    expect(await readLineSales(page, code, 2)).toEqual({ status: 200, files: ["b2.png"] });
    expect(await readLineSales(page, code, 3)).toEqual({ status: 200, files: [] });
  });

  test("B4b (T19 7) PUT DB lỗi: không presign, không upload, không DELETE S3; DB và file cũ nguyên vẹn", async ({ page, net }) => {
    await openEdit(page, code);
    await expandLine(page, 0);
    await page.getByRole("listitem").filter({ hasText: "b1.png" }).getByRole("button", { name: "Xóa" }).click();
    await attachToOpenLine(page, [makeFile("b1-new.png")]);
    // PUT không tới server: trả 500 ngay tại trình duyệt.
    const putMatcher = isDraftPut(code);
    await page.route(putMatcher, (route) =>
      route.request().method() === "PUT"
        ? route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: { code: "INTERNAL_ERROR", message: "boom" } }) })
        : route.continue(),
    );
    const mark = net.mark();
    await saveDraftButton(page).click();
    await expect(page).toHaveURL(/\/dashboard/);
    // Toast lỗi = job đã kết thúc (DB lỗi thì dừng, không còn bước nào chạy sau), nên kiểm "không có request" là tất định.
    await expect(page.getByRole("button", { name: "Thử lại" }).first()).toBeVisible({ timeout: 30_000 });
    expect(net.api("PUT", new RegExp(`/quotations/${code}$`), mark)).toHaveLength(1);
    expect(net.api("POST", /\/storage\/presign$/, mark), "DB lỗi: không presign put/delete nào").toHaveLength(0);
    expect(net.since(mark).filter((e) => isS3Host(e.url.hostname)), "DB lỗi: không request S3 nào").toHaveLength(0);
    await page.unroute(putMatcher);
    // Không có request S3 nào (ở trên) nên không thể có object mồ côi; DB cũng không có dòng attachment mới.
    expect(await readLineSales(page, code, 1)).toEqual({ status: 200, files: ["b1.png"] });
    expect(await objectStatus(page, `quotations/${code}/1/sales/b1.png`)).toBe(200);
    expect(
      (await apiCall(page, "POST", "/storage/presign", { action: "get", bucket: ATTACHMENTS_BUCKET, objectKey: `quotations/${code}/1/sales/b1-new.png` })).status,
      "không có dòng attachment b1-new.png: presign get → 404",
    ).toBe(404);
  });

  test("B4 (T19 7) xóa ảnh + thêm ảnh mới: PUT DB xong mới upload và DELETE S3, ảnh cũ bị xóa mềm", async ({ page, net }) => {
    await openEdit(page, code);
    await expandLine(page, 0);
    const card = page.getByRole("listitem").filter({ hasText: "b1.png" });
    await card.getByRole("button", { name: "Xóa" }).click();
    await attachToOpenLine(page, [makeFile("b1-new.png")]);
    // Server xử lý PUT xong (DB đã commit) nhưng phản hồi bị giữ thêm 2 giây mới trả cho trình duyệt.
    // Frontend tuần tự thì không request presign/S3 nào bắt đầu trước khi nhận phản hồi, dù giữ bao lâu: test luôn xanh.
    // Nếu frontend quay lại chạy song song, presign phát cùng lúc với PUT nên chắc chắn rơi vào khoảng bị giữ: test đỏ.
    const putMatcher = isDraftPut(code);
    await page.route(putMatcher, async (route) => {
      if (route.request().method() !== "PUT") return route.continue();
      const response = await route.fetch();
      await new Promise((r) => setTimeout(r, 2000));
      await route.fulfill({ response });
    });
    const mark = net.mark();
    await saveDraftAndWait(page);
    await page.unroute(putMatcher);
    const put = net.api("PUT", new RegExp(`/quotations/${code}$`), mark);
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

  test("B5 (T19 8) xóa ảnh đã lưu rồi chọn lại file cùng tên: ghi đè, không DELETE", async ({ page, net }) => {
    await openEdit(page, code);
    await expandLine(page, 0);
    await page.getByRole("listitem").filter({ hasText: "b1-new.png" }).getByRole("button", { name: "Xóa" }).click();
    await expect(page.getByText("b1-new.png")).toHaveCount(0);
    await attachToOpenLine(page, [makeFile("b1-new.png", 2048)]);
    const mark = net.mark();
    await saveDraftAndWait(page);
    expect(net.s3("PUT", mark).map(s3Key)).toEqual([`quotations/${code}/1/sales/b1-new.png`]);
    expect(net.s3("DELETE", mark)).toHaveLength(0);
    expect(await readLineSales(page, code, 1)).toEqual({ status: 200, files: ["b1-new.png"] });
    expect(await objectStatus(page, `quotations/${code}/1/sales/b1-new.png`)).toBe(200);
  });

  test("B5b chọn file trùng tên khi chưa xóa: «Thay thế tệp đã lưu», ghi đè, không DELETE", async ({ page, net }) => {
    await openEdit(page, code);
    await expandLine(page, 0);
    await attachToOpenLine(page, [makeFile("b1-new.png", 4096)]);
    await expect(page.getByText("Thay thế tệp đã lưu")).toBeVisible();
    const mark = net.mark();
    await saveDraftAndWait(page);
    expect(net.s3("PUT", mark).map(s3Key)).toEqual([`quotations/${code}/1/sales/b1-new.png`]);
    expect(net.s3("DELETE", mark)).toHaveLength(0);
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
    const put = net.api("PUT", new RegExp(`/quotations/${code}$`), mark)[0]!;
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

  test("B7 (T19 10) xóa dòng chưa mở: DB xóa line + attachment, không DELETE S3, object còn (GAP đã chấp nhận)", async ({ page, net }) => {
    await openEdit(page, code);
    // Xóa dòng rồi thì presign get → 404 (hàng attachment đã mất): lấy URL trước để kiểm object còn trên S3.
    const b1Url = await presignGetUrl(page, `quotations/${code}/1/sales/b1-new.png`);
    await removeLine(page, 0);
    const mark = net.mark();
    await saveDraftAndWait(page);
    const put = net.api("PUT", new RegExp(`/quotations/${code}$`), mark)[0]!;
    expect((put.body as PutBody).lineItems.map((l) => l.lineNumber)).toEqual([3, 4]);
    expect(net.s3("DELETE", mark)).toHaveLength(0);
    expect((await readDraft(page, code)).lineItems.map((l) => l.lineNumber)).toEqual([3, 4]);
    expect((await readLineSales(page, code, 1)).status).toBe(404);
    // GAP: object còn lại; khi xóa nháp ở cuối, Lambda s3 dọn cả prefix nên không để rác.
    expect(await urlStatus(page, b1Url)).toBe(200);
  });

  test("B8 (T19 11) mở lại nháp khi đang lưu: «Đang lưu bản nháp…», sau đó form có dữ liệu mới", async ({ page }) => {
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
    await expect(page.getByText(`Đã lưu nháp ${code}.`).first()).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText("Đang lưu bản nháp… Vui lòng chờ.")).toHaveCount(0);
    await page.unroute(s3Object);
    await expandLine(page, 0);
    await expect(page.getByText("b8.png").first(), "form nạp lại có file vừa lưu").toBeVisible();
  });

  test("B9 (T19 12) đóng tab khi đang upload video 50 MB: trình duyệt hỏi xác nhận rời trang", async ({ page }) => {
    await openEdit(page, code);
    await expandLine(page, 0);
    await attachToOpenLine(page, [makeFile("b9.mp4", 50 * MB)]);
    await page.route(s3Object, async (route) => {
      if (route.request().method() === "PUT") await new Promise((r) => setTimeout(r, 5000));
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
    await expect(page.getByText(`Đã lưu nháp ${code}.`).first()).toBeVisible({ timeout: 40_000 });
    expect((await readLineSales(page, code, 3)).files).toContain("b9.mp4");
  });

  test("B9b không còn job lưu: đóng tab không hỏi xác nhận", async ({ page }) => {
    await openEdit(page, code);
    let asked = false;
    page.on("dialog", (d) => {
      asked = true;
      void d.dismiss();
    });
    await page.close({ runBeforeUnload: true });
    await new Promise((r) => setTimeout(r, 1000));
    expect(asked).toBe(false);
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
