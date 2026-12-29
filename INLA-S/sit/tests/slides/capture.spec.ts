import { mkdirSync } from "node:fs";
import { join, resolve } from "node:path";
import type { Page } from "@playwright/test";
import { test, expect, apiCall, pageAs } from "../../lib/fixtures.ts";
import type { Quotation } from "../../lib/api/index.ts";

/**
 * Chụp màn hình cho slide trình khách (project `slides`, không phải SIT): form QA - R&D đang mở và hai tab báo cáo.
 * Chỉ mở trang và bấm mở dòng, không lưu, không gửi. Kết quả: $SLIDE_SHOTS_DIR (mặc định slide-shots/).
 */
const OUT = resolve(process.env.SLIDE_SHOTS_DIR || "slide-shots");
test.beforeAll(() => mkdirSync(OUT, { recursive: true }));

async function loaded(page: Page) {
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.waitForTimeout(3_000);
}

/** Số ô có giá trị trong một response, để chọn báo giá có dữ liệu R&D đầy đủ nhất. */
function filled(value: unknown): number {
  if (value === null || value === undefined || value === "") return 0;
  if (typeof value === "object") return Object.values(value as object).reduce<number>((n, v) => n + filled(v), 0);
  return 1;
}

test("chi tiết báo giá, form R&D đang mở", async ({ browser }) => {
  const { page, close } = await pageAs(browser, "admin");
  try {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/profile");
    let best: { code: string; score: number } | null = null;
    for (const status of ["approved", "closed", "executor_consolidation"]) {
      const list = await apiCall(page, "GET", `/quotations?workflowStatus=${status}&page=1&pageSize=15`);
      for (const q of (list.json as { quotations?: Quotation[] }).quotations ?? []) {
        if (!q.code) continue;
        const rnd = await apiCall(page, "GET", `/quotations/${q.code}/line-items/1/rnd`);
        const score = rnd.status === 200 ? filled(rnd.json) : 0;
        if (!best || score > best.score) best = { code: q.code, score };
      }
      if (best) break;
    }
    expect(best, "không có báo giá đã qua bước R&D").not.toBeNull();
    await page.goto(`/quotations/${best!.code}/qa`);
    await loaded(page);
    const toggle = page.getByRole("button", { name: "Mở rộng dòng 1", exact: true });
    await toggle.click();
    await loaded(page);
    // Trong dòng còn hai mục đóng sẵn «Phân tích QA» / «Phân tích R&D»: mở mục R&D.
    const section = page.getByRole("button", { name: /Phân tích R&D/ }).first();
    await section.click();
    await loaded(page);
    await page.screenshot({ path: join(OUT, "rnd-form-full.png"), fullPage: true });
    // Đưa tiêu đề mục R&D lên gần đầu khung nhìn để form nằm trong ảnh.
    await section.evaluate((el) => el.scrollIntoView({ block: "start" }));
    await page.mouse.wheel(0, -200);
    await page.waitForTimeout(1_000);
    await page.screenshot({ path: join(OUT, "rnd-form.png") });
  } finally {
    await close();
  }
});

for (const [name, path] of [
  ["hieu-suat", "/reports/departments"],
  ["kinh-doanh", "/reports/business"],
] as const) {
  test(`báo cáo ${name}`, async ({ browser }) => {
    const { page, close } = await pageAs(browser, "admin");
    try {
      await page.setViewportSize({ width: 1440, height: 1200 });
      await page.goto(path);
      await loaded(page);
      await page.screenshot({ path: join(OUT, `${name}.png`) });
      await page.screenshot({ path: join(OUT, `${name}-full.png`), fullPage: true });
    } finally {
      await close();
    }
  });
}
