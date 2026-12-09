import { test, expect, prepared, useSitCustomer } from "../../lib/test.ts";
import { apiCall, apiNoAuth, session, type Session } from "../../lib/client.ts";
import { createDraftFor, openTasksOf, RUN_TAG, salesEmail, submittableLine, submitViaApi, workflowStatusOf } from "../../lib/data.ts";
import { completeAsExecutor, completeAsRnd, createRndQuotation } from "../../lib/rnd.ts";
import type { Role } from "../../lib/accounts.ts";
import type {
  SlaConfigurationHistoryResponse,
  SlaConfigurationListResponse,
  SlaConfigurationVersion,
} from "../../lib/api/index.ts";

/**
 * SLA (IT, chỉ API). Cấu hình SLA của Admin (ADM-06..08, `/sla-configurations`, migration `057`): chỉ ADMIN; mỗi lần lưu là một phiên
 * bản (INSERT-only) có thời điểm hiệu lực; task tạo sau hiệu lực dùng giá trị mới, task đã tạo giữ bản chụp.
 *
 * Bộ này ĐỔI cấu hình dùng chung của dev, nên:
 * - chạy riêng (`--project sla`), không chạy song song với bộ khác (IT một worker; SIT và IT dùng chung concurrency group nên không chạy chồng nhau);
 * - đọc giá trị gốc lúc bắt đầu và khôi phục ngay trong case đổi giá trị, rồi kiểm lại trong `afterAll`;
 * - phiên bản «đã lên lịch» hiệu lực sau tối đa 30 giây; trước khi lưu hoặc khôi phục, chờ tới khi không còn phiên bản
 *   «đã lên lịch» (`waitNoScheduled`), để phiên bản đến hạn sau không ghi đè giá trị vừa lưu.
 * Kết quả đọc qua API, không truy vấn DB. Case thao tác màn hình (SLA-A5, SLA-A9) ở bộ SIT (`sit/tests/sla`).
 */
const TASK_TYPES = ["qa_rnd_review", "executor_consolidation"] as const;
type SlaTaskType = (typeof TASK_TYPES)[number];
const NON_ADMIN: Role[] = ["sales", "qa", "rnd", "executor", "director", "accounting"];

const sit = useSitCustomer();

async function listConfig(admin: Session): Promise<SlaConfigurationListResponse> {
  const res = await apiCall(admin, "GET", "/sla-configurations");
  expect(res.status, `GET /sla-configurations ${JSON.stringify(res.json)}`).toBe(200);
  return res.json as SlaConfigurationListResponse;
}

function currentOf(list: SlaConfigurationListResponse, taskType: SlaTaskType): SlaConfigurationVersion {
  const current = list.items.find((i) => i.taskType === taskType)?.current;
  expect(current, `có cấu hình đang hiệu lực cho ${taskType}`).toBeTruthy();
  return current!;
}

async function saveVersion(admin: Session, body: Record<string, unknown>): Promise<SlaConfigurationVersion> {
  const res = await apiCall(admin, "POST", "/sla-configurations", body);
  expect(res.status, `POST /sla-configurations ${JSON.stringify(res.json)}`).toBe(201);
  return (res.json as { configuration: SlaConfigurationVersion }).configuration;
}

/**
 * Chờ tới khi không công đoạn nào còn phiên bản «đã lên lịch». Bộ này chỉ lên lịch ≤ 30 giây, nên chờ là hữu hạn;
 * điều kiện đọc qua API (poll), không ngủ cố định.
 */
async function waitNoScheduled(admin: Session): Promise<void> {
  await expect
    .poll(async () => (await listConfig(admin)).items.reduce((n, i) => n + i.scheduled.length, 0), {
      message: "không còn phiên bản «đã lên lịch»",
      timeout: 60_000,
      intervals: [2_000],
    })
    .toBe(0);
}

/** Đưa giá trị đang hiệu lực về `original` nếu đang khác (lưu một phiên bản hiệu lực ngay), sau khi hết phiên bản lên lịch. */
async function restore(admin: Session, original: Record<SlaTaskType, SlaConfigurationVersion>): Promise<void> {
  await waitNoScheduled(admin);
  const list = await listConfig(admin);
  for (const taskType of TASK_TYPES) {
    const now = currentOf(list, taskType);
    const want = original[taskType];
    if (now.newHours !== want.newHours || now.resubmitHours !== want.resubmitHours) {
      await saveVersion(admin, { taskType, newHours: want.newHours, resubmitHours: want.resubmitHours });
    }
  }
}

/**
 * Dựng một lần: giá trị gốc của cả hai công đoạn, và báo giá Q0 gửi TRƯỚC khi đổi cấu hình (kiểm không hồi tố).
 * ADMIN cancel Q0..Q3 trong afterAll (Q2 ở chu kỳ Re-submit).
 */
