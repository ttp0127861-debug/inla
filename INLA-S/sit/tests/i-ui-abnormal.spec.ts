import type { Page, Route } from "@playwright/test";
import {
  test,
  expect,
  apiCall,
  cleanupDrafts,
  draftCodes,
  freshSession,
  nonDraftOf,
  objectStatus,
  readLineSales,
} from "../lib/fixtures.ts";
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
import { makeFile } from "../lib/files.ts";
import { isApiHost, isS3Host, s3Key } from "../lib/net.ts";

/** I. Tình huống bất thường trên UI của Sales khi Lưu nháp: phiên, lỗi server, lỗi S3, dữ liệu đổi ở nơi khác. */
const CODE = /QUO-\d{6}-\d{3}-\d{2}/;
const isPresign = (url: URL) => isApiHost(url.hostname) && url.pathname.endsWith("/storage/presign");
const isCreate = (url: URL) => isApiHost(url.hostname) && url.pathname.endsWith("/quotations");

async function expectNotFoundScreen(page: Page): Promise<void> {
  await expect
    .poll(
      async () =>
        /\/shared\/not-found/.test(page.url()) || (await page.getByText(/Không tìm thấy|không tồn tại/i).count()) > 0,
      { timeout: 20_000, message: "phải báo không tìm thấy" },
    )
    .toBe(true);
  await expect(saveDraftButton(page)).toHaveCount(0);
}

