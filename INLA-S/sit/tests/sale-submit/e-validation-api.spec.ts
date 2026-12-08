import {
  test,
  expect,
  useSitCustomer,
  ensureSitCustomer,
  uiReadyLine,
  createDraftFor,
  submitViaApi,
  expectStillDraft,
  lineSalesOf,
  addTempContact,
  setPrimaryContact,
  deactivateContact,
  readDetail,
  expectSubmitted,
  ensureOtherSitCustomer,
  tryMoveContact,
  sitQuotationCodes,
} from "../../lib/sale-submit.ts";
import { apiCall } from "../../lib/fixtures.ts";
import { inPool, prepared, rolePage } from "../../lib/prepare.ts";
import { RUN_TAG } from "../../lib/app.ts";
import type { ContactListResponse } from "../../lib/api/index.ts";

/**
 * SS-E. Validation backend khi submit (API). Mỗi case tạo một nháp thiếu/sai đúng một thứ, rồi POST /submit:
 * kỳ vọng 400 và báo giá vẫn là nháp (không task, revision, snapshot). Không submit được thì không tốn dữ liệu cần dọn ngoài nháp.
 *
 * Rule lưu nháp: không rule giá trị nào chặn lưu (ngoại lệ duy nhất: khách + liên hệ). Mọi case thiếu field hoặc sai
 * giá trị (khoảng, độ dài, cặp cờ, sóng–lớp, kết cấu giấy, không có dòng…) phải lưu nháp 201 rồi mới bị chặn ở submit.
 *
 * Nháp của mọi case tạo song song (tối đa 8 cùng lúc) một lần trong beforeAll, kèm status của lần lưu; mỗi case chỉ còn
 * kiểm status lưu, submit và kiểm nháp nguyên vẹn, qua phiên API dùng lại của Sales.
 */
const sit = useSitCustomer();

type Case = {
  id: string;
  why: string;
  line: Record<string, unknown>;
  extraLines?: Record<string, unknown>[];
};

const BLANK = null;
const CASES: Case[] = [
  { id: "itemName", why: "thiếu tên SP (LIN-02)", line: { itemName: BLANK } },
  { id: "fluteType", why: "thiếu sóng (LIN-03)", line: { fluteType: BLANK } },
  { id: "layerCount", why: "thiếu số lớp (LIN-10)", line: { layerCount: BLANK } },
  { id: "flute-layer", why: "sóng BT không khớp 3 lớp (trigger DB, phải ra 4xx chứ không 500)", line: { layerCount: 3, fluteType: "BT" } },
  { id: "quantity", why: "thiếu số lượng (LIN-08)", line: { quantity: BLANK } },
  { id: "quantity-zero", why: "số lượng 0", line: { quantity: 0 } },
  { id: "outer-none", why: "không có phủ bì (lọt lòng đủ bộ cũng không thay được, giống form)", line: { outerLengthMm: BLANK, outerWidthMm: BLANK, outerHeightMm: BLANK } },
  { id: "outer-one", why: "phủ bì chỉ có 1 chiều", line: { outerWidthMm: BLANK, outerHeightMm: BLANK } },
  { id: "volume", why: "thiếu sản lượng và đơn vị sản lượng", line: { productionVolume: BLANK, productionVolumeUnit: BLANK } },
  { id: "volume-zero", why: "sản lượng 0", line: { productionVolume: 0 } },
  { id: "unitsPerBundle", why: "thiếu số thùng/bó", line: { unitsPerBundle: BLANK } },
  { id: "bundlesPerPallet", why: "chất pallet nhưng thiếu số bó/pallet", line: { palletStackStrapped: true, bundlesPerPallet: BLANK } },
  { id: "outerCoatingSpec", why: "có lớp phủ ngoài nhưng thiếu TC lớp phủ ngoài", line: { outerCoatingSpec: BLANK } },
  { id: "boxCategory", why: "thiếu loại thùng", line: { boxCategory: BLANK } },
  { id: "boxStyle", why: "thiếu kiểu dáng thùng", line: { boxStyle: BLANK } },
  { id: "paper", why: "thiếu kết cấu giấy lớp 2", line: { paperStructure2: BLANK } },
  { id: "weight", why: "thiếu trọng lượng", line: { productWeightG: BLANK } },
  { id: "weight-zero", why: "trọng lượng 0", line: { productWeightG: 0 } },
  { id: "burst-blank", why: "thiếu độ bục", line: { burstWithDriverNote: BLANK } },
  { id: "burst-text", why: "độ bục không phải số", line: { burstWithDriverNote: "abc" } },
  { id: "compression-blank", why: "thiếu độ nén", line: { compressionStrengthNote: BLANK } },
  { id: "compression-text", why: "độ nén không phải số", line: { compressionStrengthNote: "xyz" } },
  { id: "colors-no-band", why: "có màu in nhưng thiếu band phủ mực", line: { printColorCount: 3, inkCoverageBand: BLANK } },
  { id: "moisture-no-tc", why: "có chống thấm nhưng thiếu TC", line: { moistureResistance: "Chống thấm mặt ngoài", moistureResistanceTc: BLANK } },
  { id: "lamination-no-spec", why: "có cán màng nhưng thiếu spec", line: { laminationKind: "Cán màng mặt ngoài", laminationSpec: BLANK } },
  { id: "outerCoating", why: "thiếu lớp phủ ngoài", line: { outerCoating: BLANK } },
  { id: "delivery", why: "thiếu địa điểm giao (LIN-14)", line: { deliveryLocation: BLANK } },
  { id: "pallet-both", why: "chất pallet cột đai và không cột đai cùng true", line: { palletStackStrapped: true, palletStackUnstrapped: true } },
  { id: "second-line", why: "dòng 2 thiếu tên SP (dòng 1 hợp lệ)", line: {}, extraLines: [uiReadyLine(2, "x", { itemName: BLANK })] },
];

