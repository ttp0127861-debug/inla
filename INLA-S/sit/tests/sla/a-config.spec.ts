import type { Page } from "@playwright/test";
import { test, expect, salesEmail } from "../../lib/sale-submit.ts";
import { apiCall, pageAs } from "../../lib/fixtures.ts";
import { prepared, rolePage } from "../../lib/prepare.ts";
import type {
  SlaConfigurationListResponse,
  SlaConfigurationVersion,
} from "../../lib/api/index.ts";

/**
 * SLA (SIT, màn hình). Cấu hình SLA của Admin (ADM-06..08, `/sla-configurations`, migration `057`): chỉ ADMIN; mỗi lần lưu là một phiên
 * bản (INSERT-only) có thời điểm hiệu lực; task tạo sau hiệu lực dùng giá trị mới, task đã tạo giữ bản chụp.
 *
 * Bộ này ĐỔI cấu hình dùng chung của dev, nên:
 * - chạy riêng (`--project sla`), không chạy song song với bộ khác (SIT một worker; workflow chạy bước SLA sau bước chính);
 * - đọc giá trị gốc lúc bắt đầu và khôi phục ngay trong case đổi giá trị, rồi kiểm lại trong `afterAll`;
 * - phiên bản «đã lên lịch» hiệu lực sau tối đa 30 giây; trước khi lưu hoặc khôi phục, chờ tới khi không còn phiên bản
 *   «đã lên lịch» (`waitNoScheduled`), để phiên bản đến hạn sau không ghi đè giá trị vừa lưu.
 * Kết quả đọc qua API, không truy vấn DB. Case chỉ gọi API (SLA-A1..A4, A6..A8) ở bộ IT (`it/tests/sla`).
 */
const TASK_TYPES = ["qa_rnd_review", "executor_consolidation"] as const;
type SlaTaskType = (typeof TASK_TYPES)[number];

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

/**
 * Chờ tới khi không công đoạn nào còn phiên bản «đã lên lịch». Bộ này chỉ lên lịch ≤ 30 giây, nên chờ là hữu hạn;
 * điều kiện đọc qua API (poll), không ngủ cố định.
 */
async function waitNoScheduled(admin: Page): Promise<void> {
  await expect
    .poll(async () => (await listConfig(admin)).items.reduce((n, i) => n + i.scheduled.length, 0), {
      message: "không còn phiên bản «đã lên lịch»",
      timeout: 60_000,
      intervals: [2_000],
    })
    .toBe(0);
}

/** Đưa giá trị đang hiệu lực về `original` nếu đang khác (lưu một phiên bản hiệu lực ngay), sau khi hết phiên bản lên lịch. */
async function restore(admin: Page, original: Record<SlaTaskType, SlaConfigurationVersion>): Promise<void> {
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

/** Dựng một lần: giá trị gốc của cả hai công đoạn (khôi phục trong afterAll). */
const data = prepared(async (browser) => {
  const admin = await rolePage(browser, "admin");
  const list = await listConfig(admin);
  const original = Object.fromEntries(TASK_TYPES.map((t) => [t, currentOf(list, t)])) as Record<SlaTaskType, SlaConfigurationVersion>;
  return { original };
});

test.afterAll(async ({ browser }) => {
  test.setTimeout(120_000);
  await restore(await rolePage(browser, "admin"), data().original);
});

test.describe("SLA. Cấu hình SLA (ADM-06..08)", () => {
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

});
