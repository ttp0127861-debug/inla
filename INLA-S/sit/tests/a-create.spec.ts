import { test, expect, findCustomerWithContacts, readDraft, readLineSales } from "../lib/fixtures.ts";
import {
  RUN_TAG,
  addLine,
  attachToOpenLine,
  contactSelect,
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
    await expandLine(page, 0);
    const mark = net.mark();
    await attachToOpenLine(page, [makeFile("a1.png"), makeFile("a1.pdf")]);
    await expect(page.getByText("a1.png").first()).toBeVisible();
    await expect(page.getByText("a1.pdf").first()).toBeVisible();
    await page.waitForTimeout(1500);
    expect(net.since(mark), "chọn file không được gọi API/S3").toEqual([]);
  });

  test("A2 (T19 1–3, D) dòng 1 chỉ Tên SP + ảnh + PDF, dòng 2 trống: 1 POST, upload sau POST, về dashboard ngay, toast, dữ liệu đã lưu đúng", async ({ page, net, created }) => {
    await openNewDraft(page);
    await addLine(page);
    // Đính file trước khi điền form (T19 bước 1).
    await expandLine(page, 0);
    await attachToOpenLine(page, [makeFile("a2.png"), makeFile("a2.pdf")]);
    await fillLine(page, 0, { name: `${RUN_TAG} A2` });

    const mark = net.mark();
    await saveDraftButton(page).click();
    // Chuyển trang ngay, trước khi POST xong.
    await expect(page).toHaveURL(/\/dashboard/, { timeout: 5_000 });
    const ok = page.getByText(/Đã lưu nháp QUO-\d{6}-\d{3}-\d{2,3}\./).first();
    await expect(ok).toBeVisible({ timeout: 30_000 });
    const code = (await ok.textContent())!.match(/QUO-\d{6}-\d{3}-\d{2,3}/)![0];
    created.push(code);

    const posts = net.api("POST", /\/quotations$/, mark);
    expect(posts).toHaveLength(1);
    expect(posts[0]!.status).toBe(201);
    expect((posts[0]!.body as { lineItems: unknown[] }).lineItems).toHaveLength(2);

    const presigns = net.presign("put", mark);
    const puts = net.s3("PUT", mark);
    expect(presigns).toHaveLength(2);
    expect(presigns.every((p) => p.seq > posts[0]!.endSeq!), "presign chỉ chạy sau khi POST trả về").toBe(true);
    expect(puts).toHaveLength(2);
    expect(puts.every((p) => p.status === 200)).toBe(true);
    expect(puts.map(s3Key).sort()).toEqual([`quotations/${code}/1/sales/a2.pdf`, `quotations/${code}/1/sales/a2.png`]);

    // Dashboard có mã mới mà không cần tải lại, đúng một dòng (không trùng).
    await expect(page.getByRole("row").filter({ hasText: code })).toHaveCount(1);

    // Mục D: dòng, sales, file và cột khách hàng đã lưu.
    const detail = await readDraft(page, code);
    expect(detail.lineItems.map((l) => l.lineNumber)).toEqual([1, 2]);
    expect(detail.quotation.customerCode).toBeTruthy();
    expect(detail.quotation.customerName).toBeTruthy();
    expect(detail.quotation.contactFullName).toBeTruthy();
    expect(await readLineSales(page, code, 1)).toEqual({ status: 200, files: ["a2.pdf", "a2.png"] });
    expect(await readLineSales(page, code, 2)).toEqual({ status: 200, files: [] });
  });

  test("A3 bấm Lưu nháp 2 lần liền chỉ tạo 1 báo giá", async ({ page, net, created }) => {
    await openNewDraft(page);
    await fillLine(page, 0, { name: `${RUN_TAG} A3` });
    const mark = net.mark();
    await saveDraftButton(page).click({ clickCount: 2 });
    await expect(page).toHaveURL(/\/dashboard/);
    const ok = page.getByText(/Đã lưu nháp QUO-\d{6}-\d{3}-\d{2,3}\./).first();
    await expect(ok).toBeVisible({ timeout: 30_000 });
    const code = (await ok.textContent())!.match(/QUO-\d{6}-\d{3}-\d{2,3}/)![0];
    created.push(code);
    await page.waitForTimeout(3000);
    expect(net.api("POST", /\/quotations$/, mark)).toHaveLength(1);
    await expect(page.getByRole("row").filter({ hasText: code })).toHaveCount(1);
  });

  test("A4 dòng không có file: 1 POST, không presign, không S3", async ({ page, net, created }) => {
    await openNewDraft(page);
    await fillLine(page, 0, { name: `${RUN_TAG} A4` });
    const mark = net.mark();
    created.push(await saveDraftAndWait(page));
    expect(net.api("POST", /\/quotations$/, mark)).toHaveLength(1);
    expect(net.presign("put", mark)).toHaveLength(0);
    expect(net.s3("PUT", mark)).toHaveLength(0);
  });

  test("A5 (T19 4) chưa chọn khách hàng: không có nút Lưu nháp / Lưu & xử lý", async ({ page }) => {
    await page.goto("/quotations/new");
    await expect(page.getByText("Chọn khách hàng để nhập yêu cầu báo giá.")).toBeVisible();
    await expect(saveDraftButton(page)).toHaveCount(0);
    await expect(submitButton(page)).toHaveCount(0);
  });

  test("A6 (T19 4) thiếu người liên hệ: khóa Lưu nháp và Lưu & xử lý; chọn người liên hệ thì mở Lưu nháp", async ({ page, net }) => {
    await page.goto("/dashboard");
    const customer = await findCustomerWithContacts(page, 2);
    expect(customer, "Cần dữ liệu: một khách của Sales test có từ 2 người liên hệ đang hoạt động").not.toBeNull();
    await openNewDraft(page, { customerQuery: customer!.code, pickContact: false });
    await fillLine(page, 0, { name: `${RUN_TAG} A6` });
    await expect(contactSelect(page)).toHaveValue("");
    await expect(saveDraftButton(page)).toBeDisabled();
    await expect(submitButton(page)).toBeDisabled();
    const mark = net.mark();
    await saveDraftButton(page).click({ force: true });
    expect(net.api("POST", /\/quotations$/, mark)).toHaveLength(0);
    const value = await contactSelect(page).locator("option").nth(1).getAttribute("value");
    await contactSelect(page).selectOption(value!);
    await expect(saveDraftButton(page)).toBeEnabled();
  });

  test("A7 (T19 4) Số lượng chỉ nhận chữ số (gõ «abc» → trống)", async ({ page }) => {
    await openNewDraft(page);
    const qty = page.getByLabel("Số lượng", { exact: true }).first();
    await qty.fill("abc");
    await expect(qty).toHaveValue("");
    await qty.fill("12a3");
    await expect(qty).toHaveValue("123");
  });

  test("A8 (T19 4) sai định dạng (SL = 0, Tên SP > 500 ký tự): banner lỗi, ô tô đỏ, không chuyển trang, không POST", async ({ page, net }) => {
    await openNewDraft(page);
    await fillLine(page, 0, { name: "x".repeat(501), quantity: "0" });
    const mark = net.mark();
    await saveDraftButton(page).click();
    await expect(page.getByText(/SKU dòng 1: sai định dạng .*(SL|Số lượng).*/).first()).toBeVisible();
    await expect(page).toHaveURL(/\/quotations\/new/);
    await expect(page.getByLabel("Số lượng", { exact: true }).first()).toHaveAttribute("aria-invalid", "true");
    await expect(page.getByLabel("Tên SP", { exact: true }).first()).toHaveAttribute("aria-invalid", "true");
    await page.waitForTimeout(1000);
    expect(net.api("POST", /\/quotations$/, mark)).toHaveLength(0);
  });

  test("A9 (T19 13) có file chờ upload: Lưu & xử lý bị khóa, tooltip «Lưu nháp trước khi gửi xử lý.»", async ({ page }) => {
    await openNewDraft(page);
    await fillLine(page, 0, { name: `${RUN_TAG} A9` });
    await expandLine(page, 0);
    await attachToOpenLine(page, [makeFile("a9.png")]);
    await expect(submitButton(page)).toBeDisabled();
    await submitButton(page).locator("xpath=..").hover();
    await expect(page.getByText("Lưu nháp trước khi gửi xử lý.").first()).toBeVisible();
  });

  test("A10 bỏ file đã stage trước khi lưu: file biến mất, không request; Hủy thì rời form không lưu", async ({ page, net }) => {
    await openNewDraft(page);
    await expandLine(page, 0);
    await attachToOpenLine(page, [makeFile("a10.png")]);
    const mark = net.mark();
    await page.getByRole("listitem").filter({ hasText: "a10.png" }).getByRole("button", { name: "Xóa" }).click();
    await expect(page.getByText("a10.png")).toHaveCount(0);
    await page.getByRole("link", { name: "Hủy", exact: true }).click();
    await expect(page).not.toHaveURL(/\/quotations\/new/);
    expect(net.api("POST", /\/quotations$/, mark)).toHaveLength(0);
    expect(net.s3("PUT", mark)).toHaveLength(0);
  });
});
