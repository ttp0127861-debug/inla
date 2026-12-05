import type { Page } from "@playwright/test";
import { test, expect, apiCall, pageAs, readLineSales } from "../lib/fixtures.ts";
import {
  RUN_TAG,
  attachToOpenLine,
  expandLine,
  fillLine,
  openEdit,
  openNewDraft,
  saveDraftAndWait,
  saveDraftButton,
} from "../lib/app.ts";
import { MB, makeFile } from "../lib/files.ts";
import { isS3Host, s3Key, type NetLog } from "../lib/net.ts";

const CODE = /QUO-\d{6}-\d{3}-\d{2,3}/;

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

test.describe("C. File và lỗi", () => {
  test("C1 (T19 14) tải file đã lưu ở màn sửa và màn xem (presign get → S3 GET 200)", async ({ page, net, created }) => {
    await openNewDraft(page);
    await fillLine(page, 0, { name: `${RUN_TAG} C1` });
    await expandLine(page, 0);
    await attachToOpenLine(page, [makeFile("c1.pdf")]);
    const code = await saveDraftAndWait(page);
    created.push(code);

    await openEdit(page, code);
    await expandLine(page, 0);
    await downloadFrom(page, net, "c1.pdf");

    await page.goto(`/quotations/${code}`);
    await expandLine(page, 0);
    await downloadFrom(page, net, "c1.pdf");
  });

  test("C2 file thứ 6 bị từ chối: «Chỉ được upload tối đa 5 files!», chỉ giữ 5", async ({ page }) => {
    await openNewDraft(page);
    await expandLine(page, 0);
    await attachToOpenLine(page, [1, 2, 3, 4, 5, 6].map((n) => makeFile(`c2-${n}.png`)));
    await expect(page.getByText("Chỉ được upload tối đa 5 files!").first()).toBeVisible();
    for (const n of [1, 2, 3, 4, 5]) await expect(page.getByText(`c2-${n}.png`).first()).toBeVisible();
    await expect(page.getByText("c2-6.png")).toHaveCount(0);
  });

  test("C3 tối đa 50 MB: đúng 50 MB nhận, 50 MB + 1 byte từ chối, không gửi request", async ({ page, net }) => {
    await openNewDraft(page);
    await expandLine(page, 0);
    const mark = net.mark();
    await attachToOpenLine(page, [makeFile("c3-max.pdf", 50 * MB)]);
    await expect(page.getByText("c3-max.pdf").first()).toBeVisible();
    await attachToOpenLine(page, [makeFile("c3-big.mp4", 50 * MB + 1)]);
    await expect(page.getByText(/vượt quá 50 MB/).first()).toBeVisible();
    await expect(page.getByText("c3-big.mp4")).toHaveCount(0);
    expect(net.since(mark)).toEqual([]);
  });

  test("C4 sai định dạng (.gif) bị từ chối", async ({ page }) => {
    await openNewDraft(page);
    await expandLine(page, 0);
    await attachToOpenLine(page, [makeFile("c4.gif")]);
    await expect(page.getByText(/Loại tệp không được hỗ trợ: c4\.gif/).first()).toBeVisible();
  });

  test("C5 (T19 15) mất mạng khi lưu: toast lỗi có «Thử lại»; bật mạng, Thử lại thì lưu được", async ({ page, net, created, context }) => {
    await openNewDraft(page);
    await fillLine(page, 0, { name: `${RUN_TAG} C5` });
    await expandLine(page, 0);
    await attachToOpenLine(page, [makeFile("c5.png")]);
    await context.setOffline(true);
    await saveDraftButton(page).click();
    await expect(page).toHaveURL(/\/dashboard/);
    const retry = page.getByRole("button", { name: "Thử lại" }).first();
    await expect(retry).toBeVisible({ timeout: 30_000 });
    await context.setOffline(false);
    const mark = net.mark();
    await retry.click();
    const ok = page.getByText(/Đã lưu nháp QUO-\d{6}-\d{3}-\d{2,3}\./).first();
    await expect(ok).toBeVisible({ timeout: 30_000 });
    const code = (await ok.textContent())!.match(/QUO-\d{6}-\d{3}-\d{2,3}/)![0];
    created.push(code);
    expect(net.api("POST", /\/quotations$/, mark)).toHaveLength(1);
    expect(net.s3("PUT", mark)).toHaveLength(1);
  });

  test("C6 (T19 16) API trả 403 khi lưu: toast lỗi, không chuyển /shared/forbidden (403 giả lập bằng route)", async ({ page }) => {
    await openNewDraft(page);
    await fillLine(page, 0, { name: `${RUN_TAG} C6` });
    await page.route(
      (url) => url.hostname.includes("execute-api") && url.pathname.endsWith("/quotations"),
      (route) =>
        route.request().method() === "POST"
          ? route.fulfill({ status: 403, contentType: "application/json", body: JSON.stringify({ error: { code: "FORBIDDEN", message: "Forbidden" } }) })
          : route.continue(),
    );
    await saveDraftButton(page).click();
    await expect(page.getByRole("button", { name: "Thử lại" }).first()).toBeVisible({ timeout: 30_000 });
    await expect(page).not.toHaveURL(/\/shared\/forbidden/);
    await expect(page).toHaveURL(/\/dashboard/);
  });

  test("C6b (T19 16) 403 thật từ API: ADMIN và QA sửa nháp → 403 (ma trận đủ role ở nhóm G)", async ({ browser, page, created }) => {
    await openNewDraft(page);
    await fillLine(page, 0, { name: `${RUN_TAG} C6b` });
    const code = await saveDraftAndWait(page);
    created.push(code);
    const body = { lineItems: [] };
    for (const role of ["admin", "qa"] as const) {
      const other = await pageAs(browser, role);
      try {
        expect((await apiCall(other.page, "PUT", `/quotations/${code}`, body)).status, role).toBe(403);
      } finally {
        await other.close();
      }
    }
    expect((await readLineSales(page, code, 1)).status, "nháp không bị đổi").toBe(200);
  });

  test("C7 đủ 5 file (tên tiếng Việt có dấu cách): 5 presign + 5 S3 PUT, key đã chuẩn hóa, lưu đủ 5", async ({ page, net, created }) => {
    await openNewDraft(page);
    await fillLine(page, 0, { name: `${RUN_TAG} C7` });
    await expandLine(page, 0);
    const names = ["Ảnh mẫu 01.png", "c7-2.png", "c7-3.pdf", "c7-4.png", "c7-5.pdf"];
    await attachToOpenLine(page, names.map((n) => makeFile(n)));
    await expect(page.getByText("Ảnh-mẫu-01.png").first()).toBeVisible();
    const mark = net.mark();
    const code = await saveDraftAndWait(page);
    created.push(code);
    expect(net.presign("put", mark)).toHaveLength(5);
    const keys = net.s3("PUT", mark).map(s3Key).sort();
    expect(keys).toEqual(["Ảnh-mẫu-01.png", "c7-2.png", "c7-3.pdf", "c7-4.png", "c7-5.pdf"].map((n) => `quotations/${code}/1/sales/${n}`).sort());
    expect((await readLineSales(page, code, 1)).files).toHaveLength(5);
  });

  test("C8 một file upload lỗi: toast «Đã lưu nháp … nhưng 1 tệp chưa tải lên», Thử lại chỉ upload lại file lỗi, không POST lại", async ({ page, net, created }) => {
    await openNewDraft(page);
    await fillLine(page, 0, { name: `${RUN_TAG} C8` });
    await expandLine(page, 0);
    await attachToOpenLine(page, [makeFile("c8-ok.png"), makeFile("c8-fail.png")]);
    let failOnce = true;
    await page.route(
      (url) => isS3Host(url.hostname) && url.pathname.endsWith("/c8-fail.png"),
      async (route) => {
        if (route.request().method() === "PUT" && failOnce) {
          failOnce = false;
          await route.abort("failed");
        } else await route.continue();
      },
    );
    const mark = net.mark();
    await saveDraftButton(page).click();
    const partial = page.getByText(/Đã lưu nháp QUO-\d{6}-\d{3}-\d{2,3} nhưng 1 tệp chưa tải lên: c8-fail\.png\./).first();
    await expect(partial).toBeVisible({ timeout: 30_000 });
    const code = (await partial.textContent())!.match(CODE)![0];
    created.push(code);
    await expect(page.getByRole("button", { name: "Mở nháp" }).first()).toBeVisible();
    const retryMark = net.mark();
    await page.getByRole("button", { name: "Thử lại" }).first().click();
    await expect(page.getByText(`Đã lưu nháp ${code}.`).first()).toBeVisible({ timeout: 30_000 });
    expect(net.api("POST", /\/quotations$/, mark)).toHaveLength(1);
    expect(net.api("PUT", /\/quotations\//, retryMark)).toHaveLength(0);
    expect(net.s3("PUT", retryMark).map(s3Key)).toEqual([`quotations/${code}/1/sales/c8-fail.png`]);
    expect((await readLineSales(page, code, 1)).files).toEqual(["c8-fail.png", "c8-ok.png"]);
  });

  test("C9 mất mạng khi lưu nháp đang sửa: toast có «Thử lại» và «Mở nháp»; Thử lại thì PUT thành công", async ({ page, net, created, context }) => {
    await openNewDraft(page);
    await fillLine(page, 0, { name: `${RUN_TAG} C9` });
    const code = await saveDraftAndWait(page);
    created.push(code);
    await openEdit(page, code);
    await fillLine(page, 0, { name: `${RUN_TAG} C9 sửa` });
    await context.setOffline(true);
    await saveDraftButton(page).click();
    await expect(page).toHaveURL(/\/dashboard/);
    await expect(page.getByRole("button", { name: "Thử lại" }).first()).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole("button", { name: "Mở nháp" }).first()).toBeVisible();
    await context.setOffline(false);
    const mark = net.mark();
    await page.getByRole("button", { name: "Thử lại" }).first().click();
    await expect(page.getByText(`Đã lưu nháp ${code}.`).first()).toBeVisible({ timeout: 30_000 });
    expect(net.api("PUT", new RegExp(`/quotations/${code}$`), mark)).toHaveLength(1);
    await openEdit(page, code);
    await expect(page.getByLabel("Tên SP", { exact: true }).first()).toHaveValue(`${RUN_TAG} C9 sửa`);
  });

  test("C9b mất mạng khi lưu nháp đang sửa: «Mở nháp» trên toast lỗi về form sửa của đúng nháp", async ({ page, created, context }) => {
    await openNewDraft(page);
    await fillLine(page, 0, { name: `${RUN_TAG} C9b` });
    const code = await saveDraftAndWait(page);
    created.push(code);
    await openEdit(page, code);
    await fillLine(page, 0, { name: `${RUN_TAG} C9b sửa` });
    await context.setOffline(true);
    await saveDraftButton(page).click();
    await expect(page).toHaveURL(/\/dashboard/);
    await expect(page.getByRole("button", { name: "Mở nháp" }).first()).toBeVisible({ timeout: 30_000 });
    await context.setOffline(false);
    await page.getByRole("button", { name: "Mở nháp" }).first().click();
    await expect(page).toHaveURL(new RegExp(`/quotations/${code}/edit`));
    await expect(page.getByLabel("Tên SP", { exact: true }).first()).toBeVisible();
  });
});