const MULTI_NAME = `${RUN_TAG} E-multi ${"z".repeat(600)}`;
/** Dòng của từng nháp dựng sẵn (khóa = id case). */
const DRAFTS: Record<string, Record<string, unknown>[]> = {
  ...Object.fromEntries(CASES.map((c) => [c.id, [uiReadyLine(1, `${RUN_TAG} E-${c.id}`, c.line), ...(c.extraLines ?? [])]])),
  "zero-lines": [],
  ok: [uiReadyLine(1, `${RUN_TAG} E-ok`)],
  none: [uiReadyLine(1, `${RUN_TAG} E-none`, { moistureResistance: BLANK, moistureResistanceTc: BLANK, laminationKind: BLANK, laminationSpec: BLANK })],
  band: [uiReadyLine(1, `${RUN_TAG} E-band`, { printColorCount: 0, inkCoverageBand: "le_30" })],
  inner: [uiReadyLine(1, `${RUN_TAG} E-inner`, { innerHeightMm: BLANK })],
  colors: [uiReadyLine(1, `${RUN_TAG} E-colors`, { printColorCount: 8 })],
  multi: [
    uiReadyLine(1, MULTI_NAME, {
      quantity: 0,
      printColorCount: 8,
      palletStackStrapped: true,
      palletStackUnstrapped: true,
      outerWidthMm: BLANK,
      outerHeightMm: BLANK,
    }),
  ],
};

type Saved = { status: number; json: unknown; code: string };
const saved = prepared(async (browser, codes) => {
  const sales = await rolePage(browser, "sales");
  const rows = await inPool(Object.entries(DRAFTS), 8, async ([key, lineItems]) => {
    const res = await apiCall(sales, "POST", "/quotations", { customerId: sit().id, contactId: sit().primaryContactId, lineItems });
    const code = (res.json as { quotation?: { code?: string } } | null)?.quotation?.code ?? "";
    if (code) codes.push(code);
    return [key, { ...res, code }] as const;
  });
  return Object.fromEntries(rows) as Record<string, Saved>;
});

