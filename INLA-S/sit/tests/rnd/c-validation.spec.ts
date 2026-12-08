import { test, expect, useSitCustomer } from "../../lib/sale-submit.ts";
import { RUN_TAG } from "../../lib/app.ts";
import { inPool } from "../../lib/prepare.ts";
import { asRole, createRndQuotation, fullPlates, fullRnd, keepRnd, prepared, putRnd, readAllRnd, saveRndOk } from "../../lib/rnd.ts";

/**
 * RND-C. Validation của `PUT /quotations/{code}/rnd` (luật `rndLineRules.js` + kiểu trong `qaRndLinePayload.js` + tập
 * dòng): mỗi case → 400 VALIDATION_ERROR và dữ liệu R&D của mọi dòng không đổi. Một báo giá 2 dòng dùng chung cho
 * cả file (không case nào ghi được), dựng và lưu hợp lệ trong `beforeAll`.
 */
const sit = useSitCustomer();
const data = prepared(async (browser, codes) => {
  const code = await createRndQuotation(browser, sit(), codes, `${RUN_TAG} RND-C`, [3, 5], { qa: false });
  return asRole(browser, "rnd", async (page) => {
    await saveRndOk(page, code, { lineItems: [fullRnd(1), fullRnd(2)] });
    return { code, stored: await readAllRnd(page, code, 2) };
  });
});

/** Dòng 1 hợp lệ (tag C) sửa theo `patch`; dòng 2 giữ nguyên. */
const line1 = (patch: Record<string, unknown>) => ({ lineItems: [{ ...fullRnd(1, { tag: "C" }), ...patch }, keepRnd(2)] });
const plate = (patch: Record<string, unknown>) => line1({ printPlates: [{ ...fullPlates(1, "C")[0], ...patch }] });

const CASES: [string, unknown][] = [
  // Chi phí
  ["thiếu Chi phí bản in", line1({ printingPlateCost: undefined })],
  ["Chi phí bản in null", line1({ printingPlateCost: null })],
  ["Chi phí bản in chuỗi rỗng", line1({ printingPlateCost: "  " })],
  ["Chi phí bản in âm", line1({ printingPlateCost: -1 })],
  ["Chi phí bản in không phải số", line1({ printingPlateCost: "abc" })],
  ["Chi phí bản in boolean", line1({ printingPlateCost: true })],
  ["Chi phí bản in ≥ 1e16", line1({ printingPlateCost: 1e16 })],
  ["thiếu Chi phí khuôn bế", line1({ dieCost: undefined })],
  ["Chi phí khuôn bế âm", line1({ dieCost: -0.01 })],
  ["Chi phí khuôn bế không phải số", line1({ dieCost: "1.000.000" })],
  // Phương án sản xuất
  ["thiếu Phương án sản xuất", line1({ productionPlan: undefined })],
  ["Phương án sản xuất toàn khoảng trắng", line1({ productionPlan: " \n\t " })],
  ["Phương án sản xuất kiểu object", line1({ productionPlan: { a: 1 } })],
  ["chữ chứa ký tự NUL", line1({ rndNote: "a\u0000b" })],
  // Pallet
  ["số thùng/lớp 9", line1({ palletCartonsPerLayer: 9 })],
  ["số thùng/lớp 17", line1({ palletCartonsPerLayer: 17 })],
  ["số thùng/lớp null", line1({ palletCartonsPerLayer: null })],
  ["số thùng/lớp không nguyên (12.5)", line1({ palletCartonsPerLayer: 12.5 })],
  ["số lớp 3", line1({ palletLayers: 3 })],
  ["số lớp 8", line1({ palletLayers: 8 })],
  ["số lớp null", line1({ palletLayers: null })],
  ["vòng màng −1", line1({ palletWrapRounds: -1 })],
  ["vòng màng 11", line1({ palletWrapRounds: 11 })],
  ["vòng màng chữ", line1({ palletWrapRounds: "hai" })],
  // Bảng in
  ["Anilox có chữ", plate({ anilox: "12a" })],
  ["Anilox 5 chữ số", plate({ anilox: "12345" })],
  ["Anilox số âm", plate({ anilox: "-1" })],
  ["Trame 45", plate({ trame: "45" })],
  ["Trame 52", plate({ trame: "52" })],
  ["Trame 105", plate({ trame: "105" })],
  ["hơn 7 bảng in", line1({ printPlates: [...fullPlates(1, "C"), { plateNo: 1 }] })],
  ["plateNo 0", plate({ plateNo: 0 })],
  ["plateNo 8", plate({ plateNo: 8 })],
  ["plateNo chuỗi", plate({ plateNo: "1" })],
  ["plateNo trùng", line1({ printPlates: [{ plateNo: 2 }, { plateNo: 2 }] })],
  ["printPlates không phải mảng", line1({ printPlates: { plateNo: 1 } })],
  ["bảng in kiểu chuỗi", line1({ printPlates: ["P1"] })],
  // Tập dòng
  ["thiếu dòng 2", { lineItems: [fullRnd(1, { tag: "C" })] }],
  ["thừa dòng không tồn tại (99)", { lineItems: [fullRnd(1, { tag: "C" }), keepRnd(2), keepRnd(99)] }],
  ["trùng lineNumber", { lineItems: [fullRnd(1, { tag: "C" }), keepRnd(1), keepRnd(2)] }],
  ["lineNumber chuỗi \"1\"", { lineItems: [{ ...fullRnd(1, { tag: "C" }), lineNumber: "1" }, keepRnd(2)] }],
  ["lineNumber 0", { lineItems: [keepRnd(0), keepRnd(1), keepRnd(2)] }],
  ["lineNumber không nguyên (1.5)", { lineItems: [{ ...keepRnd(1), lineNumber: 1.5 }, keepRnd(2)] }],
  ["thiếu lineItems", {}],
  ["lineItems không phải mảng", { lineItems: { lineNumber: 1 } }],
  ["lineItems rỗng", { lineItems: [] }],
  ["phần tử lineItems là null", { lineItems: [null, keepRnd(2)] }],
  ["includesRndDetail không phải boolean", { lineItems: [{ ...fullRnd(1, { tag: "C" }), includesRndDetail: "yes" }, keepRnd(2)] }],
  // Atomic
  ["atomic: dòng 1 hợp lệ, dòng 2 sai → không ghi dòng nào", { lineItems: [fullRnd(1, { tag: "C" }), { ...fullRnd(2, { tag: "C" }), productionPlan: "" }] }],
];

