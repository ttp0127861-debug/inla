import { test, expect, useSitCustomer, openTasksOf } from "../../lib/sale-submit.ts";
import { apiCall, apiCallDirect } from "../../lib/fixtures.ts";
import { RUN_TAG } from "../../lib/app.ts";
import {
  ALL_ROLES,
  STATUSES,
  asRole,
  completeExecutor,
  eachRole,
  executorLinePath,
  prepared,
  putExecutor,
  quotationAt,
  readExecutor,
  rolePage,
  workflowStatusOf,
  type Status,
} from "../../lib/executor.ts";

/**
 * EXEC-A. Quyền và trạng thái của EXECUTOR (QUO-08): `PUT …/executor/consolidation` và Hoàn thành chỉ EXECUTOR
 * (role khác, kể cả ADMIN → 403), chỉ khi `executor_consolidation` (nháp → 404 vì EXECUTOR không đọc được nháp,
 * trạng thái khác → 409). Đọc `GET …/line-items/{n}/executor`: ai đọc được báo giá thì đọc được.
 *
 * Dữ liệu dựng một lần (`beforeAll`, song song): 6 báo giá 1 dòng, mỗi trạng thái một báo giá, đi luồng thật.
 */
const sit = useSitCustomer();
const data = prepared(async (browser, codes) => {
  const list = await Promise.all(STATUSES.map((status) => quotationAt(browser, sit(), codes, `${RUN_TAG} EXEC-A ${status}`, status)));
  return Object.fromEntries(STATUSES.map((s, i) => [s, list[i]])) as Record<Status, string>;
});
const at = (status: Status) => data()[status];

/** EXECUTOR PUT / Hoàn thành theo trạng thái. Hoàn thành ở executor_consolidation → 400 (chưa nhập giá: không đổi trạng thái). */
const EXECUTOR_BY_STATUS: Record<Status, { put: number; complete: number }> = {
  draft: { put: 404, complete: 404 },
  qa_rnd_review: { put: 409, complete: 409 },
  executor_consolidation: { put: 200, complete: 400 },
  approved: { put: 409, complete: 409 },
  rejected: { put: 409, complete: 409 },
  cancelled: { put: 409, complete: 409 },
};
const NOOP_BODY = { lineItems: [{ lineNumber: 1, includesExecutorDetail: false }] };

test.describe("EXEC-A. Quyền và trạng thái", () => {
  for (const status of STATUSES) {
    test(`EXEC-A1 @role ma trận PUT consolidation + Hoàn thành: mọi role ở ${status}`, async ({ browser }) => {
      const code = at(status);
      await eachRole(browser, ALL_ROLES, async (page, role) => {
        const expected = role === "executor" ? EXECUTOR_BY_STATUS[status] : { put: 403, complete: 403 };
        const put = await putExecutor(page, code, NOOP_BODY);
        expect.soft(put.status, `${role} PUT ở ${status}: ${JSON.stringify(put.json)}`).toBe(expected.put);
        const done = await completeExecutor(page, code);
        expect.soft(done.status, `${role} Hoàn thành ở ${status}: ${JSON.stringify(done.json)}`).toBe(expected.complete);
      });
      const reader = status === "draft" ? "sales" : "admin";
      expect(await asRole(browser, reader, (page) => workflowStatusOf(page, code)), "trạng thái không đổi").toBe(status);
    });
  }

  test("EXEC-A2 @role GET …/line-items/{n}/executor: mọi role đọc được báo giá đã gửi; nháp chỉ Sales chủ; dòng 99 → 404", async ({ browser }) => {
    const code = at("executor_consolidation");
    await eachRole(browser, ALL_ROLES, async (page, role) => {
      const res = await apiCall(page, "GET", executorLinePath(code, 1));
      expect.soft(res.status, `${role} đọc báo giá đã gửi`).toBe(200);
      if (res.status === 200) expect.soft((res.json as { lineNumber?: number }).lineNumber, `${role} lineNumber`).toBe(1);
      const d = await apiCall(page, "GET", executorLinePath(at("draft"), 1));
      expect.soft(d.status, `${role} đọc nháp`).toBe(role === "sales" ? 200 : 404);
    });
    await asRole(browser, "executor", async (page) => {
      expect.soft((await apiCall(page, "GET", executorLinePath(code, 99))).status, "dòng 99").toBe(404);
      expect.soft((await apiCall(page, "GET", executorLinePath(code, 0))).status, "dòng 0").toBe(400);
    });
  });

  test("EXEC-A3 R&D Hoàn thành → task executor_consolidation mở in_progress, có startedAt và hạn SLA; chưa có giá", async ({ browser }) => {
    const code = at("executor_consolidation");
    const page = await rolePage(browser, "executor");
    const tasks = await openTasksOf(page, code);
    const task = tasks.find((t) => t.taskType === "executor_consolidation");
    expect(task, `task executor của ${code}: ${JSON.stringify(tasks)}`).toBeTruthy();
    expect.soft(task!.taskStatus).toBe("in_progress");
    expect.soft(task!.startedAt, "startedAt").toBeTruthy();
    expect.soft(task!.slaDeadlineAt, "có hạn SLA").toBeTruthy();
    const line = await readExecutor(page, code, 1);
    expect.soft(line).toMatchObject({ lineNumber: 1, rejected: false });
    expect.soft(line.unitPrice ?? null, "chưa có giá").toBeNull();
  });

  // Route không tồn tại: API Gateway trả 404 không kèm CORS, nên gọi từ Node (apiCallDirect).
  test("EXEC-A4 route đã bỏ: PUT …/executor/intake và POST …/director/decision → 404", async ({ browser }) => {
    const code = at("executor_consolidation");
    await asRole(browser, "executor", async (page) => {
      expect.soft((await apiCallDirect(page, "PUT", `/quotations/${code}/executor/intake`, {})).status, "intake").toBe(404);
      expect.soft((await apiCallDirect(page, "POST", `/quotations/${code}/director/decision`, { lines: [] })).status, "director").toBe(404);
    });
  });
});