/** Nháp dựng sẵn của case `key`: lưu phải 201. */
function draftOf(key: string): string {
  const s = saved()[key]!;
  expect(s.status, `lưu nháp không kiểm nghiệp vụ: POST /quotations ${JSON.stringify(s.json)}`).toBe(201);
  return s.code;
}

test.describe("SS-E. Validation backend khi submit", () => {
  for (const c of CASES) {
    test(`SS-E ${c.id}: ${c.why} → 400, nháp nguyên vẹn`, async ({ browser }) => {
      const page = await rolePage(browser, "sales");
      const code = draftOf(c.id);
      const sub = await submitViaApi(page, code);
      expect(sub.status, `submit ${JSON.stringify(sub.json)}`).toBe(400);
      expect(JSON.stringify(sub.json)).toContain("VALIDATION_ERROR");
      await expectStillDraft(page, code);
    });
  }

  test("SS-E zero-lines: nháp không có dòng nào lưu được (201), submit → 400, nháp nguyên vẹn", async ({ browser }) => {
    const page = await rolePage(browser, "sales");
    const code = draftOf("zero-lines");
    const sub = await submitViaApi(page, code);
    expect(sub.status).toBe(400);
    await expectStillDraft(page, code);
  });

  test("SS-E baseline: dòng hợp lệ (không thiếu gì) gửi được 200", async ({ browser }) => {
    const sub = await submitViaApi(await rolePage(browser, "sales"), draftOf("ok"));
    expect(sub.status, `submit ${JSON.stringify(sub.json)}`).toBe(200);
  });

  // Chống thấm / cán màng để trống nghĩa là «Không chống thấm» / «Không cán màng» (frontend hiển thị và gửi đúng nghĩa đó),
  // nên không phải thiếu dữ liệu: submit phải nhận, không đòi TC/spec.
  test("SS-E moisture-lamination-blank: chống thấm và cán màng để trống (= «Không») gửi được 200", async ({ browser }) => {
    const sub = await submitViaApi(await rolePage(browser, "sales"), draftOf("none"));
    expect(sub.status, `submit ${JSON.stringify(sub.json)}`).toBe(200);
  });

  // 0 màu in thì band phủ mực không có nghĩa: submit bỏ qua band, không chặn.
  test("SS-E band-no-color: 0 màu in nhưng có band phủ mực → band bị bỏ qua, gửi được 200", async ({ browser }) => {
    const sub = await submitViaApi(await rolePage(browser, "sales"), draftOf("band"));
    expect(sub.status, `submit ${JSON.stringify(sub.json)}`).toBe(200);
  });

  // Lọt lòng không bắt buộc ở cả lưu nháp lẫn submit (QUO-02: «nhập ô nào cũng được, không đòi đủ cụm»; catalog submit
  // không kiểm lọt lòng). Thiếu 1 chiều lọt lòng không được làm hỏng lưu nháp hay chặn gửi.
  test("SS-E inner-partial: lọt lòng thiếu 1 chiều vẫn lưu nháp 201 và gửi được 200", async ({ browser }) => {
    const sub = await submitViaApi(await rolePage(browser, "sales"), draftOf("inner"));
    expect(sub.status, `submit ${JSON.stringify(sub.json)}`).toBe(200);
  });
});

