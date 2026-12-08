import type { Page } from "@playwright/test";
import { test, expect, useSitCustomer, createDraftFor, uiReadyLine, submitViaApi, openTasksOf, salesEmail } from "../../lib/sale-submit.ts";
import { apiCall, apiNoAuth, pageAs } from "../../lib/fixtures.ts";
import { prepared, rolePage } from "../../lib/prepare.ts";
import { RUN_TAG } from "../../lib/app.ts";
import type { Role } from "../../lib/accounts.ts";
import type {
  SlaConfigurationHistoryResponse,
  SlaConfigurationListResponse,
  SlaConfigurationVersion,
} from "../../lib/api/index.ts";

/**
 * SLA. Cấu hình SLA của Admin (ADM-06..08, `/sla-configurations`, migration `057`): chỉ ADMIN; mỗi lần lưu là một phiên
 * bản (INSERT-only) có thời điểm hiệu lực; task tạo sau hiệu lực dùng giá trị mới, task đã tạo giữ bản chụp.
 *
 * Bộ này ĐỔI cấu hình dùng chung của dev, nên:
 * - chạy riêng (`--project sla`), không chạy song song với bộ khác (SIT một worker; workflow chạy bước SLA sau bước chính);
 * - đọc giá trị gốc lúc bắt đầu và khôi phục ngay trong case đổi giá trị, rồi kiểm lại trong `afterAll`;
 * - phiên bản «đã lên lịch» chỉ dùng đúng giá trị gốc và hiệu lực sau 30 giây, nên khi tới hạn không đổi gì.
 * Kết quả đọc qua API, không truy vấn DB.
 */
const TASK_TYPES = ["qa_rnd_review", "executor_consolidation"] as const;
type SlaTaskType = (typeof TASK_TYPES)[number];
const NON_ADMIN: Role[] = ["sales", "qa", "rnd", "executor", "director", "accounting"];

const sit = useSitCustomer();

async function listConfig(admin: Page): Promise<SlaConfigurationListResponse> {
  const res = await apiCall(admin, "GET", "/sla-configurations");
  expect(res.status, `GET /sla-configurations ${JSON.stringify(res.json)}`).toBe(200);
  return res.json as SlaConfigurationListResponse;
}

function currentOf(list: SlaConfigurationListResponse, taskType: SlaTaskType): SlaConfigurationVersion {
  const current = list.items.find((i) => i.taskType === taskType)?.current;
  expect(current, `có cấu hình đang hiệu lực cho ${taskType}`).toBeTruthy();
  return current!;
}

async function saveVersion(admin: Page, body: Record<string, unknown>): Promise<SlaConfigurationVersion> {
  const res = await apiCall(admin, "POST", "/sla-configurations", body);
  expect(res.status, `POST /sla-configurations ${JSON.stringify(res.json)}`).toBe(201);
  return (res.json as { configuration: SlaConfigurationVersion }).configuration;
}

