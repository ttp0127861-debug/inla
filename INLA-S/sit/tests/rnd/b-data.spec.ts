import { test, expect, useSitCustomer } from "../../lib/sale-submit.ts";
import { salesEmail } from "../../lib/sale-submit.ts";
import { RUN_TAG } from "../../lib/app.ts";
import { auditSince, auditTotal } from "../../lib/qa.ts";
import {
  asRole,
  createRndQuotation,
  expectRndStored,
  fullPlates,
  fullRnd,
  keepRnd,
  minimalRnd,
  PLATE_COUNT,
  platesOf,
  putRnd,
  quotationAt,
  readAllRnd,
  readRnd,
  rndBody,
  saveRndOk,
  TRAME_VALUES,
} from "../../lib/rnd.ts";
import type { RndLineItemInput, RndPrintPlate } from "../../lib/api/index.ts";

/**
 * RND-B. Dữ liệu R&D đã lưu theo SKU (`quotation_line_items_rnd` + `quotation_line_items_rnd_print_plates`), đọc lại
 * qua `GET …/line-items/{n}/rnd` và audit `GET /quotations/{code}/history`. Mỗi case một báo giá riêng.
 */
const sit = useSitCustomer();
const RND_TABLE = "quotation_line_items_rnd";
const PLATE_TABLE = "quotation_line_items_rnd_print_plates";