/** Nháp không có rule giá trị nào chặn lưu (ngoại lệ: khách + liên hệ): sai giá trị vẫn lưu 201, submit mới 400. */
test.describe("SS-E. Giá trị sai khi lưu nháp", () => {
  test("SS-E colors-range: số màu 8 (ngoài 0–7) → lưu nháp 201, submit 400 nhắc printColorCount", async ({ browser }) => {
    const page = await rolePage(browser, "sales");
    const code = draftOf("colors");
    const sub = await submitViaApi(page, code);
    expect(sub.status, `submit ${JSON.stringify(sub.json)}`).toBe(400);
    expect(JSON.stringify(sub.json)).toMatch(/printColorCount/);
    await expectStillDraft(page, code);
  });

  test("SS-E multi-invalid: nháp sai nhiều rule cùng lúc (SL 0, 8 màu, tên 600 ký tự, pallet hai cờ, phủ bì 1 chiều) → 201, submit 400, nháp nguyên vẹn", async ({ browser }) => {
    const page = await rolePage(browser, "sales");
    const code = draftOf("multi");
    // Tên + SL nằm ở dòng tóm tắt (landing); số màu + cờ pallet là field mở rộng, đọc ở …/line-items/1/sales.
    const kept = { summary: { itemName: MULTI_NAME, quantity: 0 }, sales: { printColorCount: 8, palletStackStrapped: true, palletStackUnstrapped: true } };
    expect((await readDetail(page, code)).lineItems[0]).toMatchObject(kept.summary);
    expect(await lineSalesOf(page, code, 1)).toMatchObject(kept.sales);
    const sub = await submitViaApi(page, code);
    expect(sub.status, `submit ${JSON.stringify(sub.json)}`).toBe(400);
    await expectStillDraft(page, code);
    expect((await readDetail(page, code)).lineItems[0]).toMatchObject(kept.summary);
    expect(await lineSalesOf(page, code, 1)).toMatchObject(kept.sales);
  });
});

/**
 * Khách và liên hệ phải còn hợp lệ lúc gửi. Mỗi case làm đổi khách SIT rồi đưa về trạng thái chuẩn (ensureSitCustomer),
 * nên chạy tuần tự. Nháp (và liên hệ tạm, khách thứ hai) dựng song song trong beforeAll, trước khi case nào làm đổi khách.
 */
