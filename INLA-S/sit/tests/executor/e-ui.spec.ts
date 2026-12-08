import type { Page } from "@playwright/test";
import { test, expect, useSitCustomer } from "../../lib/sale-submit.ts";
import { apiCall, pageAs } from "../../lib/fixtures.ts";
import { NetLog } from "../../lib/net.ts";
import { RUN_TAG } from "../../lib/app.ts";
import type { ExecutorSaveRequest } from "../../lib/api/index.ts";
import {
  createExecutorQuotation,
  prepared,
  readExecutor,
  rndDieCost,
  rndPlateCost,
  rolePage,
  workflowStatusOf,
} from "../../lib/executor.ts";

/**
 * EXEC-E. Form Tổng hợp trên UI (`/quotations/{code}/consolidation`, QUO-08), testid `executor-*` theo frontend.
 * Mỗi case một báo giá 2 SKU ở `executor_consolidation`, dựng song song một lần trong `beforeAll`.
 * Case điền form qua UI: 45 giây.
 */
test.describe.configure({ timeout: 45_000 });
const sit = useSitCustomer();
const KEYS = ["e1", "e2", "e3", "e4"] as const;
type Key = (typeof KEYS)[number];
const data = prepared(async (browser, codes) => {
  const list = await Promise.all(KEYS.map((k) => createExecutorQuotation(browser, sit(), codes, `${RUN_TAG} EXEC-${k.toUpperCase()}`, [3, 5])));
  return Object.fromEntries(KEYS.map((k, i) => [k, list[i]])) as Record<Key, string>;
});
const q = (key: Key) => data()[key];

const GET_LINE_ANY = /\/line-items\/\d+\/executor$/;
const GET_FILES = /\/quotations\/[^/]+\/attachments$/;
const PUT_CONSOLIDATION = /\/executor\/consolidation$/;
const COMPLETE = /\/tasks\/executor_consolidation\/complete$/;
const money = (n: number) => n.toLocaleString("vi-VN");

async function openPage(page: Page, code: string): Promise<void> {
  await page.goto(`/quotations/${code}/consolidation`);
  await expect(page.getByTestId("executor-line-1")).toBeVisible({ timeout: 15_000 });
}

/** Mở dòng `n`, chờ dữ liệu EXECUTOR tải xong (khối tệp EXECUTOR chỉ hiện khi dòng đã tải), không lỗi tải. */
async function openLine(page: Page, n: number): Promise<void> {
  await page.getByTestId(`executor-line-${n}`).getByRole("button", { name: `Mở rộng dòng ${n}` }).click();
  await expect(page.getByTestId(`executor-line-form-${n}`)).toBeVisible();
  await expect(page.getByTestId(`executor-attachments-${n}`)).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId(`executor-line-error-${n}`), `dòng ${n} không lỗi tải`).toHaveCount(0);
}

