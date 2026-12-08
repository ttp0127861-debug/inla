import { test, expect, useSitCustomer } from "../../lib/sale-submit.ts";
import { RUN_TAG } from "../../lib/app.ts";
import {
  consolidationOf,
  createExecutorQuotation,
  executorBody,
  keep,
  prepared,
  priced,
  readAllExecutor,
  readExecutor,
  rejectLine,
  rndDieCost,
  rndPlateCost,
  rolePage,
  saveExecutorOk,
} from "../../lib/executor.ts";

/**
 * EXEC-B. Dữ liệu lưu của EXECUTOR (QUO-08): PUT gộp ghi đè từng dòng gửi `includesExecutorDetail: true` (vắng = true),
 * giữ nguyên dòng `false`; header (VAT, thanh toán, giao hàng, ghi chú) ghi đè mỗi lần lưu, VAT null → 10.
 * Kết quả đọc lại qua API. Mỗi case một báo giá 3 SKU ở `executor_consolidation`, dựng song song trong `beforeAll`.
 */
const sit = useSitCustomer();
const data = prepared(async (browser, codes) => {
  const [b1, b2, b4] = await Promise.all(
    ["B1", "B2", "B4"].map((k) => createExecutorQuotation(browser, sit(), codes, `${RUN_TAG} EXEC-${k}`)),
  );
  return { b1, b2, b4 };
});

test.describe("EXEC-B. Dữ liệu lưu", () => {
  test("EXEC-B1 response chỉ gồm dòng true; dòng false giữ dữ liệu cũ; header đọc lại qua GET /quotations/{code}", async ({ browser }) => {
    const code = data().b1;
    const page = await rolePage(browser, "executor");
    const first = await saveExecutorOk(
      page,
      code,
      executorBody(3, [priced(1, 5200, { lineRemark: "B1 ghi chú 1" }), rejectLine(2, "B1 lý do\ndòng 2")], {
        vatRate: 8,
        paymentTerms: "Net 30",
        deliveryTerms: "Giao tại kho B1",
        consolidationNote: "B1 tổng hợp",
      }),
    );
    expect(first.lineItems.map((l) => l.lineNumber), "chỉ dòng 1, 2").toEqual([1, 2]);
    expect.soft(first.lineItems[0]).toMatchObject({ unitPrice: 5200, lineRemark: "B1 ghi chú 1", rejected: false });
    expect.soft(first.lineItems[1]).toMatchObject({ rejected: true, rejectionReason: "B1 lý do\ndòng 2" });
    expect.soft(first.lineItems[1].unitPrice ?? null).toBeNull();
    expect.soft(first.consolidation).toMatchObject({ vatRate: 8, paymentTerms: "Net 30", deliveryTerms: "Giao tại kho B1", consolidationNote: "B1 tổng hợp" });

    const second = await saveExecutorOk(page, code, { vatRate: 8, paymentTerms: "Net 30", lineItems: [keep(1), keep(2), priced(3, 7000)] });
    expect(second.lineItems.map((l) => l.lineNumber), "chỉ dòng 3").toEqual([3]);
    const [l1, l2, l3] = await readAllExecutor(page, code, 3);
    expect.soft(l1, "dòng 1 giữ nguyên").toMatchObject({ unitPrice: 5200, lineRemark: "B1 ghi chú 1", rejected: false });
    expect.soft(l2, "dòng 2 giữ nguyên").toMatchObject({ rejected: true, rejectionReason: "B1 lý do\ndòng 2" });
    expect.soft(l3).toMatchObject({ unitPrice: 7000, rejected: false });
    const header = await consolidationOf(page, code);
    expect.soft(header, "header ghi đè: thiếu field = xóa").toMatchObject({ vatRate: 8, paymentTerms: "Net 30" });
    expect.soft(header?.deliveryTerms ?? null, "deliveryTerms bị xóa").toBeNull();
    expect.soft(header?.consolidationNote ?? null, "consolidationNote bị xóa").toBeNull();
  });

  test("EXEC-B2 null xóa giá trị; VAT null → 10; dòng không có includesExecutorDetail = true (ghi đè, bỏ từ chối)", async ({ browser }) => {
    const code = data().b2;
    const page = await rolePage(browser, "executor");
    await saveExecutorOk(page, code, executorBody(3, [priced(1, 900, { lineRemark: "B2" }), rejectLine(2, "B2 lý do")], { vatRate: 5, paymentTerms: "TT" }));
    const saved = await saveExecutorOk(page, code, {
      vatRate: null,
      paymentTerms: null,
      lineItems: [priced(1, null, { lineRemark: null }), { lineNumber: 2 }, keep(3)],
    });
    expect(saved.lineItems.map((l) => l.lineNumber)).toEqual([1, 2]);
    const [l1, l2] = await readAllExecutor(page, code, 2);
    expect.soft(l1.unitPrice ?? null, "giá dòng 1 bị xóa").toBeNull();
    expect.soft(l1.lineRemark ?? null, "ghi chú dòng 1 bị xóa").toBeNull();
    expect.soft(l2.rejected, "dòng 2 bỏ từ chối").toBe(false);
    expect.soft(l2.rejectionReason ?? null, "lý do dòng 2 bị xóa").toBeNull();
    const header = await consolidationOf(page, code);
    expect.soft(header?.vatRate, "VAT null → 10").toBe(10);
    expect.soft(header?.paymentTerms ?? null).toBeNull();
  });

  test("EXEC-B3 chi phí bản in / khuôn trong GET và response PUT bằng đúng giá trị R&D đã lưu, mọi role thấy như nhau", async ({ browser }) => {
    const code = data().b1;
    for (const role of ["executor", "sales", "qa"] as const) {
      const rows = await readAllExecutor(await rolePage(browser, role), code, 3);
      for (const row of rows) {
        expect.soft(row.printingPlateCost, `${role} dòng ${row.lineNumber} bản in`).toBe(rndPlateCost(row.lineNumber));
        expect.soft(row.dieCost, `${role} dòng ${row.lineNumber} khuôn`).toBe(rndDieCost(row.lineNumber));
      }
    }
    const res = await saveExecutorOk(await rolePage(browser, "executor"), code, { vatRate: 8, paymentTerms: "Net 30", lineItems: [keep(1), keep(2), priced(3, 7000)] });
    expect.soft(res.lineItems[0]).toMatchObject({ printingPlateCost: rndPlateCost(3), dieCost: rndDieCost(3) });
  });

  test("EXEC-B4 lưu sau ghi đè lưu trước (last write wins), lưu lại y hệt vẫn 200 và không đổi", async ({ browser }) => {
    const code = data().b4;
    const page = await rolePage(browser, "executor");
    await saveExecutorOk(page, code, executorBody(3, [priced(1, 1000, { lineRemark: "lần 1" })]));
    await saveExecutorOk(page, code, executorBody(3, [priced(1, 2000, { lineRemark: "lần 2" })]));
    expect(await readExecutor(page, code, 1)).toMatchObject({ unitPrice: 2000, lineRemark: "lần 2" });
    const before = await readAllExecutor(page, code, 3);
    await saveExecutorOk(page, code, executorBody(3, [priced(1, 2000, { lineRemark: "lần 2" })]));
    expect(await readAllExecutor(page, code, 3), "lưu lại y hệt không đổi gì").toEqual(before);
  });
});