/** Đưa giá trị đang hiệu lực về `original` nếu đang khác (lưu một phiên bản hiệu lực ngay). */
async function restore(admin: Page, original: Record<SlaTaskType, SlaConfigurationVersion>): Promise<void> {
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
 * ADMIN cancel Q0 / Q1 trong afterAll.
 */
const data = prepared(async (browser, codes) => {
  const admin = await rolePage(browser, "admin");
  const list = await listConfig(admin);
  const original = Object.fromEntries(TASK_TYPES.map((t) => [t, currentOf(list, t)])) as Record<SlaTaskType, SlaConfigurationVersion>;
  const sales = await rolePage(browser, "sales");
  const q0 = await createDraftFor(sales, sit(), [uiReadyLine(1, `${RUN_TAG} SLA-Q0`)]);
  codes.push(q0);
  const submitted = await submitViaApi(sales, q0);
  expect(submitted.status, `submit Q0 ${JSON.stringify(submitted.json)}`).toBe(200);
  return { original, q0, codes };
});

test.afterAll(async ({ browser }) => {
  test.setTimeout(60_000);
  await restore(await rolePage(browser, "admin"), data().original);
});

test.describe("SLA. Cấu hình SLA (ADM-06..08)", () => {
  test("SLA-A1 @role role khác ADMIN: xem / lưu / lịch sử → 403; không token → 401", async ({ browser }) => {
    const body = { taskType: "qa_rnd_review", newHours: 99, resubmitHours: 99 };
    for (const role of NON_ADMIN) {
      const page = await rolePage(browser, role);
      expect.soft((await apiCall(page, "GET", "/sla-configurations")).status, `${role} GET`).toBe(403);
      expect.soft((await apiCall(page, "POST", "/sla-configurations", body)).status, `${role} POST`).toBe(403);
      expect.soft((await apiCall(page, "GET", "/sla-configurations/history")).status, `${role} history`).toBe(403);
    }
    const anon = await rolePage(browser, "sales");
    expect.soft(await apiNoAuth(anon, "GET", "/sla-configurations"), "không token GET").toBe(401);
    expect.soft(await apiNoAuth(anon, "POST", "/sla-configurations", body), "không token POST").toBe(401);
    // Không phiên bản nào được ghi.
    const after = await listConfig(await rolePage(browser, "admin"));
    for (const t of TASK_TYPES) expect(currentOf(after, t).id, `${t} không đổi`).toBe(data().original[t].id);
  });

  test("SLA-A2 ADMIN xem: đúng 2 công đoạn, ngưỡng cố định 50%, giờ > 0", async ({ browser }) => {
    const list = await listConfig(await rolePage(browser, "admin"));
    expect(list.warningThresholdPercent).toBe(50);
    expect(list.items.map((i) => i.taskType)).toEqual([...TASK_TYPES]);
    for (const t of TASK_TYPES) {
      const current = currentOf(list, t);
      expect(current.newHours).toBeGreaterThan(0);
      expect(current.resubmitHours).toBeGreaterThan(0);
      expect(Date.parse(current.effectiveFrom)).toBeLessThanOrEqual(Date.now() + 60_000);
    }
  });

  test("SLA-A3 dữ liệu sai → 400, cấu hình không đổi", async ({ browser }) => {
    const admin = await rolePage(browser, "admin");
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

  test("SLA-A4 lưu giá trị mới hiệu lực ngay → báo giá gửi sau dùng giá trị mới; báo giá gửi trước giữ giờ cũ; lịch sử ghi trước / sau", async ({ browser }) => {
    test.setTimeout(60_000);
    const admin = await rolePage(browser, "admin");
    const sales = await rolePage(browser, "sales");
    const { original, q0, codes } = data();
    const before = original.qa_rnd_review;
    const changed = { newHours: before.newHours + 0.25, resubmitHours: before.resubmitHours + 0.5 };
    try {
      const saved = await saveVersion(admin, { taskType: "qa_rnd_review", ...changed });
      expect(saved).toMatchObject({ taskType: "qa_rnd_review", ...changed, createdBy: salesEmail("admin") });
      expect(currentOf(await listConfig(admin), "qa_rnd_review").id, "phiên bản mới đang hiệu lực").toBe(saved.id);

      // Báo giá mới (chu kỳ new) gửi sau khi lưu: task chung dùng giờ luồng Mới mới, deadline = bắt đầu + số giờ.
      const q1 = await createDraftFor(sales, sit(), [uiReadyLine(1, `${RUN_TAG} SLA-Q1`)]);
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

  test("SLA-A5 UI: ADMIN thấy 2 công đoạn với giá trị từ API, sửa (giữ nguyên giá trị) → lưu phiên bản mới, lịch sử hiện người lưu", async ({ browser }) => {
    test.setTimeout(45_000);
    const { original } = data();
    const admin = await pageAs(browser, "admin");
    try {
      const { page } = admin;
      await page.goto("/admin/sla");
      const rows = page.locator("tbody tr");
      await expect(rows).toHaveCount(2);
      await expect(rows.nth(0)).toContainText("QA / R&D đánh giá");
      await expect(rows.nth(1)).toContainText("Tổng hợp báo giá");
      await expect(page.getByText("Tiếp nhận", { exact: true })).toHaveCount(0);

      await page.getByTestId("sla-edit-executor_consolidation").click();
      const newHours = page.getByTestId("sla-new-hours");
      await expect(newHours).toHaveValue(String(original.executor_consolidation.newHours));
      await expect(page.getByTestId("sla-resubmit-hours")).toHaveValue(String(original.executor_consolidation.resubmitHours));
      const posted = page.waitForResponse((r) => r.url().endsWith("/sla-configurations") && r.request().method() === "POST");
      await page.getByTestId("sla-save").click();
      const response = await posted;
      expect(response.status()).toBe(201);
      const body = JSON.parse(response.request().postData() || "{}");
      expect(body).toEqual({
        taskType: "executor_consolidation",
        newHours: original.executor_consolidation.newHours,
        resubmitHours: original.executor_consolidation.resubmitHours,
        effectiveFrom: null,
      });
      await expect(page).toHaveURL(/\/admin\/sla$/);

      await page.getByRole("link", { name: "Lịch sử cấu hình" }).click();
      await expect(page.getByText(salesEmail("admin")).first()).toBeVisible();
      await expect(page.getByText("Đang áp dụng").first()).toBeVisible();
    } finally {
      await admin.close();
    }
  });

  test("SLA-A6 lên lịch: phiên bản hiệu lực sau 30 giây (cùng giá trị gốc) nằm ở «đã lên lịch», chưa thay phiên bản đang dùng", async ({ browser }) => {
    const admin = await rolePage(browser, "admin");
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
});
