import { test, expect, prepared, useSitCustomer } from "../../lib/test.ts";
import { apiCall, session } from "../../lib/client.ts";
import { hasAccount } from "../../lib/accounts.ts";
import {
  addSalesRelation,
  createDraftFor,
  ensureSitCustomer,
  expectStillDraft,
  expectSubmitted,
  removeSalesRelation,
  requireSales2,
  RUN_TAG,
  salesEmail,
  submittableLine,
  submitViaApi,
} from "../../lib/data.ts";

/**
 * SS-F. Quan hệ Sales–khách phải còn hiệu lực lúc tạo, lưu nháp và gửi. Mất quan hệ → 400 `CUSTOMER_NOT_ASSIGNED`.
 * Trường hợp: Sales lưu nháp cho khách X, ADMIN gỡ quan hệ, Sales gửi. Case UI (toast trên form, SS-F5) ở bộ SIT.
 *
 * Không dùng mode serial: mỗi case tự dùng nháp riêng và `afterEach` trả quan hệ về chuẩn, nên các case độc lập.
 * Một case fail không được làm các case sau bị bỏ qua. Config chạy 1 worker và không fullyParallel, nên các case
 * vẫn chạy lần lượt theo thứ tự trong file và không giành nhau quan hệ của khách SIT.
 *
 * Nháp của các case dựng song song một lần trong beforeAll (lúc quan hệ còn chuẩn); gọi API qua phiên dùng lại theo role.
 */
const sit = useSitCustomer();
const draft = prepared(async (codes) => {
  const sales = session("sales");
  const keys = ["F1", "F2", "F2b", "F3", "F4"] as const;
  const made = await Promise.all(
    keys.map(async (key) => {
      const code = await createDraftFor(sales, sit(), [submittableLine(1, `${RUN_TAG} ${key}`)]);
      codes.push(code);
      return [key, code] as const;
    }),
  );
  return Object.fromEntries(made) as Record<(typeof keys)[number], string>;
});
const removeOwnRelation = async () => removeSalesRelation(session("admin"), sit().code, salesEmail("sales"));

test.afterEach(async () => {
  const admin = session("admin");
  if (hasAccount("sales2")) {
    const res = await apiCall(admin, "POST", `/customers/${sit().code}/sales/${encodeURIComponent(salesEmail("sales2"))}/remove`, {});
    if (![200, 404, 409].includes(res.status)) console.warn(`Không gỡ được quan hệ sales2: ${res.status}`);
  }
  await ensureSitCustomer(admin); // trả quan hệ của sales và trạng thái chuẩn
});

test.describe("SS-F. Quan hệ Sales–khách", () => {
  test("SS-F1 quan hệ còn hiệu lực: gửi được", async () => {
    const api = session("sales");
    const code = draft().F1;
    expect((await submitViaApi(api, code)).status).toBe(200);
    await expectSubmitted(api, code);
  });

  test("SS-F2 quan hệ bị gỡ sau khi lưu nháp: submit 400 CUSTOMER_NOT_ASSIGNED, nháp nguyên vẹn", async () => {
    const api = session("sales");
    const code = draft().F2;
    await removeOwnRelation();
    const sub = await submitViaApi(api, code);
    expect(sub.status, `submit ${JSON.stringify(sub.json)}`).toBe(400);
    expect((sub.json as { error: { code: string; message: string } }).error).toMatchObject({
      code: "CUSTOMER_NOT_ASSIGNED",
      message: expect.stringMatching(/not assigned to you/i),
    });
    await expectStillDraft(api, code);
  });

  test("SS-F2b quan hệ bị gỡ: PUT nháp cũng bị chặn 400 CUSTOMER_NOT_ASSIGNED", async () => {
    const api = session("sales");
    const code = draft().F2b;
    await removeOwnRelation();
    const put = await apiCall(api, "PUT", `/quotations/${code}`, {
      customerId: sit().id,
      contactId: sit().primaryContactId,
      lineItems: [submittableLine(1, `${RUN_TAG} F2b đổi`)],
    });
    expect(put.status, `PUT ${JSON.stringify(put.json)}`).toBe(400);
    expect((put.json as { error: { code: string } }).error.code).toBe("CUSTOMER_NOT_ASSIGNED");
  });

  test("SS-F2c tạo nháp mới cho khách đã gỡ quan hệ: 400, không tạo nháp", async () => {
    const api = session("sales");
    await removeOwnRelation();
    const res = await apiCall(api, "POST", "/quotations", { customerId: sit().id, contactId: sit().primaryContactId, lineItems: [submittableLine(1, `${RUN_TAG} F2c`)] });
    expect(res.status, JSON.stringify(res.json)).toBe(400);
  });

  test("SS-F3 gỡ rồi gán lại quan hệ: gửi được", async () => {
    const api = session("sales");
    const code = draft().F3;
    const admin = session("admin");
    await removeSalesRelation(admin, sit().code, salesEmail("sales"));
    await addSalesRelation(admin, sit().code, salesEmail("sales"));
    expect((await submitViaApi(api, code)).status).toBe(200);
  });

  test("SS-F4 quan hệ chuyển sang sales2: sales bị chặn 400; sales2 không gửi được nháp của sales (404)", async () => {
    const api = session("sales");
    requireSales2();
    const code = draft().F4;
    const admin = session("admin");
    await removeSalesRelation(admin, sit().code, salesEmail("sales"));
    await addSalesRelation(admin, sit().code, salesEmail("sales2"));
    expect((await submitViaApi(session("sales2"), code)).status, "sales2 không phải chủ nháp").toBe(404);
    const sub = await submitViaApi(api, code);
    expect(sub.status, `sales submit ${JSON.stringify(sub.json)}`).toBe(400);
    expect((sub.json as { error: { code: string } }).error.code).toBe("CUSTOMER_NOT_ASSIGNED");
    await expectStillDraft(api, code);
  });
});