test.describe("I. UI bất thường (Sales)", () => {
  test("I1 chưa đăng nhập: mở màn tạo/sửa nháp → về trang đăng nhập, không gọi API", async ({ browser }) => {
    const context = await browser.newContext({ storageState: { cookies: [], origins: [] } });
    const page = await context.newPage();
    const apiCalls: string[] = [];
    page.on("request", (r) => {
      if (isApiHost(new URL(r.url()).hostname) && r.method() !== "OPTIONS") apiCalls.push(`${r.method()} ${r.url()}`);
    });
    try {
      for (const path of ["/quotations/new", "/quotations/QUO-000101-000-01/edit", "/dashboard"]) {
        await page.goto(path);
        await expect(page.getByPlaceholder("nhapemail@inla.vn"), path).toBeVisible({ timeout: 20_000 });
      }
      expect(apiCalls).toEqual([]);
    } finally {
      await context.close();
    }
  });

  test("I2 phiên hết hạn (API 401) khi Lưu nháp → app đăng xuất, về trang đăng nhập, không tạo nháp", async ({ browser, page }) => {
    // Phiên riêng: app gọi signOut() khi 401, không được làm hỏng phiên sales dùng chung.
    const session = await freshSession(browser, "sales");
    const before = await draftCodes(page);
    try {
      const p = session.page;
      await openNewDraft(p);
      await fillLine(p, 0, { name: `${RUN_TAG} I2` });
      await p.route(isCreate, (route) =>
        route.request().method() === "POST"
          ? route.fulfill({ status: 401, contentType: "application/json", body: JSON.stringify({ message: "Unauthorized" }) })
          : route.continue(),
      );
      await saveDraftButton(p).click();
      await expect(p.getByPlaceholder("nhapemail@inla.vn")).toBeVisible({ timeout: 30_000 });
      await expect(p).not.toHaveURL(/\/shared\/forbidden/);
    } finally {
      await session.close();
    }
    expect([...(await draftCodes(page))].filter((c) => !before.has(c))).toEqual([]);
  });

  test("I3 lỗi server 500 khi tạo: toast lỗi có «Thử lại» (không có «Mở nháp»), không tạo nháp; Thử lại thì tạo đúng 1 nháp", async ({ page, net, created }) => {
    const before = await draftCodes(page);
    await openNewDraft(page);
    await fillLine(page, 0, { name: `${RUN_TAG} I3` });
    let fail = true;
    await page.route(isCreate, (route) =>
      route.request().method() === "POST" && fail
        ? route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: { code: "INTERNAL_ERROR", message: "boom" } }) })
        : route.continue(),
    );
    await saveDraftButton(page).click();
    await expect(page).toHaveURL(/\/dashboard/);
    const retry = page.getByRole("button", { name: "Thử lại" }).first();
    await expect(retry).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole("button", { name: "Mở nháp" }), "chưa có mã thì không có «Mở nháp»").toHaveCount(0);
    expect([...(await draftCodes(page))].filter((c) => !before.has(c))).toEqual([]);

    fail = false;
    const mark = net.mark();
    await retry.click();
    const ok = page.getByText(/Đã lưu nháp QUO-\d{6}-\d{3}-\d{2}\./).first();
    await expect(ok).toBeVisible({ timeout: 30_000 });
    const code = (await ok.textContent())!.match(CODE)![0];
    created.push(code);
    expect(net.api("POST", /\/quotations$/, mark)).toHaveLength(1);
    expect([...(await draftCodes(page))].filter((c) => !before.has(c))).toEqual([code]);
  });

  test("I4 presign lỗi 500 và S3 PUT 403 (URL hết hạn): nháp vẫn lưu, toast «… 2 tệp chưa tải lên», Thử lại upload đủ", async ({ page, net, created }) => {
    await openNewDraft(page);
    await fillLine(page, 0, { name: `${RUN_TAG} I4` });
    await expandLine(page, 0);
    await attachToOpenLine(page, [makeFile("i4-presign.png"), makeFile("i4-s3.png"), makeFile("i4-ok.png")]);
    let failPresign = true;
    let failS3 = true;
    await page.route(isPresign, async (route: Route) => {
      const body = route.request().postDataJSON() as { action?: string; objectKey?: string };
      if (failPresign && body?.action === "put" && body.objectKey?.endsWith("/i4-presign.png")) {
        failPresign = false;
        return route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: { code: "INTERNAL_ERROR", message: "x" } }) });
      }
      return route.continue();
    });
    await page.route(
      (url) => isS3Host(url.hostname) && url.pathname.endsWith("/i4-s3.png"),
      (route) =>
        route.request().method() === "PUT" && failS3
          ? ((failS3 = false), route.fulfill({ status: 403, contentType: "application/xml", body: "<Error><Code>AccessDenied</Code><Message>Request has expired</Message></Error>" }))
          : route.continue(),
    );
    const mark = net.mark();
    await saveDraftButton(page).click();
    const partial = page.getByText(/Đã lưu nháp QUO-\d{6}-\d{3}-\d{2} nhưng 2 tệp chưa tải lên/).first();
    await expect(partial).toBeVisible({ timeout: 30_000 });
    const code = (await partial.textContent())!.match(CODE)![0];
    created.push(code);
    await expect(partial).toContainText("i4-presign.png");
    await expect(partial).toContainText("i4-s3.png");
    expect(net.api("POST", /\/quotations$/, mark)).toHaveLength(1);

    const retryMark = net.mark();
    await page.getByRole("button", { name: "Thử lại" }).first().click();
    await expect(page.getByText(`Đã lưu nháp ${code}.`).first()).toBeVisible({ timeout: 30_000 });
    expect(net.api("POST", /\/quotations$/, retryMark), "Thử lại không tạo nháp mới").toHaveLength(0);
    expect(net.s3("PUT", retryMark).map(s3Key).sort()).toEqual(
      [`quotations/${code}/1/sales/i4-presign.png`, `quotations/${code}/1/sales/i4-s3.png`].sort(),
    );
    for (const f of ["i4-presign.png", "i4-s3.png", "i4-ok.png"]) {
      expect(await objectStatus(page, `quotations/${code}/1/sales/${f}`), f).toBe(200);
    }
  });

  test("I5 thay ảnh mà xóa object cũ lỗi (presign delete 500): vẫn báo lưu thành công, ảnh cũ bị xóa mềm", async ({ page, created }) => {
    await openNewDraft(page);
    await fillLine(page, 0, { name: `${RUN_TAG} I5` });
    await expandLine(page, 0);
    await attachToOpenLine(page, [makeFile("i5-old.png")]);
    const code = await saveDraftAndWait(page);
    created.push(code);

    await openEdit(page, code);
    await expandLine(page, 0);
    await page.route(isPresign, (route) =>
      (route.request().postDataJSON() as { action?: string })?.action === "delete"
        ? route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: { code: "INTERNAL_ERROR", message: "x" } }) })
        : route.continue(),
    );
    await page.getByRole("listitem").filter({ hasText: "i5-old.png" }).getByRole("button", { name: "Xóa" }).click();
    await attachToOpenLine(page, [makeFile("i5-new.png")]);
    await saveDraftAndWait(page);
    await expect(page.getByRole("button", { name: "Thử lại" })).toHaveCount(0);
    expect(await readLineSales(page, code, 1)).toEqual({ status: 200, files: ["i5-new.png"] });
  });

  test("I6 sửa nháp đã bị xóa ở nơi khác: PUT 404, toast lỗi; Thử lại vẫn 404 và không tạo nháp mới", async ({ page, net }) => {
    await openNewDraft(page);
    await fillLine(page, 0, { name: `${RUN_TAG} I6` });
    const code = await saveDraftAndWait(page);
    await openEdit(page, code);
    expect((await apiCall(page, "DELETE", `/quotations/${code}`)).status).toBe(204);

    const before = await draftCodes(page);
    await fillLine(page, 0, { name: `${RUN_TAG} I6 sửa` });
    const mark = net.mark();
    await saveDraftButton(page).click();
    const retry = page.getByRole("button", { name: "Thử lại" }).first();
    await expect(retry).toBeVisible({ timeout: 30_000 });
    await expect(page).not.toHaveURL(/\/shared\/forbidden/);
    expect(net.api("PUT", new RegExp(`/quotations/${code}$`), mark).map((e) => e.status)).toEqual([404]);

    const retryMark = net.mark();
    await retry.click();
    await expect.poll(() => net.api("PUT", new RegExp(`/quotations/${code}$`), retryMark).map((e) => e.status)).toEqual([404]);
    expect(net.api("POST", /\/quotations$/, mark), "không được tạo nháp thay thế").toHaveLength(0);
    expect([...(await draftCodes(page))].filter((c) => !before.has(c))).toEqual([]);
    expect((await apiCall(page, "GET", `/quotations/${code}`)).status).toBe(404);
  });

  test("I7 mở màn sửa với mã không tồn tại → báo không tìm thấy, không có nút Lưu nháp", async ({ page }) => {
    await page.goto("/quotations/QUO-000101-000-99/edit");
    await expectNotFoundScreen(page);
  });

  test("I8 mở màn sửa của báo giá đã gửi (không còn là nháp) → không cho Lưu nháp", async ({ page }) => {
    const code = await nonDraftOf(page);
    test.skip(!code, "test.sales chưa có báo giá nào đã gửi trên dev.");
    await page.goto(`/quotations/${code}/edit`);
    await page.waitForLoadState("networkidle");
    await expect(saveDraftButton(page).and(page.locator(":enabled"))).toHaveCount(0);
  });

  test("I9 bấm đúp Lưu nháp ở màn sửa: chỉ 1 PUT", async ({ page, net, created }) => {
    await openNewDraft(page);
    await fillLine(page, 0, { name: `${RUN_TAG} I9` });
    const code = await saveDraftAndWait(page);
    created.push(code);
    await openEdit(page, code);
    await fillLine(page, 0, { name: `${RUN_TAG} I9 sửa` });
    const mark = net.mark();
    await saveDraftButton(page).dblclick();
    await expect(page.getByText(`Đã lưu nháp ${code}.`).first()).toBeVisible({ timeout: 30_000 });
    await page.waitForTimeout(2000);
    expect(net.api("PUT", new RegExp(`/quotations/${code}$`), mark)).toHaveLength(1);
  });

  test("I10 @gap mất response của POST (server đã lưu): Thử lại không được sinh nháp trùng (T19 3)", async ({ page, browser }) => {
    const before = await draftCodes(page);
    await openNewDraft(page);
    await fillLine(page, 0, { name: `${RUN_TAG} I10` });
    let drop = true;
    await page.route(isCreate, async (route) => {
      if (route.request().method() === "POST" && drop) {
        drop = false;
        await route.fetch(); // server xử lý xong
        return route.abort("connectionreset"); // client không nhận được phản hồi
      }
      return route.continue();
    });
    await saveDraftButton(page).click();
    const retry = page.getByRole("button", { name: "Thử lại" }).first();
    await expect(retry).toBeVisible({ timeout: 30_000 });
    await retry.click();
    await expect(page.getByText(/Đã lưu nháp QUO-\d{6}-\d{3}-\d{2}\./).first()).toBeVisible({ timeout: 30_000 });
    const added = [...(await draftCodes(page))].filter((c) => !before.has(c));
    // Dọn mọi nháp sinh ra, kể cả bản trùng.
    try {
      expect(added, "chỉ được có 1 nháp mới").toHaveLength(1);
    } finally {
      await cleanupDrafts(browser, added);
    }
  });
});
