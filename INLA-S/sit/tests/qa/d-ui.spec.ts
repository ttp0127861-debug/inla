import type { Locator, Page } from "@playwright/test";
import { test, expect, useSitCustomer } from "../../lib/sale-submit.ts";
import { pageAs } from "../../lib/fixtures.ts";
import { NetLog } from "../../lib/net.ts";
import { apiSession, prepared } from "../../lib/prepare.ts";
import type { Role } from "../../lib/accounts.ts";
import {
  bodyFor,
  createQaQuotations,
  fullQa,
  readQa,
  saveQaOk,
} from "../../lib/qa.ts";
import type { QaLineItemInput } from "../../lib/api/index.ts";

/**
 * QA-D. Form QA trên UI (`/quotations/{code}/qa`, QUO-06): testid theo `frontend` (commit 482ebf8).
 * Đếm request bằng listener (`NetLog`), chờ response thay vì chờ thời gian.
 */
const sit = useSitCustomer();
/** Mỗi case một báo giá riêng (tên case → số lớp từng dòng), dựng song song một lần trong `beforeAll`. */
const SPECS: Record<string, readonly number[]> = {
  "QA-D3": [3, 5],
  "QA-D9": [3],
};
const data = prepared((browser, codes) => createQaQuotations(browser, sit(), codes, SPECS));
const q = (key: string) => data()[key];
const PUT_QA = /\/quotations\/[^/]+\/qa$/;

async function openQaPage(page: Page, code: string): Promise<void> {
  await page.goto(`/quotations/${code}/qa`);
  await expect(page.getByTestId("qa-line-1")).toBeVisible({ timeout: 15_000 });
}

/**
 * Mở dòng `n` và phần «Phân tích QA»; chờ dữ liệu dòng tải xong (Sales + QA). Trong lúc tải body có `aria-busy`
 * và chỉ có shimmer, không ô nhập — gõ trước khi tải xong là không thể, nên chờ `aria-busy` hết là đủ, không chờ giờ.
 */
async function openLine(page: Page, n: number): Promise<Locator> {
  await page.getByTestId(`qa-line-${n}`).getByRole("button", { name: `Mở rộng dòng ${n}` }).click();
  const body = page.getByTestId(`qa-line-body-${n}`);
  await expect(body).toBeVisible();
  await page.getByTestId(`qa-analysis-toggle-${n}`).click();
  await expect(body, `dòng ${n} tải xong`).not.toHaveAttribute("aria-busy", "true", { timeout: 15_000 });
  await expect(page.getByTestId(`qa-line-error-${n}`), `dòng ${n} không lỗi tải`).toHaveCount(0);
  await expect(page.getByTestId(`qa-field-runBurstStandard-${n}`)).toBeVisible();
  return body;
}

const field = (page: Page, key: string, n: number) => page.getByTestId(`qa-field-${key}-${n}`);
const input = (page: Page, key: string, n: number) => field(page, key, n).locator("input, textarea");

/** Điền đủ bộ giấy 1 của dòng `n` (N lớp) trên UI. */
async function fillPaper(page: Page, n: number, layers: number, tag: string): Promise<void> {
  for (let l = 1; l <= layers; l++) {
    await page.getByTestId(`qa-paper-type-${n}-1-${l}`).fill(`${tag}${l}`);
    await page.getByTestId(`qa-paper-weight-${n}-1-${l}`).fill(String(100 + l));
  }
}

/** Bấm Lưu và chờ response PUT /qa; trả body đã gửi. */
async function saveAndWait(page: Page): Promise<{ lineItems: QaLineItemInput[] }> {
  const response = page.waitForResponse((r) => r.request().method() === "PUT" && PUT_QA.test(new URL(r.url()).pathname));
  await page.getByTestId("qa-save").click();
  const res = await response;
  expect(res.status(), "PUT /qa").toBe(200);
  return res.request().postDataJSON() as { lineItems: QaLineItemInput[] };
}

const lineFlags = (body: { lineItems: QaLineItemInput[] }) => body.lineItems.map((l) => [l.lineNumber, l.includesQaDetail]);