const data = prepared(async (codes) => {
  const admin = session("admin");
  const list = await listConfig(admin);
  const original = Object.fromEntries(TASK_TYPES.map((t) => [t, currentOf(list, t)])) as Record<SlaTaskType, SlaConfigurationVersion>;
  const sales = session("sales");
  const q0 = await createDraftFor(sales, sit(), [submittableLine(1, `${RUN_TAG} SLA-Q0`)]);
  codes.push(q0);
  const submitted = await submitViaApi(sales, q0);
  expect(submitted.status, `submit Q0 ${JSON.stringify(submitted.json)}`).toBe(200);
  return { original, q0, codes };
});

test.afterAll(async () => {
  test.setTimeout(120_000);
  await restore(session("admin"), data().original);
});

test.describe("SLA. Cấu hình SLA (ADM-06..08)", () => {
  test("SLA-A1 @role role khác ADMIN: xem / lưu / lịch sử → 403; không token → 401", async () => {
    const body = { taskType: "qa_rnd_review", newHours: 99, resubmitHours: 99 };
    for (const role of NON_ADMIN) {
      const page = session(role);
      expect.soft((await apiCall(page, "GET", "/sla-configurations")).status, `${role} GET`).toBe(403);
      expect.soft((await apiCall(page, "POST", "/sla-configurations", body)).status, `${role} POST`).toBe(403);
      expect.soft((await apiCall(page, "GET", "/sla-configurations/history")).status, `${role} history`).toBe(403);
    }
    expect.soft(await apiNoAuth("GET", "/sla-configurations"), "không token GET").toBe(401);
    expect.soft(await apiNoAuth("POST", "/sla-configurations", body), "không token POST").toBe(401);
    // Không phiên bản nào được ghi.
    const after = await listConfig(session("admin"));
    for (const t of TASK_TYPES) expect(currentOf(after, t).id, `${t} không đổi`).toBe(data().original[t].id);
  });

  test("SLA-A2 ADMIN xem: đúng 2 công đoạn, ngưỡng cố định 50%, giờ > 0", async () => {
    const list = await listConfig(session("admin"));
    expect(list.warningThresholdPercent).toBe(50);
    expect(list.items.map((i) => i.taskType)).toEqual([...TASK_TYPES]);
    for (const t of TASK_TYPES) {
      const current = currentOf(list, t);
      expect(current.newHours).toBeGreaterThan(0);
      expect(current.resubmitHours).toBeGreaterThan(0);
      expect(Date.parse(current.effectiveFrom)).toBeLessThanOrEqual(Date.now() + 60_000);
    }
  });

  test("SLA-A3 dữ liệu sai → 400, cấu hình không đổi", async () => {
    const admin = session("admin");
    const ok = { taskType: "qa_rnd_review", newHours: 5, resubmitHours: 2 };
    const past = new Date(Date.now() - 24 * 3_600_000).toISOString();
    const tooFar = new Date(Date.now() + 400 * 24 * 3_600_000).toISOString();
    const cases: [string, Record<string, unknown>][] = [
      ["taskType đã bỏ", { ...ok, taskType: "director_review" }],
      ["taskType trống", { ...ok, taskType: "" }],
      ["thiếu newHours", { taskType: ok.taskType, resubmitHours: 2 }],
      ["newHours = 0", { ...ok, newHours: 0 }],
      ["newHours âm", { ...ok, newHours: -1 }],
      ["newHours là chuỗi", { ...ok, newHours: "5" }],
      ["newHours 3 chữ số thập phân", { ...ok, newHours: 1.234 }],
      ["newHours quá 8760", { ...ok, newHours: 8761 }],
      ["resubmitHours = 0", { ...ok, resubmitHours: 0 }],
      ["effectiveFrom ở quá khứ", { ...ok, effectiveFrom: past }],
      ["effectiveFrom quá 1 năm", { ...ok, effectiveFrom: tooFar }],
      ["effectiveFrom không có múi giờ", { ...ok, effectiveFrom: "2027-01-01T08:00:00" }],
    ];
    for (const [name, body] of cases) {
      expect.soft((await apiCall(admin, "POST", "/sla-configurations", body)).status, name).toBe(400);
    }
    const after = await listConfig(admin);
    for (const t of TASK_TYPES) expect(currentOf(after, t).id, `${t} không đổi`).toBe(data().original[t].id);
  });

  test("SLA-A4 lưu giá trị mới hiệu lực ngay → báo giá gửi sau dùng giá trị mới; báo giá gửi trước giữ giờ cũ; lịch sử ghi trước / sau", async () => {
    test.setTimeout(60_000);
    const admin = session("admin");
    const sales = session("sales");
    const { original, q0, codes } = data();
    const before = original.qa_rnd_review;
    const changed = { newHours: before.newHours + 0.25, resubmitHours: before.resubmitHours + 0.5 };
    try {
      const saved = await saveVersion(admin, { taskType: "qa_rnd_review", ...changed });
      expect(saved).toMatchObject({ taskType: "qa_rnd_review", ...changed, createdBy: salesEmail("admin") });
      expect(currentOf(await listConfig(admin), "qa_rnd_review").id, "phiên bản mới đang hiệu lực").toBe(saved.id);

      // Báo giá mới (chu kỳ new) gửi sau khi lưu: task chung dùng giờ luồng Mới mới, deadline = bắt đầu + số giờ.
      const q1 = await createDraftFor(sales, sit(), [submittableLine(1, `${RUN_TAG} SLA-Q1`)]);
      codes.push(q1);
      const submitted = await submitViaApi(sales, q1);
      expect(submitted.status, `submit Q1 ${JSON.stringify(submitted.json)}`).toBe(200);
      // Hộp việc SALES chỉ còn `sales_closing` (QUO-13): đọc task chung qua ADMIN (thấy mọi loại task).
      const [task] = await openTasksOf(admin, q1);
      expect(task?.taskType).toBe("qa_rnd_review");
      expect(task?.slaDurationHours, "task tạo sau hiệu lực dùng giờ mới").toBe(changed.newHours);
      const span = (Date.parse(task!.slaDeadlineAt!) - Date.parse(task!.slaStartedAt!)) / 3_600_000;
      expect(span).toBeCloseTo(changed.newHours, 2);

      // Q0 gửi trước khi đổi: giữ bản chụp cũ (ADM-005).
      const [old] = await openTasksOf(admin, q0);
      expect(old?.slaDurationHours, "task tạo trước giữ giờ cũ").toBe(before.newHours);

      // Lịch sử: phiên bản vừa lưu đứng đầu (lọc công đoạn), giá trị trước = giá trị gốc.
      const history = await apiCall(admin, "GET", "/sla-configurations/history?taskType=qa_rnd_review");
      expect(history.status).toBe(200);
      const top = (history.json as SlaConfigurationHistoryResponse).items[0]!;
      expect(top).toMatchObject({ id: saved.id, state: "active", createdBy: salesEmail("admin") });
      expect(top.previous).toEqual({ newHours: before.newHours, resubmitHours: before.resubmitHours });
    } finally {
      await restore(admin, original);
    }
    expect(currentOf(await listConfig(admin), "qa_rnd_review")).toMatchObject({ newHours: before.newHours, resubmitHours: before.resubmitHours });
  });

  test("SLA-A6 lên lịch: phiên bản hiệu lực sau 30 giây (cùng giá trị gốc) nằm ở «đã lên lịch», chưa thay phiên bản đang dùng", async () => {
    const admin = session("admin");
    const { original } = data();
    const before = currentOf(await listConfig(admin), "executor_consolidation");
    const at = new Date(Date.now() + 30_000);
    const saved = await saveVersion(admin, {
      taskType: "executor_consolidation",
      newHours: original.executor_consolidation.newHours,
      resubmitHours: original.executor_consolidation.resubmitHours,
      effectiveFrom: at.toISOString(),
    });
    expect(Date.parse(saved.effectiveFrom)).toBe(at.getTime());
    const item = (await listConfig(admin)).items.find((i) => i.taskType === "executor_consolidation")!;
    expect(item.current?.id, "phiên bản đang dùng chưa đổi").toBe(before.id);
    expect(item.scheduled.map((s) => s.id)).toContain(saved.id);
    const history = await apiCall(admin, "GET", "/sla-configurations/history?taskType=executor_consolidation");
    const row = (history.json as SlaConfigurationHistoryResponse).items.find((i) => i.id === saved.id);
    expect(row?.state).toBe("scheduled");
  });

  test("SLA-A7 task «Tổng hợp báo giá» dùng giờ luồng Mới của công đoạn đó; báo giá Re-submit tạo task QA / R&D với giờ luồng Re-submit", async () => {
    test.setTimeout(240_000);
    const admin = session("admin");
    const sales = session("sales");
    const { original, codes } = data();
    // Phiên bản lên lịch của SLA-A6 (giá trị gốc) đến hạn sau sẽ ghi đè giá trị đổi ở đây: chờ nó có hiệu lực trước.
    await waitNoScheduled(admin);
    const qa = { newHours: original.qa_rnd_review.newHours + 0.25, resubmitHours: original.qa_rnd_review.resubmitHours + 0.75 };
    const ex = { newHours: original.executor_consolidation.newHours + 0.5, resubmitHours: original.executor_consolidation.resubmitHours + 0.25 };
    try {
      await saveVersion(admin, { taskType: "qa_rnd_review", ...qa });
      await saveVersion(admin, { taskType: "executor_consolidation", ...ex });

      // Chu kỳ new: gửi → QA lưu → R&D Hoàn thành → task executor_consolidation (SLA bắt đầu khi vào bước).
      const code = await createRndQuotation(sit(), codes, `${RUN_TAG} SLA-Q2`, [3], { qa: true });
      await completeAsRnd(code, 1);
      const exTask = (await openTasksOf(admin, code)).find((t) => t.taskType === "executor_consolidation");
      expect(exTask, "có task Tổng hợp báo giá").toBeTruthy();
      expect(exTask!.slaDurationHours, "task Tổng hợp dùng giờ luồng Mới của «Tổng hợp báo giá»").toBe(ex.newHours);
      const exSpan = (Date.parse(exTask!.slaDeadlineAt!) - Date.parse(exTask!.slaStartedAt!)) / 3_600_000;
      expect(exSpan).toBeCloseTo(ex.newHours, 2);

      // EXECUTOR từ chối mọi SKU → rejected → Sales mở Re-submit và gửi lại → task QA / R&D của chu kỳ re_submit.
      await completeAsExecutor(code, 1, "rejected");
      expect(await workflowStatusOf(admin, code)).toBe("rejected");
      const opened = await apiCall(sales, "POST", `/quotations/${code}/resubmit/prepare`, { resubmitReason: `${RUN_TAG} SLA-A7` });
      expect(opened.status, `resubmit/prepare ${JSON.stringify(opened.json)}`).toBe(200);
      const resubmitted = await apiCall(sales, "POST", `/quotations/${code}/resubmit/submit`, { resubmitReason: `${RUN_TAG} SLA-A7` });
      expect(resubmitted.status, `resubmit/submit ${JSON.stringify(resubmitted.json)}`).toBe(200);
      const reTask = (await openTasksOf(admin, code)).find((t) => t.taskType === "qa_rnd_review");
      expect(reTask, "có task QA / R&D của chu kỳ Re-submit").toBeTruthy();
      expect(reTask!.cycleId, "task thuộc chu kỳ mới").not.toBe(exTask!.cycleId);
      expect(reTask!.slaDurationHours, "task Re-submit dùng giờ luồng Re-submit").toBe(qa.resubmitHours);
      const reSpan = (Date.parse(reTask!.slaDeadlineAt!) - Date.parse(reTask!.slaStartedAt!)) / 3_600_000;
      expect(reSpan).toBeCloseTo(qa.resubmitHours, 2);
    } finally {
      await restore(admin, original);
    }
  });

  test("SLA-A8 phiên bản đã lên lịch tự có hiệu lực khi tới thời điểm: thành phiên bản đang dùng, task tạo sau dùng giá trị của nó", async () => {
    test.setTimeout(150_000);
    const admin = session("admin");
    const sales = session("sales");
    const { original, codes } = data();
    await waitNoScheduled(admin);
    const before = original.qa_rnd_review;
    const scheduled = { newHours: before.newHours + 0.75, resubmitHours: before.resubmitHours + 0.25 };
    try {
      const saved = await saveVersion(admin, {
        taskType: "qa_rnd_review",
        ...scheduled,
        effectiveFrom: new Date(Date.now() + 15_000).toISOString(),
      });
      // Không ngủ cố định: đọc lại tới khi phiên bản lên lịch thành phiên bản đang dùng (API so `effective_from <= now()`).
      await expect
        .poll(async () => currentOf(await listConfig(admin), "qa_rnd_review").id, {
          message: "phiên bản lên lịch thành phiên bản đang dùng",
          timeout: 60_000,
          intervals: [2_000],
        })
        .toBe(saved.id);
      const item = (await listConfig(admin)).items.find((i) => i.taskType === "qa_rnd_review")!;
      expect(item.scheduled.map((s) => s.id), "không còn ở «đã lên lịch»").not.toContain(saved.id);
      const history = await apiCall(admin, "GET", "/sla-configurations/history?taskType=qa_rnd_review");
      expect(history.status).toBe(200);
      const row = (history.json as SlaConfigurationHistoryResponse).items.find((i) => i.id === saved.id);
      expect(row).toMatchObject({ state: "active", previous: { newHours: before.newHours, resubmitHours: before.resubmitHours } });

      const code = await createDraftFor(sales, sit(), [submittableLine(1, `${RUN_TAG} SLA-Q3`)]);
      codes.push(code);
      const submitted = await submitViaApi(sales, code);
      expect(submitted.status, `submit Q3 ${JSON.stringify(submitted.json)}`).toBe(200);
      const task = (await openTasksOf(admin, code)).find((t) => t.taskType === "qa_rnd_review");
      expect(task?.slaDurationHours, "task tạo sau thời điểm hiệu lực dùng giá trị đã lên lịch").toBe(scheduled.newHours);
    } finally {
      await restore(admin, original);
    }
  });
});
