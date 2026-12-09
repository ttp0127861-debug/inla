import { test, expect, prepared, useSitCustomer } from "../../lib/test.ts";
import { apiCall, session } from "../../lib/client.ts";
import {
  addTempContact,
  createDraftFor,
  deactivateContact,
  ensureOtherSitCustomer,
  ensureSitCustomer,
  expectStillDraft,
  expectSubmitted,
  readDetail,
  RUN_TAG,
  setPrimaryContact,
  sitQuotationCodes,
  submittableLine,
  submitViaApi,
  tryMoveContact,
} from "../../lib/data.ts";
import type { ContactListResponse } from "../../lib/api/index.ts";

/**
 * SS-E. Validation khi submit. Luật theo giá trị dòng (thiếu field, khoảng, độ dài, cặp cờ, sóng–lớp, kết cấu giấy,
 * không có dòng, nhiều lỗi cùng lúc) đã chuyển sang unit test `backend/quotation/test/ss-e-submit-validation.test.js`
 * (giữ mã «SS-E <id>» trong tên test). File này chỉ giữ các case cần DB thật:
 * - Ngoại lệ validation cần DB thật: trigger DB sóng–lớp phải ra 4xx chứ không 500 (SS-E flute-layer).
 * - Ngoại lệ validation cần DB thật: khách/liên hệ phải còn hợp lệ lúc gửi (khóa, thuộc đúng khách, liên hệ chính,
 *   chặn chuyển liên hệ đang được nháp dùng), đọc dữ liệu khách/liên hệ thật.
 */
const sit = useSitCustomer();

// Ngoại lệ validation cần DB thật: trigger DB sóng–lớp (migration 043 + validator handler), kỳ vọng 400 chứ không 500.
test.describe("SS-E. Sóng không khớp số lớp (trigger DB)", () => {
  const draft = prepared(async (codes) => {
    const code = await createDraftFor(session("sales"), sit(), [submittableLine(1, `${RUN_TAG} E-flute-layer`, { layerCount: 3, fluteType: "BT" })]);
    codes.push(code);
    return code;
  });

  test("SS-E flute-layer: sóng BT không khớp 3 lớp → lưu nháp 201, submit 400 VALIDATION_ERROR (không 500), nháp nguyên vẹn", async () => {
    const api = session("sales");
    const code = draft();
    const sub = await submitViaApi(api, code);
    expect(sub.status, `submit ${JSON.stringify(sub.json)}`).toBe(400);
    expect(JSON.stringify(sub.json)).toContain("VALIDATION_ERROR");
    await expectStillDraft(api, code);
  });
});

/**
 * Khách và liên hệ phải còn hợp lệ lúc gửi. Mỗi case làm đổi khách SIT rồi đưa về trạng thái chuẩn (ensureSitCustomer),
 * nên chạy tuần tự. Nháp (và liên hệ tạm, khách thứ hai) dựng song song trong beforeAll, trước khi case nào làm đổi khách.
 */