test.describe("QA-D. Form QA trên UI", () => {
  test("QA-D3 prefill từ Sales, Lưu bật; lưu một PUT (dòng sửa true, dòng khác false) → tải lại vẫn còn, API khớp", async ({ browser }) => {
    const code = q("QA-D3");
    const qa = await pageAs(browser, "qa");
    try {
      // Dòng 2 đã có QA (không dirty); dòng 1 chưa có QA → prefill.
      await saveQaOk(qa.page, code, bodyFor(2, [fullQa(2, 5)]));
      const net = new NetLog(qa.page);
      await openQaPage(qa.page, code);
      await openLine(qa.page, 1);
      await expect(field(qa.page, "runMoistureResistance", 1).locator("select")).toHaveValue("Chống thấm 2 mặt");
      await expect(input(qa.page, "runMoistureResistanceTc", 1)).toHaveValue("140");
      await expect(input(qa.page, "runCompressionStandard", 1)).toHaveValue("5");
      await expect(input(qa.page, "runWeightLimitStandard", 1)).toHaveValue("250");
      await expect(qa.page.getByTestId("qa-save"), "prefill tính là dirty").toBeEnabled();

      await input(qa.page, "runBurstStandard", 1).fill("D3 bục");
      await fillPaper(qa.page, 1, 3, "D3-");
      const mark = net.mark();
      const sent = await saveAndWait(qa.page);
      expect(net.api("PUT", PUT_QA, mark), "đúng một PUT /qa").toHaveLength(1);
      expect(net.api("PUT", /\/line-items\//, mark), "không PUT theo dòng").toHaveLength(0);
      expect(lineFlags(sent)).toEqual([
        [1, true],
        [2, false],
      ]);
      expect(sent.lineItems[1]).toEqual({ lineNumber: 2, includesQaDetail: false });
      await expect(qa.page, "Lưu xong về menu công việc").toHaveURL(/\/tasks/);

      const api = await readQa(qa.page, code, 1);
      expect(api.runBurstStandard).toBe("D3 bục");
      expect(api.runCompressionStandard).toBe("5");
      expect(api.runMoistureResistance).toBe("Chống thấm 2 mặt");
      expect(Number(api.runMoistureResistanceTc)).toBe(140);
      expect(api.runPaperStructures?.[0].paperTypes?.slice(0, 3)).toEqual(["D3-1", "D3-2", "D3-3"]);

      await openQaPage(qa.page, code);
      await expect(qa.page.getByTestId("qa-line-1")).toBeVisible({ timeout: 15_000 });
      await openLine(qa.page, 1);
      await expect(input(qa.page, "runBurstStandard", 1)).toHaveValue("D3 bục");
      await expect(qa.page.getByTestId("qa-paper-type-1-1-3")).toHaveValue("D3-3");
      await expect(qa.page.getByTestId("qa-save")).toBeDisabled();
    } finally {
      await qa.close();
    }
  });

  // Từng role: UT QuoteQaPage.test.tsx (testid theo chế độ) + routeAccess.test.ts; SIT chỉ nối dây thật với R&D (role còn lại của tab QA/R&D).
  const VIEWERS: Role[] = ["rnd"];
  for (const role of VIEWERS) {
    test(`QA-D9 @role ${role} chỉ xem form QA: không ô nhập, không thêm/xóa bộ giấy`, async ({ browser }) => {
      const code = q("QA-D9");
      const qa = await apiSession(browser, "qa");
      // Lưu idempotent: case của role đầu ghi, các case sau không đổi gì.
      await saveQaOk(qa.page, code, bodyFor(1, [fullQa(1, 3, { tag: "D9" })]));
      const as = await pageAs(browser, role);
      try {
        await openQaPage(as.page, code);
        const body = await openLine(as.page, 1);
        await expect.soft(body.locator("input, select, textarea"), "không ô nhập QA").toHaveCount(0);
        await expect.soft(as.page.getByTestId("qa-paper-add-1")).toHaveCount(0);
        await expect.soft(as.page.getByTestId("qa-paper-type-1-1-1"), "thấy giá trị đã lưu").toHaveText("A1");
        await expect.soft(field(as.page, "runBurstStandard", 1)).toContainText("D9 bục 1");
      } finally {
        await as.close();
      }
    });
  }
});
