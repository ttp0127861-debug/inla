import {
  test,
  expect,
  useSitCustomer,
  ensureSitCustomer,
  uiReadyLine,
  createDraftFor,
  submitViaApi,
  expectStillDraft,
} from "../../lib/sale-submit.ts";
import { apiCall, pageAs } from "../../lib/fixtures.ts";
import { RUN_TAG } from "../../lib/app.ts";

/**
 * SS-E. Validation backend khi submit (API). Mỗi case tạo một nháp thiếu/sai đúng một thứ, rồi POST /submit:
 * kỳ vọng 400 và báo giá vẫn là nháp (không task, revision, snapshot). Không submit được thì không tốn dữ liệu cần dọn ngoài nháp.
 * Nháp không hợp lệ ở bước lưu (POST 400) cũng được coi là đã chặn, vì người dùng không thể gửi nó.
 */
const sit = useSitCustomer();

type Case = { id: string; why: string; line: Record<string, unknown>; extraLines?: Record<string, unknown>[] };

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
  { id: "inner-partial", why: "lọt lòng thiếu 1 chiều (chặn từ bước lưu nháp)", line: { innerHeightMm: BLANK } },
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
  { id: "band-no-color", why: "không in màu nhưng có band", line: { printColorCount: 0, inkCoverageBand: "le_30" } },
  { id: "colors-range", why: "số màu 8 (ngoài 0–7)", line: { printColorCount: 8 } },
  { id: "moisture", why: "thiếu chống thấm", line: { moistureResistance: BLANK } },
  { id: "moisture-no-tc", why: "có chống thấm nhưng thiếu TC", line: { moistureResistance: "Chống thấm mặt ngoài", moistureResistanceTc: BLANK } },
  { id: "lamination", why: "thiếu cán màng", line: { laminationKind: BLANK } },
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
      if (res.status === 400) return; // chặn ngay ở bước lưu nháp
      expect(res.status, `POST /quotations ${JSON.stringify(res.json)}`).toBe(201);
      const code = (res.json as { quotation: { code: string } }).quotation.code;
      tracked.push(code);
      const sub = await submitViaApi(page, code);
      expect(sub.status, `submit ${JSON.stringify(sub.json)}`).toBe(400);
      expect(JSON.stringify(sub.json)).toContain("VALIDATION_ERROR");
      await expectStillDraft(page, code);
    });
  }

  test("SS-E zero-lines: nháp không có dòng nào → 400, nháp nguyên vẹn", async ({ page, tracked }) => {
    const res = await apiCall(page, "POST", "/quotations", { customerId: sit().id, contactId: sit().primaryContactId, lineItems: [] });
    if (res.status === 400) return;
    expect(res.status).toBe(201);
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

  test("SS-E contact-inactive: liên hệ phụ đã chọn bị khóa → 400, nháp nguyên vẹn", async ({ page, browser, tracked }) => {
    const code = await createDraftFor(page, sit(), [uiReadyLine(1, `${RUN_TAG} E-contact`)], sit().secondContactId);
    tracked.push(code);
    const admin = await pageAs(browser, "admin");
    try {
      expect((await apiCall(admin.page, "POST", `/customers/${sit().code}/contacts/${sit().secondContactId}/deactivate`, {})).status).toBe(200);
      const sub = await submitViaApi(page, code);
      expect(sub.status, JSON.stringify(sub.json)).toBe(400);
    } finally {
      await admin.close();
    }
    await expectStillDraft(page, code);
  });

  test("SS-E no-primary: khách mất liên hệ chính (đã khóa) → 400, nháp nguyên vẹn", async ({ page, browser, tracked }) => {
    const code = await createDraftFor(page, sit(), [uiReadyLine(1, `${RUN_TAG} E-primary`)], sit().secondContactId);
    tracked.push(code);
    const admin = await pageAs(browser, "admin");
    try {
      expect((await apiCall(admin.page, "POST", `/customers/${sit().code}/contacts/${sit().primaryContactId}/deactivate`, {})).status).toBe(200);
      const sub = await submitViaApi(page, code);
      expect(sub.status, JSON.stringify(sub.json)).toBe(400);
    } finally {
      await admin.close();
    }
    await expectStillDraft(page, code);
  });
});