test.describe("RND-C. Validation → 400, không ghi", () => {
  // Một test cho mọi body sai: gửi song song (tối đa 8 cùng lúc, đều phải bị từ chối, không ghi), `expect.soft` theo nhãn
  // (giữ mã RND-Cn cũ) để một lần chạy báo đủ; dữ liệu R&D kiểm một lần sau cùng.
  test(`RND-C1…C${CASES.length} mọi body sai → 400 VALIDATION_ERROR, dữ liệu R&D mọi dòng không đổi`, async ({ browser }) => {
    await asRole(browser, "rnd", async (page) => {
      const { code, stored } = data();
      const results = await inPool(CASES, 8, ([, body]) => putRnd(page, code, body));
      CASES.forEach(([label], i) => {
        const res = results[i]!;
        expect.soft(res.status, `RND-C${i + 1} ${label}: ${JSON.stringify(res.json)}`).toBe(400);
        expect.soft((res.json as { error?: { code?: string } } | null)?.error?.code, `RND-C${i + 1} ${label}`).toBe("VALIDATION_ERROR");
      });
      expect(await readAllRnd(page, code, 2), "dữ liệu R&D mọi dòng không đổi").toEqual(stored);
    });
  });

  test("RND-C-msg luật R&D trả message tiếng Việt theo dòng", async ({ browser }) => {
    await asRole(browser, "rnd", async (page) => {
      const msg = async (body: unknown) => ((await putRnd(page, data().code, body)).json as { error?: { message?: string } }).error?.message ?? "";
      expect.soft(await msg(line1({ printingPlateCost: null }))).toBe("Dòng 1 — Nhập Chi phí bản in (số ≥ 0)");
      expect.soft(await msg(line1({ dieCost: null }))).toBe("Dòng 1 — Nhập Chi phí khuôn bế (số ≥ 0)");
      expect.soft(await msg(line1({ productionPlan: "" }))).toBe("Dòng 1 — Nhập Phương án sản xuất");
      expect.soft(await msg(line1({ palletCartonsPerLayer: 9 }))).toBe("Dòng 1 — Chọn số thùng/lớp pallet (10–16)");
      expect.soft(await msg(line1({ palletLayers: 8 }))).toBe("Dòng 1 — Chọn số lớp pallet (4–7)");
      expect.soft(await msg(line1({ palletWrapRounds: 11 }))).toBe("Dòng 1 — Số vòng màng phim không hợp lệ (0–10)");
      expect.soft(await msg(plate({ anilox: "12a" }))).toBe("Dòng 1 — Bảng in P1: Anilox chỉ gồm chữ số, tối đa 4 ký tự");
      expect.soft(await msg(plate({ trame: "45" }))).toBe("Dòng 1 — Bảng in P1: Trame phải là 50, 55, …, 100");
    });
  });
});
