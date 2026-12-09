import { test, expect, useSitCustomer, prepared } from "../../lib/test.ts";
import { apiCall, session } from "../../lib/client.ts";
import { errorMessage, eventsOf, openTasksOf, readDetail, RUN_TAG, workflowStatusOf } from "../../lib/data.ts";
import { completeExecutorOk, createExecutorQuotation, rejectLine, saveExecutorOk } from "../../lib/executor.ts";
import { quotationAt } from "../../lib/rnd.ts";
import type { QuotationTableListResponse } from "../../lib/api/index.ts";

/**
 * RES-A. Gửi lại báo giá (user decision 2026-12-09), chỉ API:
 * - `POST …/resubmit/prepare`: chỉ Sales chủ, chỉ từ `rejected`, lý do bắt buộc (lưu ngay vào chu kỳ mới); bấm lần hai → 409.
 *   Mở chu kỳ `re_submit` ở `draft`, giữ SKU (cờ `carriedFromPreviousCycle`), chụp kết quả EXECUTOR vòng trước
 *   (`previousCycleResult`), đóng task `sales_closing` cũ, mở task `sales_draft`.
 * - Nháp gửi lại không xóa cứng được (409); Sales chủ Hủy (`POST …/cancel`) → `cancelled`. Nháp NEW: Hủy → 409.
 * - Gửi lại không cần gửi lại lý do (dùng lý do đã lưu).
 *
 * Dữ liệu dựng một lần (`beforeAll`): báo giá 2 SKU, EXECUTOR từ chối cả hai (lý do riêng) → `rejected`.
 */
const sit = useSitCustomer();
const REASON_1 = `${RUN_TAG} RES lý do SKU 1`;
const REASON_2 = `${RUN_TAG} RES lý do SKU 2`;

async function rejectedQuotation(codes: string[], name: string): Promise<string> {
  const code = await createExecutorQuotation(sit(), codes, name, [3, 5]);
  const api = session("executor");
  await saveExecutorOk(api, code, { vatRate: 10, lineItems: [rejectLine(1, REASON_1), rejectLine(2, REASON_2)] });
  await completeExecutorOk(api, code, "rejected");
  return code;
}

const data = prepared(async (codes) => {
  const [flow, cancel, guard, approved, draft] = await Promise.all([
    rejectedQuotation(codes, `${RUN_TAG} RES-A flow`),
    rejectedQuotation(codes, `${RUN_TAG} RES-A cancel`),
    rejectedQuotation(codes, `${RUN_TAG} RES-A guard`),
    quotationAt(sit(), codes, `${RUN_TAG} RES-A approved`, "approved"),
    quotationAt(sit(), codes, `${RUN_TAG} RES-A draft`, "draft"),
  ]);
  return { flow, cancel, guard, approved, draft };
});

const prepare = (code: string, body: unknown, role: "sales" | "qa" | "admin" = "sales") =>
  apiCall(session(role), "POST", `/quotations/${code}/resubmit/prepare`, body);

