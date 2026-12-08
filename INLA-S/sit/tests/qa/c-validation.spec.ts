import { test, expect, useSitCustomer, cleanupAfterAll } from "../../lib/sale-submit.ts";
import { pageAs } from "../../lib/fixtures.ts";
import { RUN_TAG } from "../../lib/app.ts";
import { apiSession, inPool } from "../../lib/prepare.ts";
import { createQaQuotation, fullQa, keep, paperSet, putQa, readAllQa, saveQaOk } from "../../lib/qa.ts";
import type { QaLineItemInput, QuotationLineItemQa } from "../../lib/api/index.ts";

/**
 * QA-C. Validation của `PUT /quotations/{code}/qa` (luật `QaLineItemData` + tập dòng của `saveQuotationQa`):
 * mỗi case → 400 VALIDATION_ERROR và dữ liệu QA của mọi dòng không đổi (không ghi gì).
 * Một báo giá dùng chung cho cả file (case không ghi): dòng 1 = 3 lớp, dòng 2 = 7 lớp, đã lưu hợp lệ trước.
 */
const sit = useSitCustomer();
const shared: string[] = [];
cleanupAfterAll(shared);

const L1 = 3;
const L2 = 7;
let code = "";
let stored: QuotationLineItemQa[] = [];

test.beforeAll(async ({ browser }) => {
  test.setTimeout(300_000);
  code = await createQaQuotation(browser, sit(), shared, `${RUN_TAG} QA-C`, [L1, L2]);
  const qa = await pageAs(browser, "qa");
  try {
    await saveQaOk(qa.page, code, { lineItems: [fullQa(1, L1), fullQa(2, L2)] });
    stored = await readAllQa(qa.page, code, 2);
  } finally {
    await qa.close();
  }
});

/** Dòng 1 hợp lệ (tag C) sửa theo `patch`; dòng 2 giữ nguyên. */
const line1 = (patch: Record<string, unknown>) => ({ lineItems: [{ ...fullQa(1, L1, { tag: "C" }), ...patch }, keep(2)] });
/** Dòng 2 (7 lớp) hợp lệ sửa theo `patch`; dòng 1 giữ nguyên. */
const line2 = (patch: Record<string, unknown>) => ({ lineItems: [keep(1), { ...fullQa(2, L2, { tag: "C" }), ...patch }] });
const set3 = paperSet(L1);
const pad = (values: string[], length = 7) => [...values, ...Array(length - values.length).fill("")];

