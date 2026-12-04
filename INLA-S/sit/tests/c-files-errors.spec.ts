import type { Page } from "@playwright/test";
import { test, expect } from "../lib/fixtures.ts";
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
import type { NetLog } from "../lib/net.ts";

async function downloadFrom(page: Page, net: NetLog, fileName: string): Promise<void> {
  const mark = net.mark();
  const download = page.waitForEvent("download");
  await page.getByRole("listitem").filter({ hasText: fileName }).getByRole("button", { name: "Tải xuống" }).click();
  expect((await download).suggestedFilename()).toBe(fileName);
  const presign = net.presign("get", mark);
  expect(presign.length, "lần tải đầu trong trang phải xin presign get").toBeGreaterThanOrEqual(1);
  expect(presign.every((p) => p.status === 200)).toBe(true);
  expect(net.s3("GET", mark).some((g) => g.status === 200)).toBe(true);
}

test.describe("C. File và lỗi", () => {
  test("C1 tải file đã lưu ở màn sửa và màn xem (presign get → S3 GET 200)", async ({ page, net, created }) => {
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

  test("C5 mất mạng khi lưu: toast lỗi có «Thử lại»; bật mạng, Thử lại thì lưu được", async ({ page, net, created, context }) => {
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
    const ok = page.getByText(/Đã lưu nháp QUO-\d{6}-\d{3}-\d{2}\./).first();
    await expect(ok).toBeVisible({ timeout: 60_000 });
    const code = (await ok.textContent())!.match(/QUO-\d{6}-\d{3}-\d{2}/)![0];
    created.push(code);
    expect(net.api("POST", /\/quotations$/, mark)).toHaveLength(1);
    expect(net.s3("PUT", mark)).toHaveLength(1);
  });

  test("C6 API trả 403 khi lưu: toast lỗi, không chuyển /shared/forbidden (403 giả lập bằng route)", async ({ page }) => {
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
});
