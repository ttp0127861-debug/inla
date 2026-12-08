import type { Page } from "@playwright/test";
import {
  test,
  expect,
  apiCall,
  cleanupDrafts,
  objectStatus,
  pageAs,
  readLineSales,
  validDraftRefs,
  draftBody,
  ATTACHMENTS_BUCKET,
} from "../lib/fixtures.ts";
import { NON_SALES_ROLES, storageStatePath, type NonSalesRole } from "../lib/accounts.ts";
import { RUN_TAG, attachToOpenLine, expandLine, fillLine, openNewDraft, saveDraftAndWait } from "../lib/app.ts";
import { makeFile } from "../lib/files.ts";
import { rolePage } from "../lib/prepare.ts";

/**
 * G. Ma trận quyền trên một nháp của Sales: mọi role khác (ADMIN, DIRECTOR, QA, R&D, ACCOUNTING)
 * không tạo, sửa, xóa, gửi, xem được nháp; UI chặn màn tạo/sửa; nháp không bị đổi.
 *
 * Mã lỗi theo `backend/quotation`: hành động chỉ của SALES → 403 (`requireSales` chạy trước);
 * đọc nháp → 404 (nháp chỉ chủ thấy); ADMIN bị chặn mọi mutation workflow → 403.
 * Case API gom mọi role vào một test và gọi qua phiên dùng lại theo role; case UI mở phiên riêng cho từng role.
 */
test.describe.configure({ mode: "serial" });

const NAME = `${RUN_TAG} G`;
const FILE = "g1.png";

/** Màn xem nháp với role không thấy nháp: chuyển trang lỗi hoặc báo không tìm thấy, không lộ dữ liệu. */
async function expectDraftHidden(page: Page, code: string): Promise<void> {
  await page.goto(`/quotations/${code}`);
  await expect
    .poll(
      async () =>
        /\/shared\/(not-found|forbidden)/.test(page.url()) ||
        (await page.getByText(/Không tìm thấy|không tồn tại|không có quyền/i).count()) > 0,
      { timeout: 20_000, message: "màn xem nháp phải báo không tìm thấy hoặc không có quyền" },
    )
    .toBe(true);
  await expect(page.getByText(NAME)).toHaveCount(0);
  await expect(page.getByText(FILE)).toHaveCount(0);
}

