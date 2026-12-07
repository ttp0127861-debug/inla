import { test, expect, useSitCustomer } from "../../lib/sale-submit.ts";
import { pageAs } from "../../lib/fixtures.ts";
import { RUN_TAG } from "../../lib/app.ts";
import {
  auditSince,
  auditTotal,
  bodyFor,
  createQaQuotation,
  expectStored,
  fullQa,
  keep,
  minimalQa,
  MOISTURE_NONE,
  paperSet,
  putQa,
  QA_LAYERS,
  QA_MAX_SETS,
  readAllQa,
  readQa,
  saveQaOk,
} from "../../lib/qa.ts";
import type { QaLineItemInput } from "../../lib/api/index.ts";

/**
 * QA-B. Ghi đúng bảng `quotation_line_items_qa`, đọc lại qua `GET …/line-items/{n}/qa` và audit trong
 * `GET /quotations/{code}/history`. Mỗi case một báo giá riêng (case ghi dữ liệu).
 */
const sit = useSitCustomer();
const QA_TABLE = "quotation_line_items_qa";

test.describe("QA-B. Dữ liệu QA đã lưu", () => {
  test("QA-B1 mỗi N (2, 3, 5, 7): lưu đủ field → GET khớp từng field, lớp N+1..7 trống", async ({ browser, tracked }) => {
    const code = await createQaQuotation(browser, sit(), tracked, `${RUN_TAG} QA-B1`);
    const qa = await pageAs(browser, "qa");
    try {
      const lines = QA_LAYERS.map((n, i) => fullQa(i + 1, n, { sets: 2, tag: "B1" }));
      const saved = await saveQaOk(qa.page, code, { lineItems: lines });
      expect(saved.map((l) => l.lineNumber), "response đủ 4 dòng true").toEqual([1, 2, 3, 4]);
      for (const [i, n] of QA_LAYERS.entries()) {
        expectStored(saved[i], lines[i], n);
        expectStored(await readQa(qa.page, code, i + 1), lines[i], n);
      }
    } finally {
      await qa.close();
    }
  });

  test("QA-B2 audit: chỉ quotation_line_items_qa, mỗi dòng đổi một UPDATE; lưu lại y nguyên → không audit", async ({ browser, tracked }) => {
    const code = await createQaQuotation(browser, sit(), tracked, `${RUN_TAG} QA-B2`);
    const qa = await pageAs(browser, "qa");
    try {
      const lines = QA_LAYERS.map((n, i) => fullQa(i + 1, n, { tag: "B2" }));
      let mark = await auditTotal(qa.page, code);
      await saveQaOk(qa.page, code, { lineItems: lines });
      let audits = await auditSince(qa.page, code, mark);
      expect(audits.map((a) => `${a.tableName} ${a.operation}`), "4 dòng đổi = 4 UPDATE bảng QA, không bảng khác").toEqual(
        Array(4).fill(`${QA_TABLE} UPDATE`),
      );
      for (const a of audits) expect.soft(a.newData, "audit có newData").toBeTruthy();

      mark = await auditTotal(qa.page, code);
      await saveQaOk(qa.page, code, { lineItems: lines });
      expect(await auditSince(qa.page, code, mark), "dữ liệu không đổi → không UPDATE, không audit").toEqual([]);

      mark = await auditTotal(qa.page, code);
      const changed = { ...lines[1], runQaNote: "B2 sửa dòng 2" };
      await saveQaOk(qa.page, code, { lineItems: [lines[0], changed, lines[2], lines[3]] });
      audits = await auditSince(qa.page, code, mark);
      expect(audits.map((a) => `${a.tableName} ${a.operation}`), "chỉ dòng 2 đổi").toEqual([`${QA_TABLE} UPDATE`]);
    } finally {
      await qa.close();
    }
  });

  test("QA-B3 lưu lại 3 bộ giấy rồi 1 bộ → còn đúng 1 bộ", async ({ browser, tracked }) => {
    const code = await createQaQuotation(browser, sit(), tracked, `${RUN_TAG} QA-B3`, [5]);
    const qa = await pageAs(browser, "qa");
    try {
      await saveQaOk(qa.page, code, bodyFor(1, [fullQa(1, 5, { sets: 3 })]));
      expect((await readQa(qa.page, code, 1)).runPaperStructures).toHaveLength(3);
      const one = fullQa(1, 5, { sets: 1, tag: "B3" });
      await saveQaOk(qa.page, code, bodyFor(1, [one]));
      expectStored(await readQa(qa.page, code, 1), one, 5);
    } finally {
      await qa.close();
    }
  });

  test("QA-B4 5 bộ giấy lưu đúng thứ tự", async ({ browser, tracked }) => {
    const code = await createQaQuotation(browser, sit(), tracked, `${RUN_TAG} QA-B4`, [7]);
    const qa = await pageAs(browser, "qa");
    try {
      const line = fullQa(1, 7, { sets: QA_MAX_SETS });
      await saveQaOk(qa.page, code, bodyFor(1, [line]));
      const got = await readQa(qa.page, code, 1);
      expectStored(got, line, 7);
      expect(got.runPaperStructures!.map((s) => s.paperTypes?.[0])).toEqual(["A1", "B1", "C1", "D1", "E1"]);
    } finally {
      await qa.close();
    }
  });

  test("QA-B5 Không chống thấm → TC lưu null", async ({ browser, tracked }) => {
    const code = await createQaQuotation(browser, sit(), tracked, `${RUN_TAG} QA-B5`, [3]);
    const qa = await pageAs(browser, "qa");
    try {
      await saveQaOk(qa.page, code, bodyFor(1, [fullQa(1, 3)]));
      const none = { ...fullQa(1, 3), runMoistureResistance: MOISTURE_NONE, runMoistureResistanceTc: null };
      await saveQaOk(qa.page, code, bodyFor(1, [none]));
      const got = await readQa(qa.page, code, 1);
      expect(got.runMoistureResistance).toBe(MOISTURE_NONE);
      expect(got.runMoistureResistanceTc ?? null).toBeNull();
    } finally {
      await qa.close();
    }
  });

  test("QA-B6 payload tối thiểu → 200; ghi đè toàn bộ: field không gửi thành null", async ({ browser, tracked }) => {
    const code = await createQaQuotation(browser, sit(), tracked, `${RUN_TAG} QA-B6`, [2]);
    const qa = await pageAs(browser, "qa");
    try {
      await saveQaOk(qa.page, code, bodyFor(1, [fullQa(1, 2)]));
      const min = minimalQa(1, 2);
      await saveQaOk(qa.page, code, bodyFor(1, [min]));
      expectStored(await readQa(qa.page, code, 1), min, 2);
    } finally {
      await qa.close();
    }
  });

  test("QA-B7 field đã bỏ (burstStandard, qualityAssessmentResult) bị bỏ qua → 200", async ({ browser, tracked }) => {
    const code = await createQaQuotation(browser, sit(), tracked, `${RUN_TAG} QA-B7`, [3]);
    const qa = await pageAs(browser, "qa");
    try {
      const line = fullQa(1, 3);
      const res = await putQa(qa.page, code, bodyFor(1, [{ ...line, burstStandard: "cũ", qualityAssessmentResult: "cũ" } as QaLineItemInput]));
      expect(res.status, JSON.stringify(res.json)).toBe(200);
      const got = await readQa(qa.page, code, 1);
      expectStored(got, line, 3);
      expect(got).not.toHaveProperty("burstStandard");
      expect(got).not.toHaveProperty("qualityAssessmentResult");
    } finally {
      await qa.close();
    }
  });

  test("QA-B8 includesQaDetail false: giữ dữ liệu đã lưu, không kiểm luật, bỏ qua field gửi kèm", async ({ browser, tracked }) => {
    const code = await createQaQuotation(browser, sit(), tracked, `${RUN_TAG} QA-B8`, [3, 5]);
    const qa = await pageAs(browser, "qa");
    try {
      const line2 = fullQa(2, 5, { tag: "B8" });
      await saveQaOk(qa.page, code, { lineItems: [fullQa(1, 3), line2] });
      const mark = await auditTotal(qa.page, code);
      // Dòng 2 gửi false kèm dữ liệu sai luật (thiếu Bục, 6 bộ giấy): server bỏ qua, không 400.
      const invalidIgnored = { lineNumber: 2, includesQaDetail: false, runBurstStandard: " ", runPaperStructures: Array(6).fill(paperSet(5)) };
      const saved = await saveQaOk(qa.page, code, { lineItems: [{ ...fullQa(1, 3), runQaNote: "B8 sửa" }, invalidIgnored] });
      expect(saved.map((l) => l.lineNumber), "response không có dòng false").toEqual([1]);
      expectStored(await readQa(qa.page, code, 2), line2, 5);
      const audits = await auditSince(qa.page, code, mark);
      expect(audits.map((a) => `${a.tableName} ${a.operation}`), "chỉ dòng 1 được ghi").toEqual([`${QA_TABLE} UPDATE`]);
    } finally {
      await qa.close();
    }
  });

  test("QA-B9 không gửi includesQaDetail = true: dòng được ghi và kiểm luật", async ({ browser, tracked }) => {
    const code = await createQaQuotation(browser, sit(), tracked, `${RUN_TAG} QA-B9`, [3]);
    const qa = await pageAs(browser, "qa");
    try {
      const { includesQaDetail: _flag, ...line } = fullQa(1, 3, { tag: "B9" });
      const saved = await saveQaOk(qa.page, code, { lineItems: [line] });
      expect(saved.map((l) => l.lineNumber)).toEqual([1]);
      expectStored(await readQa(qa.page, code, 1), line, 3);
      const before = await readAllQa(qa.page, code, 1);
      const bad = await putQa(qa.page, code, { lineItems: [{ ...line, runBurstStandard: "" }] });
      expect(bad.status, "không gửi cờ vẫn kiểm luật").toBe(400);
      expect(await readAllQa(qa.page, code, 1)).toEqual(before);
    } finally {
      await qa.close();
    }
  });

  test("QA-B10 response = dữ liệu đã lưu, gồm cả dòng true không đổi", async ({ browser, tracked }) => {
    const code = await createQaQuotation(browser, sit(), tracked, `${RUN_TAG} QA-B10`, [2, 3]);
    const qa = await pageAs(browser, "qa");
    try {
      const lines = [fullQa(1, 2), fullQa(2, 3)];
      await saveQaOk(qa.page, code, { lineItems: lines });
      const saved = await saveQaOk(qa.page, code, { lineItems: [lines[0], keep(2)] });
      expect(saved.map((l) => l.lineNumber)).toEqual([1]);
      expect(saved[0]).toEqual(await readQa(qa.page, code, 1));
    } finally {
      await qa.close();
    }
  });
});