test.describe("RES-A. Gửi lại báo giá", () => {
  test("RES-A1 prepare bị chặn: thiếu / rỗng lý do → 400; role khác → 403; từ approved → 409; báo giá vẫn rejected", async () => {
    const { guard, approved } = data();
    for (const body of [{}, { resubmitReason: "" }, { resubmitReason: "   " }, { resubmitReason: "x".repeat(2001) }]) {
      const res = await prepare(guard, body);
      expect.soft(res.status, `body ${JSON.stringify(body).slice(0, 40)}`).toBe(400);
      expect.soft(errorMessage(res.json)).toMatch(/resubmitReason/);
    }
    expect.soft((await prepare(guard, { resubmitReason: "x" }, "qa")).status, "QA").toBe(403);
    expect.soft((await prepare(guard, { resubmitReason: "x" }, "admin")).status, "ADMIN").toBe(403);
    expect.soft((await prepare(approved, { resubmitReason: "x" })).status, "approved").toBe(409);
    expect(await workflowStatusOf(session("sales"), guard)).toBe("rejected");
  });

  test("RES-A2 prepare hợp lệ: nháp re_submit giữ SKU, có kết quả vòng trước, task sales_closing cũ đóng, bấm lần hai → 409", async () => {
    const { flow } = data();
    const sales = session("sales");
    const reason = `${RUN_TAG} RES-A2 khách đổi giấy`;
    const opened = await prepare(flow, { resubmitReason: reason });
    expect(opened.status, JSON.stringify(opened.json)).toBe(200);
    expect.soft((opened.json as { currentCycle: { cycleType: string; resubmitReason: string } }).currentCycle).toMatchObject({
      cycleType: "re_submit",
      resubmitReason: reason,
    });

    const landing = await readDetail(sales, flow);
    expect.soft(landing.quotation.workflowStatus).toBe("draft");
    expect.soft(landing.quotation.currentCycleType).toBe("re_submit");
    expect.soft(landing.lineItems.map((l) => [l.lineNumber, l.carriedFromPreviousCycle])).toEqual([
      [1, true],
      [2, true],
    ]);
    // Giá / từ chối của EXECUTOR bị xóa trên dòng để tổng hợp lại.
    expect.soft(landing.lineItems.map((l) => l.closingData?.executorRejected)).toEqual([false, false]);
    const prev = landing.previousCycleResult;
    expect.soft(prev?.cycleNumber).toBe(1);
    expect.soft(prev?.workflowStatus).toBe("rejected");
    expect.soft(prev?.endedAt, "chu kỳ cũ có endedAt").toBeTruthy();
    expect.soft(prev?.lines.map((l) => [l.lineNumber, l.executorRejected, l.executorRejectionReason, l.unitPrice])).toEqual([
      [1, true, REASON_1, null],
      [2, true, REASON_2, null],
    ]);

    const tasks = (await openTasksOf(sales, flow)).map((t) => `${t.taskType}:${t.taskStatus}`);
    expect.soft(tasks, "chỉ còn task Soạn nháp").toContain("sales_draft:in_progress");
    expect.soft(tasks.some((t) => t.startsWith("sales_closing:in_progress")), "sales_closing cũ đã đóng").toBe(false);

    const events = await eventsOf(sales, flow);
    expect.soft(events.some((e) => e.actionType === "resubmit_open" && e.actionNote === reason)).toBe(true);
    expect.soft(events.some((e) => e.actionType === "task_complete" && e.toStatus === "rejected")).toBe(true);

    expect.soft((await prepare(flow, { resubmitReason: reason })).status, "bấm lần hai").toBe(409);
  });

  test("RES-A3 nháp gửi lại: DELETE → 409; danh sách trả currentCycleType re_submit", async () => {
    const { flow } = data();
    const sales = session("sales");
    expect.soft((await apiCall(sales, "DELETE", `/quotations/${flow}`)).status).toBe(409);
    const list = await apiCall(sales, "GET", `/quotations?q=${flow}&pageSize=10`);
    expect(list.status).toBe(200);
    const row = (list.json as QuotationTableListResponse).quotations.find((q) => q.code === flow);
    expect.soft(row?.currentCycleType).toBe("re_submit");
    expect.soft(row?.workflowStatus).toBe("draft");
  });

  test("RES-A4 gửi lại không cần gửi lại lý do: dùng lý do đã lưu; kết quả vòng trước vẫn đọc được ở vòng mới", async () => {
    const { flow } = data();
    const sales = session("sales");
    const sent = await apiCall(sales, "POST", `/quotations/${flow}/resubmit/submit`, {});
    expect(sent.status, JSON.stringify(sent.json)).toBe(200);
    expect.soft(await workflowStatusOf(sales, flow)).toBe("qa_rnd_review");
    const submit = (await eventsOf(sales, flow)).find((e) => e.actionType === "submit" && e.cycleId === (sent.json as { currentCycle: { id: string } }).currentCycle.id);
    expect.soft(submit?.actionNote).toBe(`${RUN_TAG} RES-A2 khách đổi giấy`);
    const landing = await readDetail(session("qa"), flow);
    expect.soft(landing.previousCycleResult?.lines.length, "QA đọc được kết quả vòng trước").toBe(2);
    expect.soft(landing.lineItems.every((l) => l.carriedFromPreviousCycle), "QA thấy SKU mang từ vòng trước").toBe(true);
  });

  test("RES-A5 Sales chủ hủy nháp gửi lại → cancelled; hủy nháp NEW → 409 (dùng Xóa nháp)", async () => {
    const { cancel, draft } = data();
    const sales = session("sales");
    expect((await prepare(cancel, { resubmitReason: `${RUN_TAG} RES-A5` })).status).toBe(200);
    const res = await apiCall(sales, "POST", `/quotations/${cancel}/cancel`, {});
    expect(res.status, JSON.stringify(res.json)).toBe(200);
    expect.soft(await workflowStatusOf(sales, cancel)).toBe("cancelled");
    expect.soft((await eventsOf(sales, cancel)).some((e) => e.actionType === "cancel" && e.fromStatus === "draft")).toBe(true);
    expect.soft((await openTasksOf(sales, cancel)).length, "không còn task mở").toBe(0);

    expect.soft((await apiCall(sales, "POST", `/quotations/${draft}/cancel`, {})).status, "nháp NEW").toBe(409);
    expect.soft(await workflowStatusOf(sales, draft)).toBe("draft");
  });
});