test.describe("RND-B. Dữ liệu R&D đã lưu", () => {
  test("RND-B1 đủ field + 7 bảng in cho 3 SKU → response và GET khớp từng field", async ({ browser, tracked }) => {
    const code = await createRndQuotation(browser, sit(), tracked, `${RUN_TAG} RND-B1`, [3, 5, 7], { qa: false });
    await asRole(browser, "rnd", async (page) => {
      const lines = [1, 2, 3].map((n) => fullRnd(n, { tag: "B1" }));
      const saved = await saveRndOk(page, code, rndBody(3, lines));
      expect(saved.map((l) => l.lineNumber)).toEqual([1, 2, 3]);
      for (const [i, line] of lines.entries()) {
        expectRndStored(saved[i], line);
        expectRndStored(await readRnd(page, code, i + 1), line);
      }
    });
  });

  test("RND-B2 audit: dòng đổi mới có UPDATE (bảng R&D + bảng in), đúng người R&D; lưu lại y nguyên → không audit", async ({ browser, tracked }) => {
    const code = await createRndQuotation(browser, sit(), tracked, `${RUN_TAG} RND-B2`, [3, 5], { qa: false });
    await asRole(browser, "rnd", async (page) => {
      const body = rndBody(2, [fullRnd(1, { tag: "B2" }), fullRnd(2, { tag: "B2" })]);
      let mark = await auditTotal(page, code);
      await saveRndOk(page, code, body);
      let audits = await auditSince(page, code, mark);
      const tables = (list: typeof audits) => list.map((a) => `${a.tableName} ${a.operation}`);
      expect(tables(audits).filter((t) => t === `${RND_TABLE} UPDATE`), "2 dòng đổi = 2 UPDATE bảng R&D").toHaveLength(2);
      expect(tables(audits).filter((t) => t === `${PLATE_TABLE} UPDATE`), "2 × 7 bảng in đổi").toHaveLength(2 * PLATE_COUNT);
      expect(tables(audits).every((t) => t === `${RND_TABLE} UPDATE` || t === `${PLATE_TABLE} UPDATE`), "không bảng khác").toBe(true);
      for (const a of audits) {
        expect.soft(a.actorRole, "audit ghi role R&D").toBe("R&D");
        expect.soft((a.actorUsername ?? "").toLowerCase(), "audit ghi đúng người").toBe(salesEmail("rnd").toLowerCase());
      }

      mark = await auditTotal(page, code);
      await saveRndOk(page, code, body);
      expect(await auditSince(page, code, mark), "lưu lại y nguyên → không UPDATE, không audit").toEqual([]);

      mark = await auditTotal(page, code);
      await saveRndOk(page, code, rndBody(2, [{ ...fullRnd(2, { tag: "B2" }), rndNote: "B2 đổi ghi chú" }]));
      audits = await auditSince(page, code, mark);
      expect(tables(audits), "chỉ dòng 2 đổi, bảng in không đổi").toEqual([`${RND_TABLE} UPDATE`]);
    });
  });

  test("RND-B3 ghi đè toàn bộ: field và bảng in không gửi lần sau thành rỗng", async ({ browser, tracked }) => {
    const code = await createRndQuotation(browser, sit(), tracked, `${RUN_TAG} RND-B3`, [3], { qa: false });
    await asRole(browser, "rnd", async (page) => {
      await saveRndOk(page, code, rndBody(1, [fullRnd(1, { tag: "B3" })]));
      const minimal = minimalRnd(1);
      await saveRndOk(page, code, rndBody(1, [minimal]));
      const got = await readRnd(page, code, 1);
      expectRndStored(got, minimal);
      expect(platesOf(got).every((p) => Object.entries(p).every(([k, v]) => k === "plateNo" || v === null)), "7 bảng in rỗng").toBe(true);
    });
  });

  test("RND-B4 includesRndDetail false giữ dữ liệu cũ, không kiểm luật; vắng cờ = true", async ({ browser, tracked }) => {
    const code = await createRndQuotation(browser, sit(), tracked, `${RUN_TAG} RND-B4`, [3, 5], { qa: false });
    await asRole(browser, "rnd", async (page) => {
      await saveRndOk(page, code, rndBody(2, [fullRnd(1, { tag: "B4" }), fullRnd(2, { tag: "B4" })]));
      const before = await readAllRnd(page, code, 2);
      // Dòng 1 false kèm dữ liệu sai (bị bỏ qua); dòng 2 vắng cờ → coi là true.
      const { includesRndDetail: _flag, ...line2 } = fullRnd(2, { tag: "B4x" });
      const saved = await saveRndOk(page, code, {
        lineItems: [{ ...fullRnd(1, { tag: "B4x" }), includesRndDetail: false, palletLayers: 99, productionPlan: "" }, line2],
      });
      expect(saved.map((l) => l.lineNumber), "response chỉ dòng 2").toEqual([2]);
      const after = await readAllRnd(page, code, 2);
      expect(after[0], "dòng 1 giữ nguyên").toEqual(before[0]);
      expectRndStored(after[1], { ...line2, includesRndDetail: true });
      const none = await saveRndOk(page, code, { lineItems: [keepRnd(1), keepRnd(2)] });
      expect(none, "mọi dòng false → response rỗng").toEqual([]);
    });
  });

  test("RND-B5 response PUT = dữ liệu đã lưu (chữ đã cắt khoảng trắng, đủ 7 bảng in theo thứ tự)", async ({ browser, tracked }) => {
    const code = await createRndQuotation(browser, sit(), tracked, `${RUN_TAG} RND-B5`, [3], { qa: false });
    await asRole(browser, "rnd", async (page) => {
      const sent = { ...fullRnd(1, { tag: "B5" }), productionPlan: "  có khoảng trắng  ", printPlates: [{ plateNo: 3, colorSystem: " P3 " }] };
      const [saved] = await saveRndOk(page, code, rndBody(1, [sent]));
      const { attachments: _files, ...got } = await readRnd(page, code, 1);
      expect(saved, "response = GET (không kèm tệp)").toEqual(got);
      expect(saved.productionPlan).toBe("có khoảng trắng");
      expect(saved.printPlates?.map((p) => p.plateNo)).toEqual([1, 2, 3, 4, 5, 6, 7]);
      expect(saved.printPlates?.[2].colorSystem).toBe("P3");
    });
  });

  test("RND-B6 chi phí 0, số thập phân và chuỗi số hợp lệ", async ({ browser, tracked }) => {
    const code = await createRndQuotation(browser, sit(), tracked, `${RUN_TAG} RND-B6`, [3, 5, 7], { qa: false });
    await asRole(browser, "rnd", async (page) => {
      await saveRndOk(page, code, {
        lineItems: [
          { ...minimalRnd(1), printingPlateCost: 0, dieCost: 0 },
          { ...minimalRnd(2), printingPlateCost: 1234.5, dieCost: 0.25 },
          { ...minimalRnd(3), printingPlateCost: "1500000", dieCost: "99.75" },
        ],
      });
      const rows = await readAllRnd(page, code, 3);
      expect(rows.map((r) => [Number(r.printingPlateCost), Number(r.dieCost)])).toEqual([
        [0, 0],
        [1234.5, 0.25],
        [1500000, 99.75],
      ]);
    });
  });

  test("RND-B7 hai SKU khác nhau Sóng, In ấn, Thành phẩm, pallet: không lẫn dòng", async ({ browser, tracked }) => {
    const code = await createRndQuotation(browser, sit(), tracked, `${RUN_TAG} RND-B7`, [3, 5], { qa: false });
    await asRole(browser, "rnd", async (page) => {
      const a = fullRnd(1, { tag: "B7a" });
      const b = { ...fullRnd(2, { tag: "B7b" }), palletCartonsPerLayer: 16, palletLayers: 7, palletWrapRounds: 10 };
      await saveRndOk(page, code, rndBody(2, [a, b]));
      const [r1, r2] = await readAllRnd(page, code, 2);
      expectRndStored(r1, a);
      expectRndStored(r2, b);
      expect(r1.fluteKind).not.toBe(r2.fluteKind);
      expect(platesOf(r1)[0].colorSystem).not.toBe(platesOf(r2)[0].colorSystem);
    });
  });

  test("RND-B8 biên hợp lệ: pallet 10/16, 4/7, vòng màng 0/10; Trame 50…100; Anilox 0000 và 9999", async ({ browser, tracked }) => {
    const code = await createRndQuotation(browser, sit(), tracked, `${RUN_TAG} RND-B8`, [3, 5], { qa: false });
    await asRole(browser, "rnd", async (page) => {
      const plates = (anilox: string, offset: number) =>
        Array.from({ length: PLATE_COUNT }, (_, i) => ({ plateNo: i + 1, trame: TRAME_VALUES[(i + offset) % TRAME_VALUES.length] as RndPrintPlate["trame"], anilox }));
      const low: RndLineItemInput = { ...minimalRnd(1), palletCartonsPerLayer: 10, palletLayers: 4, palletWrapRounds: 0, printPlates: plates("0000", 0) };
      const high: RndLineItemInput = { ...minimalRnd(2), palletCartonsPerLayer: 16, palletLayers: 7, palletWrapRounds: 10, printPlates: plates("9999", 4) };
      await saveRndOk(page, code, rndBody(2, [low, high]));
      const [r1, r2] = await readAllRnd(page, code, 2);
      expectRndStored(r1, low);
      expectRndStored(r2, high);
      const trames = new Set([...platesOf(r1), ...platesOf(r2)].map((p) => p.trame));
      expect([...trames].sort(), "đủ 11 giá trị Trame").toEqual([...TRAME_VALUES].sort());
    });
  });

  test("RND-B9 chữ: chỉ khoảng trắng → null; tiếng Việt, xuống dòng, ký tự đặc biệt, chuỗi 5000 ký tự giữ nguyên", async ({ browser, tracked }) => {
    const code = await createRndQuotation(browser, sit(), tracked, `${RUN_TAG} RND-B9`, [3], { qa: false });
    await asRole(browser, "rnd", async (page) => {
      const long = "Đ".repeat(5000);
      const sent: RndLineItemInput = {
        ...minimalRnd(1),
        rndNote: "   ",
        fluteOther: "Dòng 1\nDòng 2\n\tthụt lề",
        palletNotes: `Ký tự <>&"' ; DROP TABLE x; -- 😀`,
        bundlingMethod: long,
        layoutCode: "Ứng dụng in ấn: mực ướt",
      };
      await saveRndOk(page, code, rndBody(1, [sent]));
      const got = await readRnd(page, code, 1);
      expect.soft(got.rndNote, "chỉ khoảng trắng → null").toBeNull();
      expect.soft(got.fluteOther).toBe("Dòng 1\nDòng 2\n\tthụt lề");
      expect.soft(got.palletNotes).toBe(`Ký tự <>&"' ; DROP TABLE x; -- 😀`);
      expect.soft(got.bundlingMethod).toBe(long);
      expect.soft(got.layoutCode).toBe("Ứng dụng in ấn: mực ướt");
    });
  });

  test("RND-B10 bảng in gửi thiếu, không theo thứ tự (P5, P2) → bảng khác rỗng, đọc ra đúng thứ tự 1..7", async ({ browser, tracked }) => {
    const code = await createRndQuotation(browser, sit(), tracked, `${RUN_TAG} RND-B10`, [3], { qa: false });
    await asRole(browser, "rnd", async (page) => {
      const all = fullPlates(1, "B10");
      const sent = { ...minimalRnd(1), printPlates: [all[4], all[1]] };
      await saveRndOk(page, code, rndBody(1, [sent]));
      const got = await readRnd(page, code, 1);
      expect(got.printPlates?.map((p) => p.plateNo)).toEqual([1, 2, 3, 4, 5, 6, 7]);
      const plates = platesOf(got);
      expect(plates[1]).toEqual(platesOf({ printPlates: [all[1]] })[1]);
      expect(plates[4]).toEqual(platesOf({ printPlates: [all[4]] })[4]);
      for (const i of [0, 2, 3, 5, 6]) expect.soft(plates[i].colorSystem, `P${i + 1} rỗng`).toBeNull();
    });
  });

  test("RND-B11 báo giá 200 dòng: một PUT lưu đủ mọi dòng", async ({ browser, tracked }) => {
    test.setTimeout(600_000);
    const layers = Array.from({ length: 200 }, () => 3);
    const code = await createRndQuotation(browser, sit(), tracked, `${RUN_TAG} RND-B11`, layers, { qa: false });
    await asRole(browser, "rnd", async (page) => {
      const lines = layers.map((_, i) => minimalRnd(i + 1));
      const saved = await saveRndOk(page, code, rndBody(200, lines));
      expect(saved).toHaveLength(200);
      for (const n of [1, 100, 200]) expectRndStored(await readRnd(page, code, n), lines[n - 1]);
    });
  });

  test("RND-B12 sau Hoàn thành: EXECUTOR, DIRECTOR đọc được dữ liệu R&D và tệp R&D", async ({ browser, tracked }) => {
    const code = await quotationAt(browser, sit(), tracked, `${RUN_TAG} RND-B12`, "executor_consolidation");
    for (const role of ["executor", "director", "accounting"] as const) {
      await asRole(browser, role, async (page) => {
        const got = await readRnd(page, code, 1);
        expectRndStored(got, fullRnd(1));
        expect.soft(got.attachments.map((f) => f.fileName), `${role} thấy tệp R&D`).toEqual(["rnd-1.pdf"]);
      });
    }
  });

  test("RND-B13 PUT R&D 400 (atomic) không làm đổi dữ liệu dòng đã lưu", async ({ browser, tracked }) => {
    const code = await createRndQuotation(browser, sit(), tracked, `${RUN_TAG} RND-B13`, [3, 5], { qa: false });
    await asRole(browser, "rnd", async (page) => {
      await saveRndOk(page, code, rndBody(2, [fullRnd(1), fullRnd(2)]));
      const before = await readAllRnd(page, code, 2);
      const mark = await auditTotal(page, code);
      const res = await putRnd(page, code, { lineItems: [fullRnd(1, { tag: "B13" }), { ...fullRnd(2, { tag: "B13" }), palletLayers: 8 }] });
      expect(res.status).toBe(400);
      expect(await readAllRnd(page, code, 2)).toEqual(before);
      expect(await auditSince(page, code, mark), "không ghi gì").toEqual([]);
    });
  });
});