test.describe("EXEC-E. Form Tổng hợp trên UI", () => {
  test("EXEC-E1 chi phí R&D hiện trên hàng SKU ngay khi mở trang; mở dòng không GET dữ liệu dòng, chỉ GET tệp của báo giá một lần cho cả tab", async ({ browser }) => {
    const code = q("e1");
    const exec = await pageAs(browser, "executor");
    try {
      const net = new NetLog(exec.page);
      await openPage(exec.page, code);
      // Chi phí bản in / khuôn bế nằm trên hàng SKU (từ `GET /quotations/{code}`), chưa mở dòng nào đã hiện.
      for (const n of [1, 2]) {
        await expect.soft(exec.page.getByTestId(`executor-plate-cost-${n}`), `bản in dòng ${n}`).toHaveText(money(rndPlateCost(n)));
        await expect.soft(exec.page.getByTestId(`executor-die-cost-${n}`), `khuôn bế dòng ${n}`).toHaveText(money(rndDieCost(n)));
      }
      expect(net.api("GET", GET_LINE_ANY), "chưa mở dòng → không GET dòng").toHaveLength(0);
      expect(net.api("GET", GET_FILES), "chưa mở dòng → chưa GET tệp").toHaveLength(0);
      await openLine(exec.page, 1);
      expect.soft(net.api("GET", GET_FILES), "mở dòng 1 → GET tệp một lần").toHaveLength(1);
      await expect.soft(exec.page.getByTestId("executor-line-form-1"), "phần mở rộng không lặp chi phí").not.toContainText("Chi phí");
      // Ô Price nằm trên hàng SKU, phần mở rộng không còn ô Price.
      await expect.soft(exec.page.getByTestId("executor-line-1").getByTestId("executor-unit-price-1"), "Price trên hàng SKU").toBeVisible();
      await expect.soft(exec.page.getByTestId("executor-line-form-1").getByTestId("executor-unit-price-1"), "phần mở rộng không có Price").toHaveCount(0);
      // Từ chối là icon «−» trên hàng SKU, không còn trong phần mở rộng.
      await expect.soft(exec.page.getByTestId("executor-line-1").getByTestId("executor-reject-1"), "Từ chối trên hàng SKU").toHaveText("−");
      await expect.soft(exec.page.getByTestId("executor-line-form-1").getByRole("button", { name: /Từ chối/ }), "phần mở rộng không có Từ chối").toHaveCount(0);
      // Phần mở rộng không còn ô Remark / Lý do từ chối (chỉ còn tệp đính kèm).
      await expect.soft(exec.page.getByTestId("executor-line-remark-1"), "không còn ô Remark").toHaveCount(0);
      await expect.soft(exec.page.getByTestId("executor-line-form-1").getByRole("textbox"), "phần mở rộng không có ô nhập chữ").toHaveCount(0);
      for (const id of ["executor-vat-rate", "executor-payment-terms", "executor-delivery-terms", "executor-consolidation-note"]) {
        await expect.soft(exec.page.getByTestId(id), id).toBeVisible();
      }
      await expect.soft(exec.page.getByTestId("executor-vat-rate"), "VAT mặc định 10").toHaveValue("10");
      await openLine(exec.page, 2);
      expect.soft(net.api("GET", GET_FILES), "mở dòng 2 → không GET tệp lại").toHaveLength(1);
      expect.soft(net.api("GET", GET_LINE_ANY), "mở dòng không GET dữ liệu dòng").toHaveLength(0);
    } finally {
      await exec.close();
    }
  });

  test("EXEC-E2 Lưu chỉ bật khi dirty; Lưu không kiểm luật (giá 0 lưu được); một PUT, dòng sửa true, dòng khác false", async ({ browser }) => {
    const code = q("e2");
    const exec = await pageAs(browser, "executor");
    try {
      const page = exec.page;
      await openPage(page, code);
      await openLine(page, 1);
      const save = page.getByTestId("executor-save");
      const complete = page.getByTestId("executor-complete");
      await expect(save, "chưa sửa → tắt").toBeDisabled();
      await expect(complete, "chưa có giá → Hoàn thành tắt").toBeDisabled();
      await expect(page.getByText("Chưa hoàn thành được"), "không còn danh sách lỗi dưới form").toHaveCount(0);

      await page.getByTestId("executor-unit-price-1").fill("123");
      await expect(save).toBeEnabled();
      await page.getByTestId("executor-unit-price-1").fill("");
      await expect(save, "về giá trị cũ → hết dirty").toBeDisabled();

      await page.getByTestId("executor-unit-price-1").fill("0");
      await expect(page.getByTestId("executor-unit-price-1"), "giá 0 → ô Price tô đỏ").toHaveAttribute("aria-invalid", "true");
      await expect(save, "ô đỏ vẫn Lưu được").toBeEnabled();
      await expect(complete, "giá 0 → Hoàn thành vẫn tắt").toBeDisabled();
      const net = new NetLog(page);
      const response = page.waitForResponse((r) => r.request().method() === "PUT" && PUT_CONSOLIDATION.test(new URL(r.url()).pathname));
      await save.click();
      const res = await response;
      expect(res.status(), "PUT consolidation").toBe(200);
      const sent = res.request().postDataJSON() as ExecutorSaveRequest;
      expect.soft(sent.lineItems.map((l) => [l.lineNumber, l.includesExecutorDetail])).toEqual([
        [1, true],
        [2, false],
      ]);
      expect.soft(sent.lineItems[0].unitPrice).toBe(0);
      await expect(save, "Lưu xong hết dirty").toBeDisabled();
      expect.soft(net.api("PUT", PUT_CONSOLIDATION), "đúng một PUT").toHaveLength(1);
      expect.soft(net.api("POST", COMPLETE), "Lưu không Hoàn thành").toHaveLength(0);
      expect((await readExecutor(await rolePage(browser, "executor"), code, 1)).unitPrice, "API giá 0").toBe(0);
      expect(await workflowStatusOf(await rolePage(browser, "executor"), code)).toBe("executor_consolidation");
    } finally {
      await exec.close();
    }
  });

  test("EXEC-E3 Từ chối → ô Price thành ô Lý do từ chối trên hàng (tô đỏ, Hoàn thành tắt) → nhập lý do → bật → Hoàn thành → approved, về danh sách; Bỏ từ chối được", async ({ browser }) => {
    const code = q("e3");
    const exec = await pageAs(browser, "executor");
    try {
      const page = exec.page;
      await openPage(page, code);
      await openLine(page, 1);
      await openLine(page, 2);
      const complete = page.getByTestId("executor-complete");
      await page.getByTestId("executor-unit-price-1").fill("5200");

      await page.getByTestId("executor-unit-price-2").fill("100");
      await page.getByTestId("executor-reject-2").click();
      await expect(page.getByTestId("executor-unit-price-2"), "từ chối → ô Price biến mất").toHaveCount(0);
      await expect(page.getByTestId("executor-line-2").getByTestId("executor-rejection-reason-2"), "ô lý do trên hàng SKU").toBeVisible();
      await expect(page.getByTestId("executor-rejection-reason-2"), "thiếu lý do → tô đỏ").toHaveAttribute("aria-invalid", "true");
      await expect(page.getByTestId("executor-line-form-2").getByTestId("executor-rejection-reason-2"), "không nằm trong phần mở rộng").toHaveCount(0);
      await expect(complete, "từ chối thiếu lý do → tắt").toBeDisabled();

      // Bỏ từ chối rồi từ chối lại: giá bị xóa khi từ chối, lý do bị xóa khi bỏ từ chối.
      await page.getByTestId("executor-rejection-reason-2").fill("tạm");
      await page.getByTestId("executor-unreject-2").click();
      await expect(page.getByTestId("executor-rejection-reason-2")).toHaveCount(0);
      await expect(page.getByTestId("executor-unit-price-2"), "bỏ từ chối → giá trống").toHaveValue("");
      await page.getByTestId("executor-reject-2").click();
      await expect(page.getByTestId("executor-rejection-reason-2"), "lý do cũ đã xóa").toHaveValue("");

      await page.getByTestId("executor-rejection-reason-2").fill("E3 không đủ năng lực dòng hai");
      await expect(complete).toBeEnabled();
      await expect(page.getByTestId("executor-complete-hint")).toHaveCount(0);
      const put = page.waitForResponse((r) => r.request().method() === "PUT" && PUT_CONSOLIDATION.test(new URL(r.url()).pathname));
      const done = page.waitForResponse((r) => r.request().method() === "POST" && COMPLETE.test(new URL(r.url()).pathname));
      await complete.click();
      expect((await put).status(), "Hoàn thành lưu thay đổi trước").toBe(200);
      expect((await done).status(), "complete").toBe(200);

      const api = await rolePage(browser, "executor");
      expect(await workflowStatusOf(api, code)).toBe("approved");
      expect.soft(await readExecutor(api, code, 1)).toMatchObject({ unitPrice: 5200, rejected: false });
      expect.soft(await readExecutor(api, code, 2)).toMatchObject({ rejected: true, rejectionReason: "E3 không đủ năng lực dòng hai" });
      // Hoàn thành xong → về danh sách báo giá; mở lại tab Tổng hợp thì chỉ đọc.
      await expect(page, "về danh sách báo giá").toHaveURL(/\/quotations$/);
      await page.goto(`/quotations/${code}/consolidation`);
      await expect(page.getByTestId("executor-line-1")).toBeVisible({ timeout: 15_000 });
      await expect(page.getByTestId("executor-save"), "sau Hoàn thành chỉ đọc").toHaveCount(0);
    } finally {
      await exec.close();
    }
  });

  test("EXEC-E4 @role role khác chỉ đọc (không Lưu / Hoàn thành / Từ chối, giá không phải ô nhập); báo cáo không còn Tổng giá trị Won", async ({ browser }) => {
    const code = q("e4");
    await saveE4(browser, code);
    for (const role of ["qa", "admin"] as const) {
      const s = await pageAs(browser, role);
      try {
        await openPage(s.page, code);
        await openLine(s.page, 1);
        await expect.soft(s.page.getByTestId("executor-unit-price-1"), `${role} thấy giá`).toHaveText(money(777));
        expect.soft(await s.page.getByTestId("executor-unit-price-1").evaluate((el) => el.tagName), `${role} giá không phải ô nhập`).not.toBe("INPUT");
        for (const id of ["executor-save", "executor-complete", "executor-reject-1"]) {
          await expect.soft(s.page.getByTestId(id), `${role} không có ${id}`).toHaveCount(0);
        }
      } finally {
        await s.close();
      }
    }
    const admin = await pageAs(browser, "admin");
    try {
      await admin.page.goto("/reports/business");
      await expect(admin.page.getByText("Thành công (Won)").first()).toBeVisible({ timeout: 15_000 });
      await expect.soft(admin.page.getByText("Tổng giá trị Won")).toHaveCount(0);
      const res = await apiCall(admin.page, "GET", "/reports/business");
      expect.soft(res.status).toBe(200);
      expect.soft(JSON.stringify(res.json), "API không còn totalWonValue").not.toContain("totalWonValue");
    } finally {
      await admin.close();
    }
  });
});

async function saveE4(browser: import("@playwright/test").Browser, code: string): Promise<void> {
  const res = await apiCall(await rolePage(browser, "executor"), "PUT", `/quotations/${code}/executor/consolidation`, {
    vatRate: 10,
    lineItems: [{ lineNumber: 1, unitPrice: 777 }, { lineNumber: 2, includesExecutorDetail: false }],
  });
  expect(res.status, JSON.stringify(res.json)).toBe(200);
}
