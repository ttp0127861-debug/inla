import {
  test,
  expect,
  useSitCustomer,
  ensureSitCustomer,
  uiReadyLine,
  createDraftFor,
  submitViaApi,
  expectStillDraft,
  expectSubmitted,
  removeSalesRelation,
  addSalesRelation,
  requireSales2,
  salesEmail,
  pageAsSales2,
  openNewFormForSitCustomer,
  fillLineViaUi,
  validLineSpec,
  errorBanner,
} from "../../lib/sale-submit.ts";
import { apiCall, pageAs } from "../../lib/fixtures.ts";
import { hasAccount } from "../../lib/accounts.ts";
import { RUN_TAG, openEdit, saveDraftAndWait, submitButton } from "../../lib/app.ts";

/**
 * SS-F. Quan hệ Sales–khách phải còn hiệu lực lúc gửi (strict), như lúc tạo (`assertCustomerAndContactForSales`).
 * Trường hợp: Sales lưu nháp cho khách X, ADMIN gỡ quan hệ, Sales bấm «Lưu & xử lý».
 *
 * Các case mất quan hệ gắn @gap: backend submit hiện CHƯA kiểm quan hệ (chỉ khách/liên hệ active), nên các case này
 * đỏ cho tới khi sửa code. Chạy `--grep-invert @gap` để bỏ qua. Hậu quả nếu không sửa: nháp mất tham chiếu, không ai
 * mở được qua UI.
 */
test.describe.configure({ mode: "serial" });
const sit = useSitCustomer();

test.afterEach(async ({ browser }) => {
  const admin = await pageAs(browser, "admin");
  try {
    if (hasAccount("sales2")) {
      const res = await apiCall(admin.page, "POST", `/customers/${sit().code}/sales/${encodeURIComponent(salesEmail("sales2"))}/remove`, {});
      if (![200, 404, 409].includes(res.status)) console.warn(`Không gỡ được quan hệ sales2: ${res.status}`);
    }
    await ensureSitCustomer(admin.page); // trả quan hệ của sales và trạng thái chuẩn
  } finally {
    await admin.close();
  }
});

test.describe("SS-F. Quan hệ Sales–khách", () => {
  test("SS-F1 quan hệ còn hiệu lực: gửi được", async ({ page, tracked }) => {
    const code = await createDraftFor(page, sit(), [uiReadyLine(1, `${RUN_TAG} F1`)]);
    tracked.push(code);
    expect((await submitViaApi(page, code)).status).toBe(200);
    await expectSubmitted(page, code);
  });

  test("SS-F2 @gap quan hệ bị gỡ sau khi lưu nháp: submit 400 (cùng mã với lúc tạo), nháp nguyên vẹn", async ({ page, browser, tracked }) => {
    const code = await createDraftFor(page, sit(), [uiReadyLine(1, `${RUN_TAG} F2`)]);
    tracked.push(code);
    const admin = await pageAs(browser, "admin");
    try {
      await removeSalesRelation(admin.page, sit().code, salesEmail("sales"));
    } finally {
      await admin.close();
    }
    const sub = await submitViaApi(page, code);
    expect(sub.status, `submit ${JSON.stringify(sub.json)}`).toBe(400);
    expect(JSON.stringify(sub.json)).toMatch(/not assigned to you/i);
    await expectStillDraft(page, code);
  });

  test("SS-F2b @gap quan hệ bị gỡ: PUT nháp cũng bị chặn 400, nháp không đổi", async ({ page, browser, tracked }) => {
    const code = await createDraftFor(page, sit(), [uiReadyLine(1, `${RUN_TAG} F2b`)]);
    tracked.push(code);
    const admin = await pageAs(browser, "admin");
    try {
      await removeSalesRelation(admin.page, sit().code, salesEmail("sales"));
    } finally {
      await admin.close();
    }
    const put = await apiCall(page, "PUT", `/quotations/${code}`, {
      customerId: sit().id,
      contactId: sit().primaryContactId,
      lineItems: [uiReadyLine(1, `${RUN_TAG} F2b đổi`)],
    });
    expect(put.status, `PUT ${JSON.stringify(put.json)}`).toBe(400);
  });

  test("SS-F2c tạo nháp mới cho khách đã gỡ quan hệ: 400, không tạo nháp", async ({ page, browser }) => {
    const admin = await pageAs(browser, "admin");
    try {
      await removeSalesRelation(admin.page, sit().code, salesEmail("sales"));
    } finally {
      await admin.close();
    }
    const res = await apiCall(page, "POST", "/quotations", { customerId: sit().id, contactId: sit().primaryContactId, lineItems: [uiReadyLine(1, `${RUN_TAG} F2c`)] });
    expect(res.status, JSON.stringify(res.json)).toBe(400);
  });

  test("SS-F3 gỡ rồi gán lại quan hệ: gửi được", async ({ page, browser, tracked }) => {
    const code = await createDraftFor(page, sit(), [uiReadyLine(1, `${RUN_TAG} F3`)]);
    tracked.push(code);
    const admin = await pageAs(browser, "admin");
    try {
      await removeSalesRelation(admin.page, sit().code, salesEmail("sales"));
      await addSalesRelation(admin.page, sit().code, salesEmail("sales"));
    } finally {
      await admin.close();
    }
    expect((await submitViaApi(page, code)).status).toBe(200);
  });

  test("SS-F4 @gap quan hệ chuyển sang sales2: sales bị chặn 400; sales2 không gửi được nháp của sales (404)", async ({ page, browser, tracked }) => {
    requireSales2();
    const code = await createDraftFor(page, sit(), [uiReadyLine(1, `${RUN_TAG} F4`)]);
    tracked.push(code);
    const admin = await pageAs(browser, "admin");
    try {
      await removeSalesRelation(admin.page, sit().code, salesEmail("sales"));
      await addSalesRelation(admin.page, sit().code, salesEmail("sales2"));
    } finally {
      await admin.close();
    }
    const other = await pageAsSales2(browser);
    try {
      expect((await submitViaApi(other.page, code)).status, "sales2 không phải chủ nháp").toBe(404);
    } finally {
      await other.close();
    }
    const sub = await submitViaApi(page, code);
    expect(sub.status, `sales submit ${JSON.stringify(sub.json)}`).toBe(400);
    await expectStillDraft(page, code);
  });

  test("SS-F5 @gap UI: gỡ quan hệ khi form sửa đang mở, bấm «Lưu & xử lý» → banner lỗi, ở lại form, nháp còn nguyên", async ({ page, browser, tracked }) => {
    await openNewFormForSitCustomer(page);
    await fillLineViaUi(page, 0, validLineSpec(`${RUN_TAG} F5`));
    const code = await saveDraftAndWait(page);
    tracked.push(code);
    await openEdit(page, code);
    await expect(submitButton(page)).toBeEnabled();
    const admin = await pageAs(browser, "admin");
    try {
      await removeSalesRelation(admin.page, sit().code, salesEmail("sales"));
    } finally {
      await admin.close();
    }
    await submitButton(page).click();
    await expect(errorBanner(page)).toContainText(/not assigned to you|không thuộc|Customer not found/i, { timeout: 20_000 });
    await expect(page).toHaveURL(/\/edit$/);
    await expectStillDraft(page, code);
  });
});
