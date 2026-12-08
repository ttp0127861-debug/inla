import { test, expect, useSitCustomer, eventsOf, openTasksOf, readDetail } from "../../lib/sale-submit.ts";
import { RUN_TAG } from "../../lib/app.ts";
import {
  completeExecutor,
  completeExecutorOk,
  createExecutorQuotation,
  errorMessage,
  executorBody,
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
 * EXEC-D. Hoàn thành `executor_consolidation` (QUO-08): kiểm toàn bộ dữ liệu đã lưu (VAT 0–100; mỗi SKU có giá > 0
 * hoặc từ chối kèm lý do), lỗi → 400 liệt kê mọi lỗi, không đổi gì. Hợp lệ → kết thúc chu kỳ: ≥ 1 SKU có giá →
 * `approved` (`businessOutcome = not_updated`, sự kiện `approve`); mọi SKU từ chối → `rejected` (sự kiện `reject`,
 * ghi chú = lý do SKU đầu). Không tạo task nào sau đó, không cần tệp.
 */
const sit = useSitCustomer();
const data = prepared(async (browser, codes) => {
  const [d1, d2, d3, d4] = await Promise.all(["D1", "D2", "D3", "D4"].map((k) => createExecutorQuotation(browser, sit(), codes, `${RUN_TAG} EXEC-${k}`)));
  return { d1, d2, d3, d4 };
});
const lines = (json: unknown) => errorMessage(json).split("\n");

test.describe("EXEC-D. Hoàn thành", () => {
  test("EXEC-D1 dữ liệu sai luật → 400 liệt kê mọi lỗi theo thứ tự (VAT rồi từng dòng); trạng thái và task giữ nguyên", async ({ browser }) => {
    const code = data().d1;
    const page = await rolePage(browser, "executor");

    const fresh = await completeExecutor(page, code);
    expect.soft(fresh.status, "chưa nhập gì").toBe(400);
    expect.soft(lines(fresh.json)).toEqual(["Dòng 1 — Nhập đơn giá", "Dòng 2 — Nhập đơn giá", "Dòng 3 — Nhập đơn giá"]);

    await saveExecutorOk(page, code, { vatRate: 500, lineItems: [priced(1, 0), rejectLine(2, null), priced(3, -1)] });
    const first = await completeExecutor(page, code);
    expect.soft(first.status).toBe(400);
    expect.soft(lines(first.json)).toEqual([
      "Thuế VAT phải từ 0 đến 100",
      "Dòng 1 — Đơn giá phải lớn hơn 0",
      "Dòng 2 — Nhập lý do từ chối",
      "Dòng 3 — Đơn giá phải lớn hơn 0",
    ]);

    await saveExecutorOk(page, code, {
      vatRate: -1,
      lineItems: [rejectLine(1, "D1 lý do", { unitPrice: 100 }), priced(2, 100, { rejectionReason: "thừa" }), priced(3, 100)],
    });
    const second = await completeExecutor(page, code);
    expect.soft(second.status).toBe(400);
    expect.soft(lines(second.json)).toEqual([
      "Thuế VAT phải từ 0 đến 100",
      "Dòng 1 — SKU đã từ chối không được có đơn giá",
      "Dòng 2 — SKU chưa từ chối không được có lý do từ chối",
    ]);

    expect(await workflowStatusOf(page, code)).toBe("executor_consolidation");
    const task = (await openTasksOf(page, code)).find((t) => t.taskType === "executor_consolidation");
    expect(task?.taskStatus, "task vẫn mở").toBe("in_progress");
    expect((await eventsOf(page, code)).filter((e) => e.actionType === "approve" || e.actionType === "reject")).toEqual([]);
  });

  test("EXEC-D2 1 SKU có giá + 2 SKU từ chối, VAT biên 0 → approved, not_updated, sự kiện approve; mở task Sales chốt kết quả 24h", async ({ browser }) => {
    const code = data().d2;
    const page = await rolePage(browser, "executor");
    await saveExecutorOk(page, code, executorBody(3, [priced(1, 4800), rejectLine(2, "D2 lý do 2"), rejectLine(3, "D2 lý do 3")], { vatRate: 0 }));
    await completeExecutorOk(page, code, "approved");

    const detail = await readDetail(page, code);
    expect.soft(detail.quotation.businessOutcome, "businessOutcome").toBe("not_updated");
    const events = await eventsOf(page, code);
    const approve = events.filter((e) => e.actionType === "approve");
    expect.soft(approve, JSON.stringify(events)).toHaveLength(1);
    expect.soft(approve[0]).toMatchObject({ fromStatus: "executor_consolidation", toStatus: "approved", actorRole: "EXECUTOR" });
    expect.soft(approve[0]?.actionNote ?? null).toBeNull();
    expect.soft(events.some((e) => e.actionType === "task_complete"), "có task_complete").toBe(true);
    expect.soft(events.filter((e) => e.actionType === "reject"), "không có reject").toEqual([]);
    const openD2 = await openTasksOf(await rolePage(browser, "admin"), code);
    expect.soft(openD2.map((t) => [t.taskType, t.taskStatus, t.slaDurationHours]), "chỉ còn task Sales chốt kết quả (QUO-13)").toEqual([
      ["sales_closing", "in_progress", 24],
    ]);
    const saved = await readAllExecutor(page, code, 3);
    expect.soft(saved.map((l) => [l.unitPrice ?? null, l.rejected])).toEqual([
      [4800, false],
      [null, true],
      [null, true],
    ]);
  });

  test("EXEC-D3 mọi SKU từ chối → rejected, sự kiện reject với ghi chú = lý do SKU đầu; VAT biên 100", async ({ browser }) => {
    const code = data().d3;
    const page = await rolePage(browser, "executor");
    await saveExecutorOk(page, code, executorBody(3, [rejectLine(1, "D3 lý do đầu\ndòng hai"), rejectLine(2, "D3 lý do 2"), rejectLine(3, "D3 lý do 3")], { vatRate: 100 }));
    await completeExecutorOk(page, code, "rejected");
    const events = await eventsOf(page, code);
    const reject = events.filter((e) => e.actionType === "reject");
    expect.soft(reject, JSON.stringify(events)).toHaveLength(1);
    expect.soft(reject[0]).toMatchObject({
      fromStatus: "executor_consolidation",
      toStatus: "rejected",
      actorRole: "EXECUTOR",
      actionNote: "D3 lý do đầu\ndòng hai",
    });
    expect.soft(events.filter((e) => e.actionType === "approve"), "không có approve").toEqual([]);
    const openD3 = await openTasksOf(await rolePage(browser, "admin"), code);
    expect.soft(openD3.map((t) => [t.taskType, t.taskStatus, t.slaDurationHours]), "chỉ còn task Sales chốt kết quả 2h (QUO-13)").toEqual([
      ["sales_closing", "in_progress", 2],
    ]);
  });

  test("EXEC-D4 sau Hoàn thành: Hoàn thành lần 2 → 409, Lưu → 409, dữ liệu giữ nguyên", async ({ browser }) => {
    const code = data().d4;
    const page = await rolePage(browser, "executor");
    await saveExecutorOk(page, code, executorBody(3, [priced(1, 100), priced(2, 200), priced(3, 300)]));
    await completeExecutorOk(page, code, "approved");
    const before = await readAllExecutor(page, code, 3);
    const again = await completeExecutor(page, code);
    expect.soft(again.status, JSON.stringify(again.json)).toBe(409);
    const put = await putExecutor(page, code, executorBody(3, [priced(1, 999)]));
    expect.soft(put.status, JSON.stringify(put.json)).toBe(409);
    expect(await readAllExecutor(page, code, 3), "dữ liệu giữ nguyên").toEqual(before);
    expect(await workflowStatusOf(page, code)).toBe("approved");
  });
});
