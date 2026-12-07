import type { Locator, Page } from "@playwright/test";
import { test, expect, useSitCustomer } from "../../lib/sale-submit.ts";
import { pageAs } from "../../lib/fixtures.ts";
import { NetLog } from "../../lib/net.ts";
import { RUN_TAG } from "../../lib/app.ts";
import type { Role } from "../../lib/accounts.ts";
import {
  bodyFor,
  createQaQuotation,
  fullQa,
  MOISTURE_NONE,
  MOISTURE_VALUES,
  QA_LAYERS,
  QA_MAX_SETS,
  readQa,
  salesPaper,
  saveQaOk,
} from "../../lib/qa.ts";
import type { QaLineItemInput } from "../../lib/api/index.ts";

/**
 * QA-D. Form QA trên UI (`/quotations/{code}/qa`, QUO-06): testid theo `frontend` (commit 482ebf8).
 * Đếm request bằng listener (`NetLog`), chờ response thay vì chờ thời gian.
 */
const sit = useSitCustomer();
const PUT_QA = /\/quotations\/[^/]+\/qa$/;

async function openQaPage(page: Page, code: string): Promise<void> {
  await page.goto(`/quotations/${code}/qa`);
  await expect(page.getByTestId("qa-line-1")).toBeVisible({ timeout: 30_000 });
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
  await expect(body, `dòng ${n} tải xong`).not.toHaveAttribute("aria-busy", "true", { timeout: 30_000 });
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
  test("QA-D1 QA thấy đúng field; không field đã bỏ, không Hoàn thành, không upload", async ({ browser, tracked }) => {
    const code = await createQaQuotation(browser, sit(), tracked, `${RUN_TAG} QA-D1`, [3]);
    const qa = await pageAs(browser, "qa");
    try {
      await openQaPage(qa.page, code);
      const body = await openLine(qa.page, 1);
      for (const key of [
        "runBurstStandard",
        "runCompressionStandard",
        "runWeightLimitStandard",
        "runEdgeCrushStandard",
        "runSlipAngleStandard",
        "runMoistureResistance",
        "runMoistureResistanceTc",
        "runQaNote",
      ]) {
        await expect.soft(field(qa.page, key, 1), key).toBeVisible();
      }
      await expect(qa.page.getByTestId("qa-paper-set-1-1")).toBeVisible();
      for (const text of [/Kết quả đánh giá chất lượng/, /Yêu cầu chất lượng/, /KCG/]) {
        await expect.soft(qa.page.getByText(text), String(text)).toHaveCount(0);
      }
      await expect(qa.page.getByRole("button", { name: /hoàn thành/i })).toHaveCount(0);
      await expect(qa.page.locator('input[type="file"]'), "QA không upload").toHaveCount(0);
      await expect(body.locator('input[type="file"]')).toHaveCount(0);
    } finally {
      await qa.close();
    }
  });

  test("QA-D2 mỗi dòng hiện đúng N cột lớp giấy (N = 2, 3, 5, 7)", async ({ browser, tracked }) => {
    const code = await createQaQuotation(browser, sit(), tracked, `${RUN_TAG} QA-D2`);
    const qa = await pageAs(browser, "qa");
    try {
      await openQaPage(qa.page, code);
      for (const [i, n] of QA_LAYERS.entries()) {
        const line = i + 1;
        await openLine(qa.page, line);
        await expect.soft(qa.page.getByTestId(`qa-paper-type-${line}-1-${n}`), `dòng ${line} có lớp ${n}`).toBeVisible();
        await expect.soft(qa.page.getByTestId(`qa-paper-weight-${line}-1-${n}`)).toBeVisible();
        await expect.soft(qa.page.getByTestId(`qa-paper-type-${line}-1-${n + 1}`), `dòng ${line} không có lớp ${n + 1}`).toHaveCount(0);
        await expect.soft(qa.page.getByTestId(`qa-paper-weight-${line}-1-${n + 1}`)).toHaveCount(0);
      }
    } finally {
      await qa.close();
    }
  });

  test("QA-D3 prefill từ Sales, Lưu bật; lưu một PUT (dòng sửa true, dòng khác false) → tải lại vẫn còn, API khớp", async ({ browser, tracked }) => {
    const code = await createQaQuotation(browser, sit(), tracked, `${RUN_TAG} QA-D3`, [3, 5]);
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
      await expect(qa.page.getByTestId("qa-save"), "Lưu xong hết dirty").toBeDisabled();

      const api = await readQa(qa.page, code, 1);
      expect(api.runBurstStandard).toBe("D3 bục");
      expect(api.runCompressionStandard).toBe("5");
      expect(api.runMoistureResistance).toBe("Chống thấm 2 mặt");
      expect(Number(api.runMoistureResistanceTc)).toBe(140);
      expect(api.runPaperStructures?.[0].paperTypes?.slice(0, 3)).toEqual(["D3-1", "D3-2", "D3-3"]);

      await qa.page.reload();
      await expect(qa.page.getByTestId("qa-line-1")).toBeVisible({ timeout: 30_000 });
      await openLine(qa.page, 1);
      await expect(input(qa.page, "runBurstStandard", 1)).toHaveValue("D3 bục");
      await expect(qa.page.getByTestId("qa-paper-type-1-1-3")).toHaveValue("D3-3");
      await expect(qa.page.getByTestId("qa-save")).toBeDisabled();
    } finally {
      await qa.close();
    }
  });

  test("QA-D4 dirty: sửa → Lưu bật, sửa về cũ → tắt; lưu đúng một PUT, chỉ dòng sửa true", async ({ browser, tracked }) => {
    const code = await createQaQuotation(browser, sit(), tracked, `${RUN_TAG} QA-D4`, [2, 3]);
    const qa = await pageAs(browser, "qa");
    try {
      await saveQaOk(qa.page, code, { lineItems: [fullQa(1, 2), fullQa(2, 3)] });
      const net = new NetLog(qa.page);
      await openQaPage(qa.page, code);
      await openLine(qa.page, 2);
      const save = qa.page.getByTestId("qa-save");
      await expect(save).toBeDisabled();
      await input(qa.page, "runSlipAngleStandard", 2).fill("D4 góc");
      await expect(save).toBeEnabled();
      await input(qa.page, "runSlipAngleStandard", 2).fill("Q góc 2");
      await expect(save, "về giá trị cũ → hết dirty").toBeDisabled();
      await input(qa.page, "runSlipAngleStandard", 2).fill("D4 góc");
      const mark = net.mark();
      const sent = await saveAndWait(qa.page);
      expect(net.api("PUT", PUT_QA, mark)).toHaveLength(1);
      expect(lineFlags(sent)).toEqual([
        [1, false],
        [2, true],
      ]);
      expect((await readQa(qa.page, code, 2)).runSlipAngleStandard).toBe("D4 góc");
    } finally {
      await qa.close();
    }
  });

  test("QA-D5 dữ liệu sai → bấm Lưu hiện lỗi, 0 PUT, API không đổi", async ({ browser, tracked }) => {
    const code = await createQaQuotation(browser, sit(), tracked, `${RUN_TAG} QA-D5`, [3]);
    const qa = await pageAs(browser, "qa");
    try {
      await saveQaOk(qa.page, code, bodyFor(1, [fullQa(1, 3)]));
      const before = await readQa(qa.page, code, 1);
      const net = new NetLog(qa.page);
      await openQaPage(qa.page, code);
      await openLine(qa.page, 1);
      await input(qa.page, "runBurstStandard", 1).fill("");
      await qa.page.getByTestId("qa-paper-weight-1-1-2").fill("");
      const mark = net.mark();
      await qa.page.getByTestId("qa-save").click();
      const banner = qa.page.getByTestId("qa-error-banner");
      await expect(banner).toContainText("Dòng 1 — Nhập Bục");
      // Validation chạy trước PUT: banner đã hiện nghĩa là lần Lưu này đã dừng.
      expect(net.api("PUT", PUT_QA, mark), "UI chặn → 0 PUT /qa").toHaveLength(0);
      expect(await readQa(qa.page, code, 1)).toEqual(before);
    } finally {
      await qa.close();
    }
  });

  test("QA-D6 đủ 5 bộ → nút thêm tắt; bộ cuối không có nút Xóa", async ({ browser, tracked }) => {
    const code = await createQaQuotation(browser, sit(), tracked, `${RUN_TAG} QA-D6`, [2, 2]);
    const qa = await pageAs(browser, "qa");
    try {
      await saveQaOk(qa.page, code, { lineItems: [fullQa(1, 2, { sets: QA_MAX_SETS }), fullQa(2, 2)] });
      await openQaPage(qa.page, code);
      await openLine(qa.page, 1);
      await expect(qa.page.getByTestId(`qa-paper-set-1-${QA_MAX_SETS}`)).toBeVisible();
      await expect(qa.page.getByTestId("qa-paper-add-1"), "đủ 5 bộ").toBeDisabled();

      await openLine(qa.page, 2);
      await expect(qa.page.getByTestId("qa-paper-remove-2-1"), "bộ duy nhất không xóa được").toHaveCount(0);
      await qa.page.getByTestId("qa-paper-add-2").click();
      await expect(qa.page.getByTestId("qa-paper-set-2-2")).toBeVisible();
      await expect(qa.page.getByTestId("qa-paper-remove-2-1")).toBeVisible();
      await qa.page.getByTestId("qa-paper-remove-2-2").click();
      await expect(qa.page.getByTestId("qa-paper-set-2-2")).toHaveCount(0);
      await expect(qa.page.getByTestId("qa-paper-remove-2-1")).toHaveCount(0);
    } finally {
      await qa.close();
    }
  });

  test("QA-D7 Chống thấm đúng 4 lựa chọn; Không chống thấm → ô TC chỉ xem, lưu TC null", async ({ browser, tracked }) => {
    const code = await createQaQuotation(browser, sit(), tracked, `${RUN_TAG} QA-D7`, [3]);
    const qa = await pageAs(browser, "qa");
    try {
      await saveQaOk(qa.page, code, bodyFor(1, [fullQa(1, 3)]));
      await openQaPage(qa.page, code);
      await openLine(qa.page, 1);
      const select = field(qa.page, "runMoistureResistance", 1).locator("select");
      expect(await select.locator("option").allTextContents()).toEqual([...MOISTURE_VALUES]);
      await select.selectOption(MOISTURE_NONE);
      await expect(input(qa.page, "runMoistureResistanceTc", 1), "TC không còn ô nhập").toHaveCount(0);
      await expect(field(qa.page, "runMoistureResistanceTc", 1)).toContainText("—");
      const sent = await saveAndWait(qa.page);
      expect(sent.lineItems[0].runMoistureResistanceTc ?? null).toBeNull();
      const api = await readQa(qa.page, code, 1);
      expect(api.runMoistureResistance).toBe(MOISTURE_NONE);
      expect(api.runMoistureResistanceTc ?? null).toBeNull();
    } finally {
      await qa.close();
    }
  });

  test("QA-D10 dòng đang tải (giữ GET QA): shimmer, không ô nhập, ⓘ chưa bấm được; về xong mới sửa → Lưu bật", async ({ browser, tracked }) => {
    const code = await createQaQuotation(browser, sit(), tracked, `${RUN_TAG} QA-D10`, [3]);
    const qa = await pageAs(browser, "qa");
    try {
      await saveQaOk(qa.page, code, bodyFor(1, [fullQa(1, 3)]));
      // Giữ GET QA của dòng 1 tới khi test thả: trạng thái «đang tải» kéo dài bao lâu cũng được, không phụ thuộc mạng.
      let release!: () => void;
      const gate = new Promise<void>((resolve) => (release = resolve));
      let held!: () => void;
      const requested = new Promise<void>((resolve) => (held = resolve));
      await qa.page.route(`**/quotations/${code}/line-items/1/qa`, async (route) => {
        if (route.request().method() !== "GET") return route.continue();
        held();
        await gate;
        await route.continue();
      });
      await openQaPage(qa.page, code);
      await qa.page.getByTestId("qa-line-1").getByRole("button", { name: "Mở rộng dòng 1" }).click();
      await requested;
      const body = qa.page.getByTestId("qa-line-body-1");
      await qa.page.getByTestId("qa-analysis-toggle-1").click();
      await expect(body).toHaveAttribute("aria-busy", "true");
      await expect(body.locator("input, select, textarea"), "đang tải: không ô nhập").toHaveCount(0);
      await expect(qa.page.getByTestId("qa-paper-info-1-1"), "ⓘ hiện ngay").toBeVisible();
      await expect(qa.page.getByTestId("qa-paper-info-1-1"), "ⓘ chưa bấm được").toBeDisabled();
      await expect(qa.page.getByTestId("qa-save")).toBeDisabled();

      release();
      await expect(body).not.toHaveAttribute("aria-busy", "true", { timeout: 30_000 });
      await expect(input(qa.page, "runSlipAngleStandard", 1)).toHaveValue("Q góc 1");
      await expect(qa.page.getByTestId("qa-paper-info-1-1")).toBeEnabled();
      await input(qa.page, "runSlipAngleStandard", 1).fill("D10 góc");
      await expect(qa.page.getByTestId("qa-save"), "sửa sau khi tải → dirty").toBeEnabled();
      const sent = await saveAndWait(qa.page);
      expect(lineFlags(sent)).toEqual([[1, true]]);
      expect((await readQa(qa.page, code, 1)).runSlipAngleStandard).toBe("D10 góc");
    } finally {
      await qa.close();
    }
  });

  for (const role of ["qa", "rnd"] as const) {
    test(`QA-D8 ⓘ kết cấu giấy (N chuỗi Sales) và ⓘ Chống thấm hiện ở chế độ ${role === "qa" ? "sửa" : "xem"} (${role})`, async ({ browser, tracked }) => {
      const code = await createQaQuotation(browser, sit(), tracked, `${RUN_TAG} QA-D8 ${role}`);
      const as = await pageAs(browser, role);
      try {
        await openQaPage(as.page, code);
        for (const [i, n] of QA_LAYERS.entries()) {
          const line = i + 1;
          await openLine(as.page, line);
          const sales = Array.from({ length: n }, (_, l) => `Lớp ${l + 1}: ${salesPaper(l + 1)}`).join(" · ");
          await expect.soft(as.page.getByTestId(`qa-paper-info-${line}-1`), `dòng ${line}`).toHaveAttribute(
            "aria-label",
            `Kết cấu giấy 1 - Yêu cầu từ khách: ${sales}`,
          );
          await expect
            .soft(field(as.page, "runMoistureResistance", line).getByRole("button", { name: "Chống thấm - Yêu cầu từ khách: Chống thấm 2 mặt — 140" }))
            .toBeVisible();
        }
      } finally {
        await as.close();
      }
    });
  }

  const VIEWERS: Role[] = ["rnd", "sales", "admin", "director", "executor", "accounting"];
  test("QA-D9 @role role khác QA chỉ xem form QA: không ô nhập, không thêm/xóa bộ giấy", async ({ browser, tracked }) => {
    const code = await createQaQuotation(browser, sit(), tracked, `${RUN_TAG} QA-D9`, [3]);
    const qa = await pageAs(browser, "qa");
    try {
      await saveQaOk(qa.page, code, bodyFor(1, [fullQa(1, 3, { tag: "D9" })]));
    } finally {
      await qa.close();
    }
    for (const role of VIEWERS) {
      const as = await pageAs(browser, role);
      try {
        await openQaPage(as.page, code);
        const body = await openLine(as.page, 1);
        await expect.soft(body.locator("input, select, textarea"), `${role}: không ô nhập QA`).toHaveCount(0);
        await expect.soft(as.page.getByTestId("qa-paper-add-1"), role).toHaveCount(0);
        await expect.soft(as.page.getByTestId("qa-paper-type-1-1-1"), `${role}: thấy giá trị đã lưu`).toHaveText("A1");
        await expect.soft(field(as.page, "runBurstStandard", 1), role).toContainText("D9 bục 1");
      } finally {
        await as.close();
      }
    }
  });
});
