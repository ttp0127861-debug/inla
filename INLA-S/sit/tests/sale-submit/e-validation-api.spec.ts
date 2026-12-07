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
import { apiCall, pageAs } from "../../lib/fixtures.ts";
import { RUN_TAG } from "../../lib/app.ts";
import type { ContactListResponse } from "../../lib/api/index.ts";

/**
 * SS-E. Validation backend khi submit (API). Mỗi case tạo một nháp thiếu/sai đúng một thứ, rồi POST /submit:
 * kỳ vọng 400 và báo giá vẫn là nháp (không task, revision, snapshot). Không submit được thì không tốn dữ liệu cần dọn ngoài nháp.
 *
 * Rule lưu nháp: không rule giá trị nào chặn lưu (ngoại lệ duy nhất: khách + liên hệ). Mọi case thiếu field hoặc sai
 * giá trị (khoảng, độ dài, cặp cờ, sóng–lớp, kết cấu giấy, không có dòng…) phải lưu nháp 201 rồi mới bị chặn ở submit.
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

test.describe("SS-E. Validation backend khi submit", () => {
  for (const c of CASES) {
    test(`SS-E ${c.id}: ${c.why} → 400, nháp nguyên vẹn`, async ({ page, tracked }) => {
      const lines = [uiReadyLine(1, `${RUN_TAG} E-${c.id}`, c.line), ...(c.extraLines ?? [])];
      const res = await apiCall(page, "POST", "/quotations", { customerId: sit().id, contactId: sit().primaryContactId, lineItems: lines });
      expect(res.status, `lưu nháp không kiểm nghiệp vụ: POST /quotations ${JSON.stringify(res.json)}`).toBe(201);
      const code = (res.json as { quotation: { code: string } }).quotation.code;
      tracked.push(code);
      const sub = await submitViaApi(page, code);
      expect(sub.status, `submit ${JSON.stringify(sub.json)}`).toBe(400);
      expect(JSON.stringify(sub.json)).toContain("VALIDATION_ERROR");
      await expectStillDraft(page, code);
    });
  }

  test("SS-E zero-lines: nháp không có dòng nào lưu được (201), submit → 400, nháp nguyên vẹn", async ({ page, tracked }) => {
    const res = await apiCall(page, "POST", "/quotations", { customerId: sit().id, contactId: sit().primaryContactId, lineItems: [] });
    expect(res.status, `lưu nháp không đòi có dòng: ${JSON.stringify(res.json)}`).toBe(201);
    const code = (res.json as { quotation: { code: string } }).quotation.code;
    tracked.push(code);
    const sub = await submitViaApi(page, code);
    expect(sub.status).toBe(400);
    await expectStillDraft(page, code);
  });

  test("SS-E baseline: dòng hợp lệ (không thiếu gì) gửi được 200", async ({ page, tracked }) => {
    const code = await createDraftFor(page, sit(), [uiReadyLine(1, `${RUN_TAG} E-ok`)]);
    tracked.push(code);
    const sub = await submitViaApi(page, code);
    expect(sub.status, `submit ${JSON.stringify(sub.json)}`).toBe(200);
  });

  // Chống thấm / cán màng để trống nghĩa là «Không chống thấm» / «Không cán màng» (frontend hiển thị và gửi đúng nghĩa đó),
  // nên không phải thiếu dữ liệu: submit phải nhận, không đòi TC/spec.
  test("SS-E moisture-lamination-blank: chống thấm và cán màng để trống (= «Không») gửi được 200", async ({ page, tracked }) => {
    const code = await createDraftFor(page, sit(), [
      uiReadyLine(1, `${RUN_TAG} E-none`, { moistureResistance: BLANK, moistureResistanceTc: BLANK, laminationKind: BLANK, laminationSpec: BLANK }),
    ]);
    tracked.push(code);
    const sub = await submitViaApi(page, code);
    expect(sub.status, `submit ${JSON.stringify(sub.json)}`).toBe(200);
  });

  // 0 màu in thì band phủ mực không có nghĩa: submit bỏ qua band, không chặn.
  test("SS-E band-no-color: 0 màu in nhưng có band phủ mực → band bị bỏ qua, gửi được 200", async ({ page, tracked }) => {
    const code = await createDraftFor(page, sit(), [uiReadyLine(1, `${RUN_TAG} E-band`, { printColorCount: 0, inkCoverageBand: "le_30" })]);
    tracked.push(code);
    const sub = await submitViaApi(page, code);
    expect(sub.status, `submit ${JSON.stringify(sub.json)}`).toBe(200);
  });

  // Lọt lòng không bắt buộc ở cả lưu nháp lẫn submit (QUO-02: «nhập ô nào cũng được, không đòi đủ cụm»; catalog submit
  // không kiểm lọt lòng). Thiếu 1 chiều lọt lòng không được làm hỏng lưu nháp hay chặn gửi.
  test("SS-E inner-partial: lọt lòng thiếu 1 chiều vẫn lưu nháp 201 và gửi được 200", async ({ page, tracked }) => {
    const code = await createDraftFor(page, sit(), [uiReadyLine(1, `${RUN_TAG} E-inner`, { innerHeightMm: BLANK })]);
    tracked.push(code);
    const sub = await submitViaApi(page, code);
    expect(sub.status, `submit ${JSON.stringify(sub.json)}`).toBe(200);
  });
});

/** Nháp không có rule giá trị nào chặn lưu (ngoại lệ: khách + liên hệ): sai giá trị vẫn lưu 201, submit mới 400. */
test.describe("SS-E. Giá trị sai khi lưu nháp", () => {
  test("SS-E colors-range: số màu 8 (ngoài 0–7) → lưu nháp 201, submit 400 nhắc printColorCount", async ({ page, tracked }) => {
    const code = await createDraftFor(page, sit(), [uiReadyLine(1, `${RUN_TAG} E-colors`, { printColorCount: 8 })]);
    tracked.push(code);
    const sub = await submitViaApi(page, code);
    expect(sub.status, `submit ${JSON.stringify(sub.json)}`).toBe(400);
    expect(JSON.stringify(sub.json)).toMatch(/printColorCount/);
    await expectStillDraft(page, code);
  });

  test("SS-E multi-invalid: nháp sai nhiều rule cùng lúc (SL 0, 8 màu, tên 600 ký tự, pallet hai cờ, phủ bì 1 chiều) → 201, submit 400, nháp nguyên vẹn", async ({ page, tracked }) => {
    const name = `${RUN_TAG} E-multi ${"z".repeat(600)}`;
    const code = await createDraftFor(page, sit(), [
      uiReadyLine(1, name, {
        quantity: 0,
        printColorCount: 8,
        palletStackStrapped: true,
        palletStackUnstrapped: true,
        outerWidthMm: BLANK,
        outerHeightMm: BLANK,
      }),
    ]);
    tracked.push(code);
    // Tên + SL nằm ở dòng tóm tắt (landing); số màu + cờ pallet là field mở rộng, đọc ở …/line-items/1/sales.
    const saved = { summary: { itemName: name, quantity: 0 }, sales: { printColorCount: 8, palletStackStrapped: true, palletStackUnstrapped: true } };
    expect((await readDetail(page, code)).lineItems[0]).toMatchObject(saved.summary);
    expect(await lineSalesOf(page, code, 1)).toMatchObject(saved.sales);
    const sub = await submitViaApi(page, code);
    expect(sub.status, `submit ${JSON.stringify(sub.json)}`).toBe(400);
    await expectStillDraft(page, code);
    expect((await readDetail(page, code)).lineItems[0]).toMatchObject(saved.summary);
    expect(await lineSalesOf(page, code, 1)).toMatchObject(saved.sales);
  });
});

