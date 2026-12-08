import { test, expect, useSitCustomer } from "../../lib/sale-submit.ts";
import { RUN_TAG } from "../../lib/app.ts";
import {
  consolidationOf,
  createExecutorQuotation,
  errorMessage,
  executorBody,
  keep,
  prepared,
  priced,
  putExecutor,
  readAllExecutor,
  rejectLine,
  rolePage,
  saveExecutorOk,
  workflowStatusOf,
} from "../../lib/executor.ts";

/**
 * EXEC-C. Kiểm khi Lưu (QUO-08): Lưu chỉ kiểm kiểu, độ dài và đúng tập dòng (lỗi → 400, không ghi gì);
 * luật nghiệp vụ (giá > 0, lý do khi từ chối, VAT 0–100) KHÔNG chặn Lưu, chỉ chặn Hoàn thành (EXEC-D).
 */
const sit = useSitCustomer();
const BASE_HEADER = { vatRate: 8, paymentTerms: "C base" };
const data = prepared(async (browser, codes) => {
  const [c1, c2] = await Promise.all(["C1", "C2"].map((k) => createExecutorQuotation(browser, sit(), codes, `${RUN_TAG} EXEC-${k}`)));
  await saveExecutorOk(await rolePage(browser, "executor"), c1, executorBody(3, [priced(1, 1234, { lineRemark: "C1 base" }), rejectLine(2, "C1 base lý do")], BASE_HEADER));
  return { c1, c2 };
});

const long = (n: number) => "x".repeat(n);
const all = (extra: Record<string, unknown>, index = 0) =>
  [1, 2, 3].map((n, i) => (i === index ? { lineNumber: n, ...extra } : keep(n)));

/** Body sai → message lỗi mong đợi (chứa). */
const BAD: { name: string; body: unknown; message: string }[] = [
  { name: "body là mảng", body: [], message: "Invalid body." },
  { name: "lineItems không phải mảng", body: { lineItems: {} }, message: "lineItems must be an array." },
  { name: "thiếu dòng 3", body: { lineItems: [keep(1), keep(2)] }, message: "lineItems is missing lineNumber 3." },
  { name: "dòng 99 không có", body: { lineItems: [keep(1), keep(2), keep(3), keep(99)] }, message: "lineItems references unknown lineNumber 99." },
  { name: "trùng dòng 2", body: { lineItems: [keep(1), keep(2), keep(2), keep(3)] }, message: "Duplicate lineNumber 2 in lineItems." },
  { name: "lineNumber chữ", body: { lineItems: [{ lineNumber: "1" }, keep(2), keep(3)] }, message: "Invalid lineItems[0].lineNumber." },
  { name: "unitPrice chữ", body: { lineItems: all({ unitPrice: "abc" }) }, message: "Invalid lineItems[0].unitPrice." },
  { name: "unitPrice boolean", body: { lineItems: all({ unitPrice: true }) }, message: "Invalid lineItems[0].unitPrice." },
  { name: "unitPrice quá lớn", body: { lineItems: all({ unitPrice: 1e16 }) }, message: "Invalid lineItems[0].unitPrice." },
  { name: "rejected chữ", body: { lineItems: all({ rejected: "yes" }) }, message: "Invalid lineItems[0].rejected." },
  { name: "includesExecutorDetail chữ", body: { lineItems: all({ includesExecutorDetail: "no" }) }, message: "Invalid lineItems[0].includesExecutorDetail." },
  { name: "lineRemark 4001", body: { lineItems: all({ lineRemark: long(4001) }) }, message: "Invalid lineItems[0].lineRemark." },
  { name: "rejectionReason 4001", body: { lineItems: all({ rejected: true, rejectionReason: long(4001) }, 1) }, message: "Invalid lineItems[1].rejectionReason." },
  { name: "lineRemark số", body: { lineItems: all({ lineRemark: 5 }) }, message: "Invalid lineItems[0].lineRemark." },
  { name: "vatRate chữ", body: { vatRate: "x", lineItems: all({}) }, message: "Invalid vatRate." },
  { name: "deliveryTerms 501", body: { deliveryTerms: long(501), lineItems: all({}) }, message: "Invalid deliveryTerms." },
  { name: "paymentTerms 501", body: { paymentTerms: long(501), lineItems: all({}) }, message: "Invalid paymentTerms." },
  { name: "consolidationNote 4001", body: { consolidationNote: long(4001), lineItems: all({}) }, message: "Invalid consolidationNote." },
];

test.describe("EXEC-C. Kiểm khi Lưu", () => {
  test("EXEC-C1 sai tập dòng / kiểu / độ dài → 400 kèm message, không ghi gì (dòng và header giữ nguyên)", async ({ browser }) => {
    const code = data().c1;
    const page = await rolePage(browser, "executor");
    const before = await readAllExecutor(page, code, 3);
    const headerBefore = await consolidationOf(page, code);
    for (const bad of BAD) {
      const res = await putExecutor(page, code, bad.body);
      expect.soft(res.status, `${bad.name}: ${JSON.stringify(res.json)}`).toBe(400);
      expect.soft(errorMessage(res.json), bad.name).toContain(bad.message);
    }
    expect(await readAllExecutor(page, code, 3), "dòng không đổi").toEqual(before);
    expect(await consolidationOf(page, code), "header không đổi").toEqual(headerBefore);
  });

  test("EXEC-C1b độ dài đúng biên (4000 / 500 ký tự) lưu được", async ({ browser }) => {
    const code = data().c1;
    const page = await rolePage(browser, "executor");
    const saved = await saveExecutorOk(page, code, {
      vatRate: 8,
      paymentTerms: long(500),
      deliveryTerms: long(500),
      consolidationNote: long(4000),
      lineItems: [priced(1, 1234, { lineRemark: long(4000) }), rejectLine(2, long(4000)), keep(3)],
    });
    expect.soft(saved.lineItems[0].lineRemark).toHaveLength(4000);
    expect.soft(saved.lineItems[1].rejectionReason).toHaveLength(4000);
    expect.soft(saved.consolidation.consolidationNote).toHaveLength(4000);
    expect.soft(saved.consolidation.paymentTerms).toHaveLength(500);
  });

  test("EXEC-C2 giá trị sai luật vẫn Lưu được: giá 0, giá âm, từ chối thiếu lý do, từ chối kèm giá, VAT 500; vẫn executor_consolidation", async ({ browser }) => {
    const code = data().c2;
    const page = await rolePage(browser, "executor");
    const saved = await saveExecutorOk(page, code, {
      vatRate: 500,
      lineItems: [priced(1, 0), priced(2, -5, { rejectionReason: "lý do thừa" }), rejectLine(3, null, { unitPrice: 100 })],
    });
    expect.soft(saved.consolidation.vatRate, "VAT 500").toBe(500);
    const [l1, l2, l3] = await readAllExecutor(page, code, 3);
    expect.soft(l1.unitPrice, "giá 0").toBe(0);
    expect.soft(l2).toMatchObject({ unitPrice: -5, rejected: false, rejectionReason: "lý do thừa" });
    expect.soft(l3).toMatchObject({ unitPrice: 100, rejected: true });
    expect.soft(l3.rejectionReason ?? null, "từ chối thiếu lý do").toBeNull();
    expect(await workflowStatusOf(page, code)).toBe("executor_consolidation");
  });
});
