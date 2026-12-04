import { test, expect } from "../lib/fixtures.ts";
import {
  RUN_TAG,
  addLine,
  attachToOpenLine,
  collapseLine,
  expandLine,
  fillLine,
  openNewDraft,
  saveDraftAndWait,
  saveDraftButton,
  submitButton,
} from "../lib/app.ts";
import { makeFile } from "../lib/files.ts";
import { s3Key } from "../lib/net.ts";

test.describe("A. Tạo nháp", () => {
  test("A1 chọn file chỉ stage, không gửi request nào", async ({ page, net }) => {
    await openNewDraft(page);
    await fillLine(page, 0, { name: `${RUN_TAG} A1` });
    await expandLine(page, 0);
    const mark = net.mark();
    await attachToOpenLine(page, [makeFile("a1.png")]);
    await expect(page.getByText("a1.png").first()).toBeVisible();
    await page.waitForTimeout(1500);
    expect(net.since(mark), "chọn file không được gọi API/S3").toEqual([]);
  });

  test("A2 Lưu nháp 2 dòng 2 file: 1 POST, upload sau POST, về dashboard ngay, toast, có mã trên dashboard", async ({ page, net, created }) => {
    await openNewDraft(page);
    await fillLine(page, 0, { name: `${RUN_TAG} A2-1`, quantity: "1000" });
    await addLine(page);
    await fillLine(page, 1, { name: `${RUN_TAG} A2-2`, quantity: "2000" });
    await expandLine(page, 0);
    await attachToOpenLine(page, [makeFile("a2-1.png")]);
    await collapseLine(page, 0);
    await expandLine(page, 1);
    await attachToOpenLine(page, [makeFile("a2-2.pdf")]);

    const mark = net.mark();
    const code = await saveDraftAndWait(page);
    created.push(code);

    const posts = net.api("POST", /\/quotations$/, mark);
    expect(posts).toHaveLength(1);
    const body = posts[0]!.body as { lineItems: { lineNumber: number }[] };
    expect(body.lineItems.map((l) => l.lineNumber)).toEqual([1, 2]);
    expect(posts[0]!.status).toBe(201);

    const presigns = net.presign("put", mark);
    const puts = net.s3("PUT", mark);
    expect(presigns).toHaveLength(2);
    expect(puts).toHaveLength(2);
    expect(puts.every((p) => p.status === 200)).toBe(true);
    expect(presigns.every((p) => p.seq > posts[0]!.endSeq!), "presign chỉ chạy sau khi POST xong").toBe(true);
    expect(puts.map(s3Key).sort()).toEqual([`quotations/${code}/1/sales/a2-1.png`, `quotations/${code}/2/sales/a2-2.pdf`]);

    await expect(page.getByRole("row").filter({ hasText: code })).toHaveCount(1);
  });

  test("A3 dòng không có file: 1 POST, không presign, không S3", async ({ page, net, created }) => {
    await openNewDraft(page);
    await fillLine(page, 0, { name: `${RUN_TAG} A3` });
    const mark = net.mark();
    created.push(await saveDraftAndWait(page));
    expect(net.api("POST", /\/quotations$/, mark)).toHaveLength(1);
    expect(net.presign("put", mark)).toHaveLength(0);
    expect(net.s3("PUT", mark)).toHaveLength(0);
  });

  test("A4 bấm Lưu nháp 2 lần liền chỉ tạo 1 báo giá", async ({ page, net, created }) => {
    await openNewDraft(page);
    await fillLine(page, 0, { name: `${RUN_TAG} A4` });
    const mark = net.mark();
    await saveDraftButton(page).click({ clickCount: 2 });
    await expect(page).toHaveURL(/\/dashboard/);
    const ok = page.getByText(/Đã lưu nháp QUO-\d{6}-\d{3}-\d{2}\./).first();
    await expect(ok).toBeVisible({ timeout: 60_000 });
    created.push((await ok.textContent())!.match(/QUO-\d{6}-\d{3}-\d{2}/)![0]);
    await page.waitForTimeout(3000);
    expect(net.api("POST", /\/quotations$/, mark)).toHaveLength(1);
  });

  test("A5 chưa chọn khách hàng: không có nút Lưu nháp / Lưu & xử lý", async ({ page }) => {
    await page.goto("/quotations/new");
    await expect(page.getByText("Chọn khách hàng để nhập yêu cầu báo giá.")).toBeVisible();
    await expect(saveDraftButton(page)).toHaveCount(0);
    await expect(submitButton(page)).toHaveCount(0);
  });

  test("A6 Số lượng chỉ nhận chữ số (gõ «abc» → trống)", async ({ page }) => {
    await openNewDraft(page);
    const qty = page.getByLabel("Số lượng", { exact: true }).first();
    await qty.fill("abc");
    await expect(qty).toHaveValue("");
    await qty.fill("12a3");
    await expect(qty).toHaveValue("123");
  });

  test("A7 có file chờ upload: Lưu & xử lý bị khóa, tooltip «Lưu nháp trước khi gửi xử lý.»", async ({ page }) => {
    await openNewDraft(page);
    await fillLine(page, 0, { name: `${RUN_TAG} A7` });
    await expandLine(page, 0);
    await attachToOpenLine(page, [makeFile("a7.png")]);
    await expect(submitButton(page)).toBeDisabled();
    await submitButton(page).locator("xpath=..").hover();
    await expect(page.getByText("Lưu nháp trước khi gửi xử lý.").first()).toBeVisible();
  });
});