/**
 * Khách và liên hệ phải còn hợp lệ lúc gửi. Mỗi case làm đổi khách SIT rồi đưa về trạng thái chuẩn (ensureSitCustomer),
 * nên chạy tuần tự.
 */
test.describe("SS-E. Khách và liên hệ khi submit", () => {
  test.describe.configure({ mode: "serial" });
  test.afterEach(async ({ browser }) => {
    const admin = await pageAs(browser, "admin");
    try {
      await ensureSitCustomer(admin.page);
    } finally {
      await admin.close();
    }
  });

  test("SS-E customer-inactive: khách bị khóa sau khi lưu nháp → 400, nháp nguyên vẹn", async ({ page, browser, tracked }) => {
    const code = await createDraftFor(page, sit(), [uiReadyLine(1, `${RUN_TAG} E-cust`)]);
    tracked.push(code);
    const admin = await pageAs(browser, "admin");
    try {
      expect((await apiCall(admin.page, "POST", `/customers/${sit().code}/deactivate`, {})).status).toBe(200);
      const sub = await submitViaApi(page, code);
      expect(sub.status, JSON.stringify(sub.json)).toBe(400);
    } finally {
      await admin.close();
    }
    await expectStillDraft(page, code);
  });

  // Liên hệ đã khóa không mở lại được: dùng liên hệ tạm, không khóa hai liên hệ cố định của khách SIT.
  test("SS-E contact-inactive: liên hệ (tạm) đã chọn bị khóa → 400, nháp nguyên vẹn", async ({ page, browser, tracked }) => {
    const admin = await pageAs(browser, "admin");
    try {
      const temp = await addTempContact(admin.page, sit().code, `SIT tạm ${RUN_TAG} contact`);
      const code = await createDraftFor(page, sit(), [uiReadyLine(1, `${RUN_TAG} E-contact`)], temp);
      tracked.push(code);
      await deactivateContact(admin.page, sit().code, temp);
      const sub = await submitViaApi(page, code);
      expect(sub.status, JSON.stringify(sub.json)).toBe(400);
      await expectStillDraft(page, code);
    } finally {
      await admin.close();
    }
  });

  /*
   * Liên hệ thuộc khách khác (State Machine 7.1: «Contact được chọn phải … thuộc khách đó»). Backend chặn ở cả ba cửa:
   * tạo nháp, PUT nháp, và phía customer không cho chuyển liên hệ đang được nháp dùng (409). Vì vậy không có đường hợp lệ
   * nào để nháp trỏ tới liên hệ của khách khác lúc submit; ba case dưới chứng minh từng cửa.
   */
  test("SS-E contact-other-create: tạo nháp với liên hệ của khách khác → 400 VALIDATION_ERROR, không tạo nháp", async ({ page, browser }) => {
    const admin = await pageAs(browser, "admin");
    const other = await ensureOtherSitCustomer(admin.page).finally(() => admin.close());
    const before = await sitQuotationCodes(page, ["draft"]);
    const res = await apiCall(page, "POST", "/quotations", {
      customerId: sit().id,
      contactId: other.contactId,
      lineItems: [uiReadyLine(1, `${RUN_TAG} E-other-create`)],
    });
    expect(res.status, JSON.stringify(res.json)).toBe(400);
    expect((res.json as { error: { code: string; message: string } }).error).toMatchObject({
      code: "VALIDATION_ERROR",
      message: expect.stringMatching(/contact not found for this customer/i),
    });
    expect([...(await sitQuotationCodes(page, ["draft"]))].filter((c) => !before.has(c)), "không có nháp mới").toEqual([]);
  });

  test("SS-E contact-other-put: PUT nháp đổi sang liên hệ của khách khác → 400, nháp giữ liên hệ cũ và gửi được", async ({ page, browser, tracked }) => {
    const admin = await pageAs(browser, "admin");
    const other = await ensureOtherSitCustomer(admin.page).finally(() => admin.close());
    const name = `${RUN_TAG} E-other-put`;
    const code = await createDraftFor(page, sit(), [uiReadyLine(1, name)]);
    tracked.push(code);
    const put = await apiCall(page, "PUT", `/quotations/${code}`, {
      customerId: sit().id,
      contactId: other.contactId,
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

  test("SS-E contact-move-blocked: liên hệ đang được nháp dùng không chuyển được sang khách khác (409), nháp vẫn gửi được", async ({ page, browser, tracked }) => {
    const admin = await pageAs(browser, "admin");
    try {
      const other = await ensureOtherSitCustomer(admin.page);
      const temp = await addTempContact(admin.page, sit().code, `SIT tạm ${RUN_TAG} move`);
      const code = await createDraftFor(page, sit(), [uiReadyLine(1, `${RUN_TAG} E-move`)], temp);
      tracked.push(code);
      const move = await tryMoveContact(admin.page, sit().code, temp, other.id);
      expect(move.status, JSON.stringify(move.json)).toBe(409);
      expect(JSON.stringify(move.json)).toMatch(/draft quotation/i);
      const contacts = await apiCall(admin.page, "GET", `/customers/${sit().code}/contacts?pageSize=100`);
      expect((contacts.json as ContactListResponse).contacts.some((c) => c.id === temp), "liên hệ vẫn thuộc khách SIT").toBe(true);
      const sub = await submitViaApi(page, code);
      expect(sub.status, JSON.stringify(sub.json)).toBe(200);
      await expectSubmitted(page, code);
      // Báo giá đã chụp snapshot liên hệ: khóa liên hệ tạm để khách SIT không tích liên hệ đang hoạt động qua các lần chạy.
      await deactivateContact(admin.page, sit().code, temp);
    } finally {
      await admin.close();
    }
  });

  // Liên hệ tạm làm chính (hạ liên hệ chính cố định), rồi khóa liên hệ tạm: khách không còn liên hệ chính.
  // afterEach (ensureSitCustomer) đặt lại «SIT Liên hệ chính» làm chính.
  test("SS-E no-primary: khách mất liên hệ chính (liên hệ chính tạm bị khóa) → 400, nháp nguyên vẹn", async ({ page, browser, tracked }) => {
    const code = await createDraftFor(page, sit(), [uiReadyLine(1, `${RUN_TAG} E-primary`)], sit().secondContactId);
    tracked.push(code);
    const admin = await pageAs(browser, "admin");
    try {
      const temp = await addTempContact(admin.page, sit().code, `SIT tạm ${RUN_TAG} primary`);
      await setPrimaryContact(admin.page, sit().code, temp);
      await deactivateContact(admin.page, sit().code, temp);
      const sub = await submitViaApi(page, code);
      expect(sub.status, JSON.stringify(sub.json)).toBe(400);
    } finally {
      await admin.close();
    }
    await expectStillDraft(page, code);
  });
});
