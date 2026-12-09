import { test, expect, readDraft, readLineSales } from "../lib/fixtures.ts";
import { RUN_TAG, addLine, attachToOpenLine, expandLine, fillLine, openNewDraft, saveDraftButton } from "../lib/app.ts";
import { makeFile } from "../lib/files.ts";
import { s3Key } from "../lib/net.ts";

/**
 * A. Tạo nháp: main flow Lưu nháp trên UI thật (một lần tạo nháp, gộp mọi kiểm tra cần dữ liệu thật).
 * Đã chuyển unit test (`SaleQuoteForm*.test.tsx`, `SalesImageUpload.test.tsx`, `draftSaveQueue.test.ts`):
 * A1 chọn file không gọi API, A3 bấm 2 lần, A4 không file thì không presign, A5 chưa chọn khách, A8 giá trị sai rule vẫn lưu,
 * A10 bỏ file đã chọn rồi Hủy.
 */
test.describe("A. Tạo nháp", () => {
  test("A2 (T19 1–3, D) dòng 1 chỉ Tên SP + 5 file (tên tiếng Việt có dấu cách), dòng 2 trống: 1 POST, 5 presign + 5 S3 PUT sau POST, về dashboard ngay, toast, dữ liệu đã lưu đúng", async ({ page, net, created }) => {
    await openNewDraft(page);
    await addLine(page);
    // Đính file trước khi điền form (T19 bước 1).
    await expandLine(page, 0);
    const names = ["Ảnh mẫu 01.png", "a2-2.png", "a2-3.pdf", "a2-4.png", "a2-5.pdf"];
    await attachToOpenLine(page, names.map((n) => makeFile(n)));
    // Tên được chuẩn hóa ngay khi chọn (C7).
    await expect(page.getByText("Ảnh-mẫu-01.png").first()).toBeVisible();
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
    expect(presigns).toHaveLength(5);
    expect(presigns.every((p) => p.seq > posts[0]!.endSeq!), "presign chỉ chạy sau khi POST trả về").toBe(true);
    expect(puts).toHaveLength(5);
    expect(puts.every((p) => p.status === 200)).toBe(true);
    const savedNames = ["Ảnh-mẫu-01.png", "a2-2.png", "a2-3.pdf", "a2-4.png", "a2-5.pdf"];
    expect(puts.map(s3Key).sort()).toEqual(savedNames.map((n) => `quotations/${code}/1/sales/${n}`).sort());

    // Dashboard có mã mới mà không cần tải lại, đúng một dòng (không trùng).
    await expect(page.getByRole("row").filter({ hasText: code })).toHaveCount(1);

    // Mục D: dòng, sales, file và cột khách hàng đã lưu.
    const detail = await readDraft(page, code);
    expect(detail.lineItems.map((l) => l.lineNumber)).toEqual([1, 2]);
    expect(detail.quotation.customerCode).toBeTruthy();
    expect(detail.quotation.customerName).toBeTruthy();
    expect(detail.quotation.contactFullName).toBeTruthy();
    const line1 = await readLineSales(page, code, 1);
    expect(line1.status).toBe(200);
    expect([...line1.files].sort()).toEqual([...savedNames].sort());
    expect(await readLineSales(page, code, 2)).toEqual({ status: 200, files: [] });
  });
});