const CASES: [string, unknown][] = [
  // Bục, Nén
  ["thiếu Bục", line1({ runBurstStandard: undefined })],
  ["Bục toàn khoảng trắng", line1({ runBurstStandard: "   " })],
  ["thiếu Nén", line1({ runCompressionStandard: null })],
  ["Nén toàn khoảng trắng", line1({ runCompressionStandard: " \t " })],
  // Chống thấm + TC
  ["thiếu Chống thấm", line1({ runMoistureResistance: null })],
  ["Chống thấm ngoài 4 giá trị", line1({ runMoistureResistance: "Chống thấm 3 mặt" })],
  ["có chống thấm, thiếu TC", line1({ runMoistureResistanceTc: null })],
  ["TC không phải số", line1({ runMoistureResistanceTc: "abc" })],
  ["TC = 0", line1({ runMoistureResistanceTc: 0 })],
  ["TC âm", line1({ runMoistureResistanceTc: -5 })],
  ["Không chống thấm kèm TC khác null", line1({ runMoistureResistance: "Không chống thấm", runMoistureResistanceTc: 10 })],
  // Kết cấu giấy
  ["thiếu kết cấu giấy", line1({ runPaperStructures: undefined })],
  ["kết cấu giấy null", line1({ runPaperStructures: null })],
  ["kết cấu giấy rỗng []", line1({ runPaperStructures: [] })],
  ["6 kết cấu giấy", line1({ runPaperStructures: Array.from({ length: 6 }, () => set3) })],
  ["dòng 7 lớp chỉ nhập 6 lớp", line2({ runPaperStructures: [{ paperTypes: pad(paperSet(6).paperTypes), basisWeights: pad(paperSet(6).basisWeights) }] })],
  ["dòng 3 lớp có lớp 4", line1({ runPaperStructures: [{ paperTypes: [...set3.paperTypes, "X4"], basisWeights: [...set3.basisWeights, "140"] }] })],
  ["loại giấy có, thiếu định lượng", line1({ runPaperStructures: [{ paperTypes: set3.paperTypes, basisWeights: ["150", "", "135"] }] })],
  ["định lượng có, thiếu loại giấy", line1({ runPaperStructures: [{ paperTypes: ["K", " ", "K"], basisWeights: set3.basisWeights }] })],
  ["bộ 2 thiếu một lớp", line1({ runPaperStructures: [set3, { paperTypes: ["K", "M"], basisWeights: ["150", "115"] }] })],
  ["bộ giấy quá 7 ô", line1({ runPaperStructures: [{ paperTypes: pad(set3.paperTypes, 8), basisWeights: pad(set3.basisWeights, 8) }] })],
  // Tập dòng
  ["thiếu dòng 2", { lineItems: [fullQa(1, L1, { tag: "C" })] }],
  ["thừa dòng không tồn tại (99)", { lineItems: [fullQa(1, L1, { tag: "C" }), keep(2), keep(99)] }],
  ["trùng lineNumber", { lineItems: [fullQa(1, L1, { tag: "C" }), keep(1), keep(2)] }],
  ["lineNumber là chuỗi \"1\"", { lineItems: [{ ...fullQa(1, L1, { tag: "C" }), lineNumber: "1" }, keep(2)] }],
  ["lineNumber = 0", { lineItems: [keep(0), keep(1), keep(2)] }],
  ["lineNumber không nguyên (1.5)", { lineItems: [{ ...keep(1), lineNumber: 1.5 }, keep(2)] }],
  ["thiếu lineItems", {}],
  ["lineItems không phải mảng", { lineItems: { lineNumber: 1 } }],
  ["includesQaDetail không phải boolean", { lineItems: [{ ...fullQa(1, L1, { tag: "C" }), includesQaDetail: "yes" }, keep(2)] }],
  // Atomic
  ["atomic: dòng 1 hợp lệ, dòng 2 sai → không ghi dòng nào", { lineItems: [fullQa(1, L1, { tag: "C" }), { ...fullQa(2, L2, { tag: "C" }), runBurstStandard: "" }] }],
];

test.describe("QA-C. Validation → 400, không ghi", () => {
  // Một test cho mọi body sai: gửi song song (tối đa 8 cùng lúc, đều phải bị từ chối, không ghi), `expect.soft` theo nhãn
  // (giữ mã QA-Cn cũ) để một lần chạy báo đủ; dữ liệu QA kiểm một lần sau cùng.
  test(`QA-C1…C${CASES.length} mọi body sai → 400 VALIDATION_ERROR, dữ liệu QA mọi dòng không đổi`, async ({ browser }) => {
    const qa = await apiSession(browser, "qa");
    const results = await inPool(CASES, 8, ([, body]) => putQa(qa.page, code, body as { lineItems: QaLineItemInput[] }));
    CASES.forEach(([label], i) => {
      const res = results[i]!;
      expect.soft(res.status, `QA-C${i + 1} ${label}: ${JSON.stringify(res.json)}`).toBe(400);
      expect.soft((res.json as { error?: { code?: string } } | null)?.error?.code, `QA-C${i + 1} ${label}`).toBe("VALIDATION_ERROR");
    });
    expect(await readAllQa(qa.page, code, 2), "dữ liệu QA mọi dòng không đổi").toEqual(stored);
  });
});