test.describe("SS-E. Khách và liên hệ khi submit", () => {
  test.describe.configure({ mode: "serial" });
  const ready = prepared(async (codes) => {
    const sales = session("sales");
    const admin = session("admin");
    const draftOn = async (name: string, contactId?: string) => {
      const code = await createDraftFor(sales, sit(), [submittableLine(1, `${RUN_TAG} ${name}`)], contactId);
      codes.push(code);
      return code;
    };
    const [other, contactTemp, moveTemp] = await Promise.all([
      ensureOtherSitCustomer(admin),
      addTempContact(admin, sit().code, `SIT tạm ${RUN_TAG} contact`),
      addTempContact(admin, sit().code, `SIT tạm ${RUN_TAG} move`),
    ]);
    const [cust, contact, put, move, primary] = await Promise.all([
      draftOn("E-cust"),
      draftOn("E-contact", contactTemp),
      draftOn("E-other-put"),
      draftOn("E-move", moveTemp),
      draftOn("E-primary", sit().secondContactId),
    ]);
    return { other, contactTemp, moveTemp, drafts: { cust, contact, put, move, primary } };
  });
  test.afterEach(async () => {
    await ensureSitCustomer(session("admin"));
  });

  test("SS-E customer-inactive: khách bị khóa sau khi lưu nháp → 400, nháp nguyên vẹn", async () => {
    const [api, admin] = [session("sales"), session("admin")];
    const code = ready().drafts.cust;
    expect((await apiCall(admin, "POST", `/customers/${sit().code}/deactivate`, {})).status).toBe(200);
    const sub = await submitViaApi(api, code);
    expect(sub.status, JSON.stringify(sub.json)).toBe(400);
    await expectStillDraft(api, code);
  });

  // Liên hệ đã khóa không mở lại được: dùng liên hệ tạm, không khóa hai liên hệ cố định của khách SIT.
  test("SS-E contact-inactive: liên hệ (tạm) đã chọn bị khóa → 400, nháp nguyên vẹn", async () => {
    const [api, admin] = [session("sales"), session("admin")];
    const code = ready().drafts.contact;
    await deactivateContact(admin, sit().code, ready().contactTemp);
    const sub = await submitViaApi(api, code);
    expect(sub.status, JSON.stringify(sub.json)).toBe(400);
    await expectStillDraft(api, code);
  });

  /*
   * Liên hệ thuộc khách khác (State Machine 7.1: «Contact được chọn phải … thuộc khách đó»). Backend chặn ở cả ba cửa:
   * tạo nháp, PUT nháp, và phía customer không cho chuyển liên hệ đang được nháp dùng (409). Vì vậy không có đường hợp lệ
   * nào để nháp trỏ tới liên hệ của khách khác lúc submit; ba case dưới chứng minh từng cửa.
   */
  test("SS-E contact-other-create: tạo nháp với liên hệ của khách khác → 400 VALIDATION_ERROR, không tạo nháp", async () => {
    const api = session("sales");
    const before = await sitQuotationCodes(api, ["draft"]);
    const res = await apiCall(api, "POST", "/quotations", {
      customerId: sit().id,
      contactId: ready().other.contactId,
      lineItems: [submittableLine(1, `${RUN_TAG} E-other-create`)],
    });
    expect(res.status, JSON.stringify(res.json)).toBe(400);
    expect((res.json as { error: { code: string; message: string } }).error).toMatchObject({
      code: "VALIDATION_ERROR",
      message: expect.stringMatching(/contact not found for this customer/i),
    });
    expect([...(await sitQuotationCodes(api, ["draft"]))].filter((c) => !before.has(c)), "không có nháp mới").toEqual([]);
  });

  test("SS-E contact-other-put: PUT nháp đổi sang liên hệ của khách khác → 400, nháp giữ liên hệ cũ và gửi được", async () => {
    const api = session("sales");
    const name = `${RUN_TAG} E-other-put`;
    const code = ready().drafts.put;
    const put = await apiCall(api, "PUT", `/quotations/${code}`, {
      customerId: sit().id,
      contactId: ready().other.contactId,
      lineItems: [submittableLine(1, `${name} đổi`)],
    });
    expect(put.status, JSON.stringify(put.json)).toBe(400);
    expect((put.json as { error: { code: string } }).error.code).toBe("VALIDATION_ERROR");
    const d = await readDetail(api, code);
    expect(d.quotation.contactId, "nháp giữ liên hệ cũ").toBe(sit().primaryContactId);
    expect(d.lineItems.map((l) => l.itemName), "PUT bị từ chối không ghi dòng nào").toEqual([name]);
    const sub = await submitViaApi(api, code);
    expect(sub.status, JSON.stringify(sub.json)).toBe(200);
    await expectSubmitted(api, code);
  });

  test("SS-E contact-move-blocked: liên hệ đang được nháp dùng không chuyển được sang khách khác (409), nháp vẫn gửi được", async () => {
    const [api, admin] = [session("sales"), session("admin")];
    const { moveTemp: temp, other } = ready();
    const code = ready().drafts.move;
    const move = await tryMoveContact(admin, sit().code, temp, other.id);
    expect(move.status, JSON.stringify(move.json)).toBe(409);
    expect(JSON.stringify(move.json)).toMatch(/draft quotation/i);
    const contacts = await apiCall(admin, "GET", `/customers/${sit().code}/contacts?pageSize=100`);
    expect((contacts.json as ContactListResponse).contacts.some((c) => c.id === temp), "liên hệ vẫn thuộc khách SIT").toBe(true);
    const sub = await submitViaApi(api, code);
    expect(sub.status, JSON.stringify(sub.json)).toBe(200);
    await expectSubmitted(api, code);
    // Báo giá đã chụp snapshot liên hệ: khóa liên hệ tạm để khách SIT không tích liên hệ đang hoạt động qua các lần chạy.
    await deactivateContact(admin, sit().code, temp);
  });

  // Liên hệ tạm làm chính (hạ liên hệ chính cố định), rồi khóa liên hệ tạm: khách không còn liên hệ chính.
  // afterEach (ensureSitCustomer) đặt lại «SIT Liên hệ chính» làm chính.
  test("SS-E no-primary: khách mất liên hệ chính (liên hệ chính tạm bị khóa) → 400, nháp nguyên vẹn", async () => {
    const [api, admin] = [session("sales"), session("admin")];
    const code = ready().drafts.primary;
    const temp = await addTempContact(admin, sit().code, `SIT tạm ${RUN_TAG} primary`);
    await setPrimaryContact(admin, sit().code, temp);
    await deactivateContact(admin, sit().code, temp);
    const sub = await submitViaApi(api, code);
    expect(sub.status, JSON.stringify(sub.json)).toBe(400);
    await expectStillDraft(api, code);
  });
});
