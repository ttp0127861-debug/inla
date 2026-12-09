import { test, expect, prepared, useSitCustomer } from "../../lib/test.ts";
import { apiCall, apiCallWithToken, apiNoAuth, session } from "../../lib/client.ts";
import { NON_SALES_ROLES } from "../../lib/accounts.ts";
import { createDraftFor, expectStillDraft, requireSales2, RUN_TAG, submittableLine, submitViaApi } from "../../lib/data.ts";

/**
 * SS-G. Ma trận quyền: 10 vai (sales chủ, sales2, 6 role khác, không token, token giả) × 5 endpoint ghi
 * × 3 trạng thái (nháp của chủ, nháp của Sales khác, báo giá đã gửi). Mã lỗi theo backend: `requireSales` chạy trước
 * nên role không phải SALES luôn 403; Sales không phải chủ thì 404; chủ thì theo trạng thái (409/400).
 * Chủ chỉ thử các thao tác BỊ TỪ CHỐI, không làm đổi hay xóa nháp. Ma trận UI (route bị chặn) ở bộ SIT.
 */
const sit = useSitCustomer();

type Endpoint = { name: string; method: string; path: (c: string) => string; body: (c: string) => unknown };
const ENDPOINTS: Endpoint[] = [
  { name: "submit", method: "POST", path: (c) => `/quotations/${c}/submit`, body: () => ({}) },
  { name: "resubmit/submit", method: "POST", path: (c) => `/quotations/${c}/resubmit/submit`, body: () => ({ resubmitReason: "SIT" }) },
  { name: "resubmit/prepare", method: "POST", path: (c) => `/quotations/${c}/resubmit/prepare`, body: () => ({}) },
  { name: "PUT", method: "PUT", path: (c) => `/quotations/${c}`, body: () => ({ customerId: sit().id, contactId: sit().primaryContactId, lineItems: [{ lineNumber: 1 }] }) },
  { name: "DELETE", method: "DELETE", path: (c) => `/quotations/${c}`, body: () => undefined },
];

let own = "";
let submitted = "";

const ready = prepared(async (codes) => {
  const sales = session("sales");
  [own, submitted] = await Promise.all([
    createDraftFor(sales, sit(), [submittableLine(1, `${RUN_TAG} G-own`)]),
    createDraftFor(sales, sit(), [submittableLine(1, `${RUN_TAG} G-sub`)]),
  ]);
  codes.push(own, submitted);
  expect((await submitViaApi(sales, submitted)).status).toBe(200);
});
test.beforeEach(() => ready());

test.describe("SS-G. Ma trận role: API", () => {
  for (const role of NON_SALES_ROLES) {
    for (const ep of ENDPOINTS) {
      for (const state of ["nháp của chủ", "báo giá đã gửi"] as const) {
        test(`SS-G ${role} ${ep.name} trên ${state} → 403`, async () => {
          const code = state === "nháp của chủ" ? own : submitted;
          const res = await apiCall(session(role), ep.method, ep.path(code), ep.body(code));
          expect(res.status, JSON.stringify(res.json)).toBe(403);
        });
      }
    }
  }

  for (const ep of ENDPOINTS) {
    test(`SS-G sales2 ${ep.name} trên nháp và báo giá của sales → 404`, async () => {
      requireSales2();
      const other = session("sales2");
      for (const code of [own, submitted]) {
        const res = await apiCall(other, ep.method, ep.path(code), ep.body(code));
        expect(res.status, `${code} ${JSON.stringify(res.json)}`).toBe(404);
      }
    });
  }

  test("SS-G không token → 401 trên cả 5 endpoint, mọi trạng thái", async () => {
    for (const ep of ENDPOINTS) {
      for (const code of [own, submitted]) {
        expect(await apiNoAuth(ep.method, ep.path(code), ep.body(code)), `${ep.name} ${code}`).toBe(401);
      }
    }
  });

  test("SS-G token giả → 401 trên cả 5 endpoint", async () => {
    for (const ep of ENDPOINTS) {
      const res = await apiCallWithToken("not-a-real-token", ep.method, ep.path(own), ep.body(own));
      expect(res.status, ep.name).toBe(401);
    }
  });

  test("SS-G sales chủ trên báo giá đã gửi: submit 409, PUT 409, DELETE 409, resubmit/prepare và resubmit/submit bị từ chối", async () => {
    const api = session("sales");
    expect((await apiCall(api, "POST", `/quotations/${submitted}/submit`, {})).status).toBe(409);
    expect((await apiCall(api, "PUT", `/quotations/${submitted}`, ENDPOINTS[3]!.body(submitted))).status).toBe(409);
    expect((await apiCall(api, "DELETE", `/quotations/${submitted}`)).status).toBe(409);
    expect([400, 409]).toContain((await apiCall(api, "POST", `/quotations/${submitted}/resubmit/prepare`, {})).status);
    expect([400, 409]).toContain((await apiCall(api, "POST", `/quotations/${submitted}/resubmit/submit`, { resubmitReason: "SIT" })).status);
  });

  test("SS-G sales chủ trên nháp NEW: resubmit/submit → 400 (nháp chỉ được submit, không re-submit); resubmit/prepare bị từ chối; nháp nguyên vẹn", async () => {
    const api = session("sales");
    const sub = await apiCall(api, "POST", `/quotations/${own}/resubmit/submit`, { resubmitReason: "SIT" });
    expect(sub.status, JSON.stringify(sub.json)).toBe(400);
    expect([400, 409]).toContain((await apiCall(api, "POST", `/quotations/${own}/resubmit/prepare`, {})).status);
    await expectStillDraft(api, own);
  });
});