test.describe("G. Quyền theo role trên nháp", () => {
  let code = "";
  let body: Record<string, unknown> = {};
  const leftovers: string[] = [];

  test.beforeAll(async ({ browser }) => {
    const context = await browser.newContext({ storageState: storageStatePath("sales") });
    const page = await context.newPage();
    await openNewDraft(page);
    await fillLine(page, 0, { name: NAME });
    await expandLine(page, 0);
    await attachToOpenLine(page, [makeFile(FILE)]);
    code = await saveDraftAndWait(page);
    leftovers.push(code);
    body = draftBody(await validDraftRefs(page), [{ lineNumber: 1, itemName: `${NAME} bị ghi đè` }]);
    await context.close();
  });

  test.afterAll(async ({ browser }) => {
    await cleanupDrafts(browser, leftovers);
  });

  for (const role of NON_SALES_ROLES) {
    test(`G-${role} @role UI: không vào được màn tạo/sửa nháp, không thấy nháp ở danh sách và màn xem`, async ({ browser }) => {
      const { page, close } = await pageAs(browser, role);
      try {
        await page.goto("/quotations/new");
        await expect(page).toHaveURL(/\/shared\/forbidden/);
        await expect(page.getByRole("button", { name: "Lưu nháp", exact: true })).toHaveCount(0);

        await page.goto(`/quotations/${code}/edit`);
        await expect(page).toHaveURL(/\/shared\/forbidden/);

        await page.goto("/quotations");
        await expect(page.getByRole("button", { name: "Lưu nháp", exact: true })).toHaveCount(0);
        await page.waitForLoadState("networkidle");
        await expect(page.getByRole("row").filter({ hasText: code })).toHaveCount(0);
        await expect(page.getByRole("button", { name: "Xóa nháp" })).toHaveCount(0);

        await expectDraftHidden(page, code);
      } finally {
        await close();
      }
    });
  }

  // Một test cho cả 6 role (gọi qua phiên dùng lại theo role); `expect.soft` ghi role + request để một lần chạy báo đủ.
  test("G-api @role mọi role khác: tạo/sửa/xóa/gửi nháp → 403; đọc nháp → 404", async ({ browser }) => {
    for (const role of NON_SALES_ROLES) {
      const page = await rolePage(browser, role);
      const isAdmin = role === "admin";
      const checks: [string, string, unknown, number][] = [
        ["POST", "/quotations", body, 403],
        ["PUT", `/quotations/${code}`, body, 403],
        ["DELETE", `/quotations/${code}`, undefined, 403],
        ["POST", `/quotations/${code}/submit`, {}, 403],
        ["POST", `/quotations/${code}/clone`, {}, 403],
        ["POST", `/quotations/${code}/resubmit/prepare`, {}, 403],
        ["GET", `/quotations/${code}`, undefined, 404],
        ["GET", `/quotations/${code}/line-items/1/sales`, undefined, 404],
        // ADMIN: hủy là quyền của ADMIN nhưng nháp không hiện với ADMIN → 404; role khác → 403.
        ["POST", `/quotations/${code}/cancel`, {}, isAdmin ? 404 : 403],
        // ADMIN chỉ đọc với mutation workflow → 403; role khác không thấy nháp → 404.
        ["POST", `/quotations/${code}/attachments/confirm`, { fileName: "x.png", mimeType: "image/png", size: 1, section: "sales", lineNumber: 1 }, isAdmin ? 403 : 404],
        ["DELETE", `/quotations/${code}/attachments/1`, undefined, isAdmin ? 403 : 404],
      ];
      for (const [method, path, payload, expected] of checks) {
        const res = await apiCall(page, method, path, payload);
        expect.soft(res.status, `${role} ${method} ${path}`).toBe(expected);
      }
    }
  });

  const ownMutations: Record<NonSalesRole, [string, string, unknown][]> = {
    admin: [],
    accounting: [],
    qa: [
      // QA chỉ còn một route ghi (PUT /qa, mọi dòng); body hợp lệ để case kiểm đúng việc chặn trên nháp.
      ["PUT", "/qa", { lineItems: [{ lineNumber: 1, includesQaDetail: false }] }],
      ["POST", "/tasks/qa_rnd_review/start", {}],
    ],
    rnd: [
      // R&D chỉ còn một route ghi (PUT /rnd, mọi dòng; route theo dòng đã bỏ ở 053).
      ["PUT", "/rnd", { lineItems: [{ lineNumber: 1, includesRndDetail: false }] }],
      ["POST", "/tasks/qa_rnd_review/start", {}],
    ],
    director: [
      ["POST", "/director/decision", { lines: [{ lineNumber: 1, decision: "approved" }] }],
      ["POST", "/tasks/director_review/start", {}],
    ],
    executor: [
      // EXECUTOR chỉ còn một route ghi (PUT /executor/consolidation, mọi dòng; route intake đã bỏ ở 054).
      ["PUT", "/executor/consolidation", { lineItems: [{ lineNumber: 1, includesExecutorDetail: false }] }],
      ["POST", "/tasks/executor_consolidation/start", {}],
    ],
  };

  test("G-own @role QA, R&D, DIRECTOR, EXECUTOR: API nghiệp vụ của chính role trên nháp → 4xx (nháp chưa gửi, không hiện)", async ({ browser }) => {
    for (const role of ["qa", "rnd", "director", "executor"] as const) {
      const page = await rolePage(browser, role);
      for (const [method, suffix, payload] of ownMutations[role]) {
        const res = await apiCall(page, method, `/quotations/${code}${suffix}`, payload);
        expect(res.status, `${role} ${method} ${suffix}`).toBeGreaterThanOrEqual(400);
        expect(res.status, `${role} ${method} ${suffix} không được lỗi 5xx`).toBeLessThan(500);
      }
    }
  });

  test(
    "G-s3 @role presign get/put/delete file của nháp bởi role khác → 404 (s3 hỏi quotation quyền với báo giá cha)",
    async ({ browser }) => {
      const key = `quotations/${code}/1/sales/${FILE}`;
      for (const role of NON_SALES_ROLES) {
        const page = await rolePage(browser, role);
        // Chỉ xin URL, không bao giờ gọi URL nhận được (tránh xóa/ghi đè file thật nếu lỗ hổng còn).
        for (const req of [
          { action: "get", bucket: ATTACHMENTS_BUCKET, objectKey: key },
          { action: "put", bucket: ATTACHMENTS_BUCKET, objectKey: key, contentType: "image/png", contentLength: 10 },
          { action: "delete", bucket: ATTACHMENTS_BUCKET, objectKey: key },
        ]) {
          const res = await apiCall(page, "POST", "/storage/presign", req);
          expect.soft(res.status, `${role} presign ${req.action}`).toBe(404);
        }
      }
    },
  );

  test("G-intact sau mọi thao tác của role khác, nháp của Sales không đổi (dòng, tên SP, file)", async ({ page }) => {
    const line = await readLineSales(page, code, 1);
    expect(line.status).toBe(200);
    expect(line.files).toEqual([FILE]);
    const detail = await apiCall(page, "GET", `/quotations/${code}`);
    expect(detail.status).toBe(200);
    expect(JSON.stringify(detail.json)).toContain(NAME);
    expect(JSON.stringify(detail.json)).not.toContain("bị ghi đè");
    expect(await objectStatus(page, `quotations/${code}/1/sales/${FILE}`)).toBe(200);
  });
});