test.describe("SS-E. Khách và liên hệ khi submit", () => {
  test.describe.configure({ mode: "serial" });
  const ready = prepared(async (browser, codes) => {
    const sales = await rolePage(browser, "sales");
    const admin = await rolePage(browser, "admin");
    const draftOn = async (name: string, contactId?: string) => {
      const code = await createDraftFor(sales, sit(), [uiReadyLine(1, `${RUN_TAG} ${name}`)], contactId);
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
  test.afterEach(async ({ browser }) => {
    await ensureSitCustomer(await rolePage(browser, "admin"));
  });

  test("SS-E customer-inactive: khách bị khóa sau khi lưu nháp → 400, nháp nguyên vẹn", async ({ browser }) => {
    const [page, admin] = [await rolePage(browser, "sales"), await rolePage(browser, "admin")];
    const code = ready().drafts.cust;
    expect((await apiCall(admin, "POST", `/customers/${sit().code}/deactivate`, {})).status).toBe(200);
    const sub = await submitViaApi(page, code);
    expect(sub.status, JSON.stringify(sub.json)).toBe(400);
    await expectStillDraft(page, code);
  });

  // Liên hệ đã khóa không mở lại được: dùng liên hệ tạm, không khóa hai liên hệ cố định của khách SIT.
  test("SS-E contact-inactive: liên hệ (tạm) đã chọn bị khóa → 400, nháp nguyên vẹn", async ({ browser }) => {
    const [page, admin] = [await rolePage(browser, "sales"), await rolePage(browser, "admin")];
    const code = ready().drafts.contact;
    await deactivateContact(admin, sit().code, ready().contactTemp);
    const sub = await submitViaApi(page, code);
    expect(sub.status, JSON.stringify(sub.json)).toBe(400);
    await expectStillDraft(page, code);
  });

  /*
   * Liên hệ thuộc khách khác (State Machine 7.1: «Contact được chọn phải … thuộc khách đó»). Backend chặn ở cả ba cửa:
   * tạo nháp, PUT nháp, và phía customer không cho chuyển liên hệ đang được nháp dùng (409). Vì vậy không có đường hợp lệ
   * nào để nháp trỏ tới liên hệ của khách khác lúc submit; ba case dưới chứng minh từng cửa.
   */
  test("SS-E contact-other-create: tạo nháp với liên hệ của khách khác → 400 VALIDATION_ERROR, không tạo nháp", async ({ browser }) => {
    const page = await rolePage(browser, "sales");
    const before = await sitQuotationCodes(page, ["draft"]);
    const res = await apiCall(page, "POST", "/quotations", {
      customerId: sit().id,
      contactId: ready().other.contactId,
      lineItems: [uiReadyLine(1, `${RUN_TAG} E-other-create`)],
    });
    expect(res.status, JSON.stringify(res.json)).toBe(400);
    expect((res.json as { error: { code: string; message: string } }).error).toMatchObject({
      code: "VALIDATION_ERROR",
      message: expect.stringMatching(/contact not found for this customer/i),
    });
    expect([...(await sitQuotationCodes(page, ["draft"]))].filter((c) => !before.has(c)), "không có nháp mới").toEqual([]);
  });

  test("SS-E contact-other-put: PUT nháp đổi sang liên hệ của khách khác → 400, nháp giữ liên hệ cũ và gửi được", async ({ browser }) => {
    const page = await rolePage(browser, "sales");
    const name = `${RUN_TAG} E-other-put`;
    const code = ready().drafts.put;
    const put = await apiCall(page, "PUT", `/quotations/${code}`, {
      customerId: sit().id,
      contactId: ready().other.contactId,
      lineItems: [uiReadyLine(1, `${name} đổi`)],
    });
    expect(put.status, JSON.stringify(put.json)).toBe(400);
    expect((put.json as { error: { code: string } }).error.code).toBe("VALIDATION_ERROR");
    const d = await readDetail(page, code);
    expect(d.quotation.contactId, "nháp giữ liên hệ cũ").toBe(sit().primaryContactId);
    expect(d.lineItems.map((l) => l.itemName), "PUT bị từ chối không ghi dòng nào").toEqual([name]);
    const sub = await submitViaApi(page, code);
    expect(sub.status, JSON.stringify(sub.json)).toBe(200);
    await expectSubmitted(page, code);
  });

  test("SS-E contact-move-blocked: liên hệ đang được nháp dùng không chuyển được sang khách khác (409), nháp vẫn gửi được", async ({ browser }) => {
    const [page, admin] = [await rolePage(browser, "sales"), await rolePage(browser, "admin")];
    const { moveTemp: temp, other } = ready();
    const code = ready().drafts.move;
    const move = await tryMoveContact(admin, sit().code, temp, other.id);
    expect(move.status, JSON.stringify(move.json)).toBe(409);
    expect(JSON.stringify(move.json)).toMatch(/draft quotation/i);
    const contacts = await apiCall(admin, "GET", `/customers/${sit().code}/contacts?pageSize=100`);
    expect((contacts.json as ContactListResponse).contacts.some((c) => c.id === temp), "liên hệ vẫn thuộc khách SIT").toBe(true);
    const sub = await submitViaApi(page, code);
    expect(sub.status, JSON.stringify(sub.json)).toBe(200);
    await expectSubmitted(page, code);
    // Báo giá đã chụp snapshot liên hệ: khóa liên hệ tạm để khách SIT không tích liên hệ đang hoạt động qua các lần chạy.
    await deactivateContact(admin, sit().code, temp);
  });

  // Liên hệ tạm làm chính (hạ liên hệ chính cố định), rồi khóa liên hệ tạm: khách không còn liên hệ chính.
  // afterEach (ensureSitCustomer) đặt lại «SIT Liên hệ chính» làm chính.
  test("SS-E no-primary: khách mất liên hệ chính (liên hệ chính tạm bị khóa) → 400, nháp nguyên vẹn", async ({ browser }) => {
    const [page, admin] = [await rolePage(browser, "sales"), await rolePage(browser, "admin")];
    const code = ready().drafts.primary;
    const temp = await addTempContact(admin, sit().code, `SIT tạm ${RUN_TAG} primary`);
    await setPrimaryContact(admin, sit().code, temp);
    await deactivateContact(admin, sit().code, temp);
    const sub = await submitViaApi(page, code);
    expect(sub.status, JSON.stringify(sub.json)).toBe(400);
    await expectStillDraft(page, code);
  });
});
