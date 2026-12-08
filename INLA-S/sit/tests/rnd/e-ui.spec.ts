import type { Locator, Page } from "@playwright/test";
import { test, expect, useSitCustomer } from "../../lib/sale-submit.ts";
import { pageAs } from "../../lib/fixtures.ts";
import { makeFile } from "../../lib/files.ts";
import { NetLog } from "../../lib/net.ts";
import { RUN_TAG, toast } from "../../lib/app.ts";
import type { Role } from "../../lib/accounts.ts";
import {
  createRndQuotation,
  fullRnd,
  listFiles,
  confirmOnly,
  prepared,
  readRnd,
  rndBody,
  rolePage,
  RND_MAX_FILES,
  saveRndOk,
  TRAME_VALUES,
  uploadRndOk,
  workflowStatusOf,
} from "../../lib/rnd.ts";
import type { RndLineItemInput } from "../../lib/api/index.ts";

/**
 * RND-E. Form R&D trên UI (tab QA/R&D `/quotations/{code}/qa`, QUO-06/07): testid `rnd-*` theo frontend.
 * Đếm request bằng `NetLog`, chờ response thay vì chờ thời gian.
 */
const sit = useSitCustomer();

/** Mỗi case một báo giá riêng (UI dễ ảnh hưởng nhau), dựng song song một lần trong `beforeAll` kèm dữ liệu tiền đề. */
const SPECS = {
  e1: { layers: [3] },
  e2: { layers: [3, 5], rnd: true },
  e3: { layers: [3] },
  e4: { layers: [3, 5] },
  e6: { layers: [3], rnd: true },
  e7: { layers: [3, 5], rnd: true },
  e8: { layers: [3], rnd: true },
  e9: { layers: [3] },
  e10: { layers: [3] },
  e10b: { layers: [3] },
  e11: { layers: [3], qa: true, rnd: true },
  e12: { layers: [3], rnd: true },
  e13: { layers: [3], rnd: true },
} as const satisfies Record<string, { layers: readonly number[]; qa?: boolean; rnd?: boolean }>;
type Key = keyof typeof SPECS;

const data = prepared(async (browser, codes) => {
  const rnd = await rolePage(browser, "rnd");
  const keys = Object.keys(SPECS) as Key[];
  const list = await Promise.all(
    keys.map(async (key) => {
      const spec: { layers: readonly number[]; qa?: boolean; rnd?: boolean } = SPECS[key];
      const code = await createRndQuotation(browser, sit(), codes, `${RUN_TAG} RND-${key.toUpperCase()}`, spec.layers, { qa: spec.qa === true });
      const count = spec.layers.length;
      const tag = key === "e12" ? "E12" : key === "e13" ? "E13" : "R";
      if (spec.rnd) await saveRndOk(rnd, code, rndBody(count, Array.from({ length: count }, (_, i) => fullRnd(i + 1, { tag }))));
      return code;
    }),
  );
  const at = Object.fromEntries(keys.map((k, i) => [k, list[i]])) as Record<Key, string>;
  await Promise.all([
    uploadRndOk(rnd, at.e12, 1, "e12.pdf"),
    // E10b: đã có 8 tệp (chỉ confirm), UI chọn thêm 3 → toast, tải 2.
    ...Array.from({ length: RND_MAX_FILES - 2 }, (_, i) => confirmOnly(rnd, at.e10b, 1, `e10b-${i + 1}.pdf`)),
  ]);
  return at;
});
const q = (key: Key) => data()[key];
const PUT_RND = /\/quotations\/[^/]+\/rnd$/;
const GET_RND = (n: number) => new RegExp(`/line-items/${n}/rnd$`);
const COMPLETE = /\/tasks\/qa_rnd_review\/complete$/;

async function openPage(page: Page, code: string): Promise<void> {
  await page.goto(`/quotations/${code}/qa`);
  await expect(page.getByTestId("qa-line-1")).toBeVisible({ timeout: 15_000 });
}

/** Mở dòng `n` và «Phân tích R&D»; chờ dữ liệu R&D tải xong (hết `aria-busy`, không lỗi tải). */
async function openLine(page: Page, n: number): Promise<Locator> {
  await page.getByTestId(`qa-line-${n}`).getByRole("button", { name: `Mở rộng dòng ${n}` }).click();
  const body = page.getByTestId(`rnd-line-body-${n}`);
  await expect(body).toBeVisible();
  await page.getByTestId(`rnd-analysis-toggle-${n}`).click();
  await expect(body, `dòng ${n} tải xong`).not.toHaveAttribute("aria-busy", "true", { timeout: 15_000 });
  await expect(page.getByTestId(`rnd-line-error-${n}`), `dòng ${n} không lỗi tải`).toHaveCount(0);
  await expect(page.getByTestId(`rnd-field-productionPlan-${n}`)).toBeVisible();
  return body;
}

/** Mở các mục con Sóng, In ấn P1–P7, Thành phẩm của dòng `n`. */
async function openSections(page: Page, n: number): Promise<void> {
  for (const key of ["flute", "plates", "finish"]) await page.getByTestId(`rnd-${key}-toggle-${n}`).click();
}

const f = (page: Page, key: string, n: number) => page.getByTestId(`rnd-field-${key}-${n}`);
const plate = (page: Page, n: number, k: number, key: string) => page.getByTestId(`rnd-plate-${n}-${k}-${key}`);

/** Bấm Lưu và chờ response PUT /rnd; trả body đã gửi. */
async function saveAndWait(page: Page): Promise<{ lineItems: RndLineItemInput[] }> {
  const response = page.waitForResponse((r) => r.request().method() === "PUT" && PUT_RND.test(new URL(r.url()).pathname));
  await page.getByTestId("rnd-save").click();
  const res = await response;
  expect(res.status(), "PUT /rnd").toBe(200);
  return res.request().postDataJSON() as { lineItems: RndLineItemInput[] };
}

const flags = (body: { lineItems: RndLineItemInput[] }) => body.lineItems.map((l) => [l.lineNumber, l.includesRndDetail]);

/** Điền đủ field bắt buộc của dòng `n` trên UI. */
async function fillRequired(page: Page, n: number, tag: string): Promise<void> {
  await f(page, "printingPlateCost", n).fill("1500000");
  await f(page, "dieCost", n).fill("250000");
  await f(page, "productionPlan", n).fill(`${tag} phương án ${n}`);
  await f(page, "palletCartonsPerLayer", n).selectOption("12");
  await f(page, "palletLayers", n).selectOption("5");
}

test.describe("RND-E. Form R&D trên UI", () => {
  test("RND-E1 R&D thấy đủ field theo SKU: chi phí, phương án, Sóng, P1–P7, Thành phẩm, pallet, khối tệp 0/10", async ({ browser }) => {
    const code = q("e1");
    const rnd = await pageAs(browser, "rnd");
    try {
      await openPage(rnd.page, code);
      await openLine(rnd.page, 1);
      await openSections(rnd.page, 1);
      for (const key of [
        "printingPlateCost", "dieCost", "productionPlan", "rndNote", "layoutCode", "layoutQuoteCode", "dieCode", "dieQuoteCode",
        "fluteKind", "creasing", "sheetSize", "fluteOther", "printOtherNotes", "finishGlue", "finishStaple", "finishDieCut",
        "filmLamination", "bundlingMethod", "palletNotes", "palletCartonsPerLayer", "palletLayers", "palletWrapRounds",
      ]) {
        await expect.soft(f(rnd.page, key, 1), key).toBeVisible();
      }
      for (let k = 1; k <= 7; k++) {
        for (const key of ["colorSystem", "formulaComposition", "quota", "trame", "anilox"]) {
          await expect.soft(plate(rnd.page, 1, k, key), `P${k} ${key}`).toBeVisible();
        }
      }
      await expect(rnd.page.getByTestId("rnd-plate-1-8")).toHaveCount(0);
      const files = rnd.page.getByTestId("rnd-attachments-1");
      await expect(files).toContainText(`(0/${RND_MAX_FILES})`);
      await expect(files).toContainText(`Tối đa ${RND_MAX_FILES} files`);
      await expect(files.locator('input[type="file"]')).toHaveCount(1);
      await expect(rnd.page.getByText(/biên bản/i), "không còn biên bản phát triển").toHaveCount(0);
      await expect(rnd.page.getByTestId("rnd-complete")).toBeVisible();
    } finally {
      await rnd.close();
    }
  });

  test("RND-E2 dirty: sửa → Lưu bật, sửa về cũ → tắt; một PUT (dòng sửa true, dòng khác false, dòng chưa mở được GET); tải lại còn", async ({ browser }) => {
    const code = q("e2");
    const rnd = await pageAs(browser, "rnd");
    try {
      const net = new NetLog(rnd.page);
      await openPage(rnd.page, code);
      await openLine(rnd.page, 1);
      const save = rnd.page.getByTestId("rnd-save");
      await expect(save).toBeDisabled();
      await f(rnd.page, "rndNote", 1).fill("E2 ghi chú");
      await expect(save).toBeEnabled();
      await f(rnd.page, "rndNote", 1).fill("R rndNote 1");
      await expect(save, "về giá trị cũ → hết dirty").toBeDisabled();
      await f(rnd.page, "rndNote", 1).fill("E2 ghi chú");
      const mark = net.mark();
      const sent = await saveAndWait(rnd.page);
      expect(net.api("PUT", PUT_RND, mark), "đúng một PUT /rnd").toHaveLength(1);
      expect(net.api("PUT", /\/line-items\//, mark), "không PUT theo dòng").toHaveLength(0);
      expect(net.api("GET", GET_RND(2), 0).length, "dòng 2 chưa mở được GET trước khi lưu").toBeGreaterThan(0);
      expect(flags(sent)).toEqual([
        [1, true],
        [2, false],
      ]);
      expect(sent.lineItems[1]).toEqual({ lineNumber: 2, includesRndDetail: false });
      await expect(save, "Lưu xong hết dirty").toBeDisabled();
      expect((await readRnd(rnd.page, code, 1)).rndNote).toBe("E2 ghi chú");
      expect((await readRnd(rnd.page, code, 2)).rndNote, "dòng 2 không đổi").toBe("R rndNote 2");

      await rnd.page.reload();
      await expect(rnd.page.getByTestId("qa-line-1")).toBeVisible({ timeout: 15_000 });
      await openLine(rnd.page, 1);
      await expect(f(rnd.page, "rndNote", 1)).toHaveValue("E2 ghi chú");
      await expect(save).toBeDisabled();
    } finally {
      await rnd.close();
    }
  });

  test("RND-E3 điền mới qua UI (chi phí, pallet, bảng in, Sóng, Thành phẩm) → API khớp", async ({ browser }) => {
    const code = q("e3");
    const rnd = await pageAs(browser, "rnd");
    try {
      await openPage(rnd.page, code);
      await openLine(rnd.page, 1);
      await openSections(rnd.page, 1);
      await fillRequired(rnd.page, 1, "E3");
      await f(rnd.page, "palletWrapRounds", 1).selectOption("3");
      await f(rnd.page, "fluteKind", 1).fill("BC");
      await f(rnd.page, "finishGlue", 1).fill("Dán E3");
      await plate(rnd.page, 1, 2, "colorSystem").fill("PMS 186C");
      await plate(rnd.page, 1, 2, "trame").selectOption("75");
      await plate(rnd.page, 1, 2, "anilox").fill("800");
      await saveAndWait(rnd.page);
      const got = await readRnd(rnd.page, code, 1);
      expect(got).toMatchObject({
        productionPlan: "E3 phương án 1",
        palletCartonsPerLayer: 12,
        palletLayers: 5,
        palletWrapRounds: 3,
        fluteKind: "BC",
        finishGlue: "Dán E3",
      });
      expect(Number(got.printingPlateCost)).toBe(1500000);
      expect(Number(got.dieCost)).toBe(250000);
      expect(got.printPlates?.[1]).toMatchObject({ plateNo: 2, colorSystem: "PMS 186C", trame: "75", anilox: "800" });
    } finally {
      await rnd.close();
    }
  });

  // Gom E4 và E5 (cùng form R&D): mở form một lần, mỗi kiểm tra một `test.step`, không bước nào lưu.
  test("RND-E4/E5 validation form R&D: dữ liệu sai (kể cả dòng chưa mở) → bấm Lưu hiện lỗi, 0 PUT, API không đổi; Trame chỉ 50…100; Anilox chỉ nhận số, tối đa 4", async ({ browser }) => {
    test.setTimeout(45_000);
    const code = q("e4");
    const rnd = await pageAs(browser, "rnd");
    try {
      const net = new NetLog(rnd.page);
      await openPage(rnd.page, code);
      await openLine(rnd.page, 1);
      const mark = net.mark();

      await test.step("RND-E5 Trame chỉ 50…100; Anilox chỉ nhận số, tối đa 4", async () => {
        await rnd.page.getByTestId("rnd-plates-toggle-1").click();
        const options = await plate(rnd.page, 1, 1, "trame").locator("option").allTextContents();
        expect.soft(options.filter((o) => o !== "—")).toEqual(TRAME_VALUES);
        const anilox = plate(rnd.page, 1, 1, "anilox");
        await anilox.pressSequentially("12a3456");
        await expect.soft(anilox).toHaveValue("1234");
        await anilox.fill("");
      });

      await test.step("RND-E4 dữ liệu sai → bấm Lưu hiện lỗi theo dòng, kể cả dòng chưa mở", async () => {
        await fillRequired(rnd.page, 1, "E4");
        await f(rnd.page, "productionPlan", 1).fill("   ");
        await rnd.page.getByTestId("rnd-save").click();
        await expect.soft(rnd.page.getByTestId("rnd-error-banner")).toContainText("Dòng 1 — Nhập Phương án sản xuất");
        await f(rnd.page, "productionPlan", 1).fill("E4 phương án");
        await rnd.page.getByTestId("rnd-save").click();
        // Dòng 2 chưa mở, chưa có dữ liệu R&D: luật chạy trên mọi dòng.
        await expect.soft(rnd.page.getByTestId("rnd-error-banner")).toContainText("Dòng 2 — ");
      });

      expect(net.api("PUT", PUT_RND, mark), "không PUT").toHaveLength(0);
      expect((await readRnd(rnd.page, code, 1)).productionPlan, "API không đổi").toBeNull();
    } finally {
      await rnd.close();
    }
  });

  test("RND-E6 đang tải: shimmer từng field, không ô nhập, ⓘ Loại sóng tắt; tải xong mới gõ được", async ({ browser }) => {
    const code = q("e6");
    const rnd = await pageAs(browser, "rnd");
    try {
      let release!: () => void;
      const gate = new Promise<void>((resolve) => (release = resolve));
      let held!: () => void;
      const requested = new Promise<void>((resolve) => (held = resolve));
      await rnd.page.route(`**/quotations/${code}/line-items/1/rnd`, async (route) => {
        if (route.request().method() !== "GET") return route.continue();
        held();
        await gate;
        await route.continue();
      });
      await openPage(rnd.page, code);
      await rnd.page.getByTestId("qa-line-1").getByRole("button", { name: "Mở rộng dòng 1" }).click();
      await requested;
      const body = rnd.page.getByTestId("rnd-line-body-1");
      await rnd.page.getByTestId("rnd-analysis-toggle-1").click();
      await expect(body).toHaveAttribute("aria-busy", "true");
      await expect(body.locator("input, select, textarea"), "đang tải: không ô nhập").toHaveCount(0);
      await expect(f(rnd.page, "productionPlan", 1)).toHaveAttribute("aria-busy", "true");
      await rnd.page.getByTestId("rnd-flute-toggle-1").click();
      await expect(rnd.page.getByTestId("rnd-field-fluteKind-1-info"), "ⓘ chưa bấm được").toBeDisabled();
      await expect(rnd.page.getByTestId("rnd-attachments-1")).toHaveAttribute("aria-busy", "true");
      release();
      await expect(body).not.toHaveAttribute("aria-busy", "true", { timeout: 15_000 });
      await expect(f(rnd.page, "productionPlan", 1)).toHaveValue("R productionPlan 1");
      await expect(rnd.page.getByTestId("rnd-field-fluteKind-1-info")).toBeEnabled();
    } finally {
      await rnd.close();
    }
  });

  test("RND-E7 lỗi tải dòng R&D → banner dòng + Thử lại; bấm Lưu báo «Không tải được…», 0 PUT", async ({ browser }) => {
    const code = q("e7");
    const rnd = await pageAs(browser, "rnd");
    try {
      let fail = true;
      await rnd.page.route(`**/quotations/${code}/line-items/2/rnd`, (route) =>
        fail && route.request().method() === "GET" ? route.fulfill({ status: 500, body: '{"error":{"code":"INTERNAL","message":"SIT"}}' }) : route.continue(),
      );
      const net = new NetLog(rnd.page);
      await openPage(rnd.page, code);
      await openLine(rnd.page, 1);
      await f(rnd.page, "rndNote", 1).fill("E7");
      const mark = net.mark();
      await rnd.page.getByTestId("rnd-save").click();
      await expect(rnd.page.getByTestId("rnd-error-banner")).toContainText("Không tải được dữ liệu R&D dòng 2");
      expect(net.api("PUT", PUT_RND, mark), "không PUT").toHaveLength(0);

      await rnd.page.getByTestId("qa-line-2").getByRole("button", { name: "Mở rộng dòng 2" }).click();
      await expect(rnd.page.getByTestId("rnd-line-error-2")).toContainText("Không tải được dữ liệu R&D dòng 2");
      fail = false;
      await rnd.page.getByTestId("rnd-line-retry-2").click();
      // Thử lại thì dòng tải lại: ô đang tải là shimmer cùng testid (RND-E6), chờ tải xong mới đọc giá trị.
      await expect(rnd.page.getByTestId("rnd-line-error-2")).toHaveCount(0);
      await expect(rnd.page.getByTestId("rnd-line-body-2")).not.toHaveAttribute("aria-busy", "true", { timeout: 15_000 });
      await rnd.page.getByTestId("rnd-analysis-toggle-2").click();
      await expect(f(rnd.page, "productionPlan", 2)).toHaveValue("R productionPlan 2");
      const sent = await saveAndWait(rnd.page);
      expect(flags(sent)).toEqual([
        [1, true],
        [2, false],
      ]);
    } finally {
      await rnd.close();
    }
  });

  test("RND-E8 đóng rồi mở lại dòng đang sửa: giữ chữ đã gõ, không GET lại", async ({ browser }) => {
    const code = q("e8");
    const rnd = await pageAs(browser, "rnd");
    try {
      const net = new NetLog(rnd.page);
      await openPage(rnd.page, code);
      await openLine(rnd.page, 1);
      await f(rnd.page, "productionPlan", 1).fill("E8 đang gõ");
      const gets = net.api("GET", GET_RND(1)).length;
      await rnd.page.getByTestId("qa-line-1").getByRole("button", { name: "Thu gọn dòng 1" }).click();
      await rnd.page.getByTestId("qa-line-1").getByRole("button", { name: "Mở rộng dòng 1" }).click();
      await rnd.page.getByTestId("rnd-analysis-toggle-1").click();
      await expect(f(rnd.page, "productionPlan", 1)).toHaveValue("E8 đang gõ");
      expect(net.api("GET", GET_RND(1)).length, "không GET lại").toBe(gets);
      await expect(rnd.page.getByTestId("rnd-save")).toBeEnabled();
    } finally {
      await rnd.close();
    }
  });

  test("RND-E9 ⓘ Loại sóng hiện sóng của Sales; ảnh pallet đổi theo số thùng/lớp và số lớp", async ({ browser }) => {
    const code = q("e9");
    const rnd = await pageAs(browser, "rnd");
    try {
      await openPage(rnd.page, code);
      await openLine(rnd.page, 1);
      await rnd.page.getByTestId("rnd-flute-toggle-1").click();
      await expect(rnd.page.getByTestId("rnd-field-fluteKind-1-info")).toHaveAttribute("aria-label", "Loại sóng - Yêu cầu từ khách: B");
      const img = rnd.page.getByRole("img", { name: "Sơ đồ xếp pallet" });
      await f(rnd.page, "palletCartonsPerLayer", 1).selectOption("12");
      await f(rnd.page, "palletLayers", 1).selectOption("5");
      await expect(img).toHaveAttribute("src", /pallet_12_thung_5_lop\.png$/);
      await f(rnd.page, "palletLayers", 1).selectOption("7");
      await expect(img).toHaveAttribute("src", /pallet_12_thung_7_lop\.png$/);
      await f(rnd.page, "palletCartonsPerLayer", 1).selectOption("16");
      await expect(img).toHaveAttribute("src", /pallet_16_thung_7_lop\.png$/);
    } finally {
      await rnd.close();
    }
  });

  test("RND-E10 tải lên và xóa tệp trong khối R&D → danh sách và API khớp", async ({ browser }) => {
    const code = q("e10");
    const rnd = await pageAs(browser, "rnd");
    try {
      await openPage(rnd.page, code);
      await openLine(rnd.page, 1);
      const block = rnd.page.getByTestId("rnd-attachments-1");
      await block.locator('input[type="file"]').setInputFiles([makeFile("e10-a.pdf"), makeFile("e10-b.png")]);
      await expect(rnd.page.getByTestId("rnd-file-1")).toHaveCount(2);
      await expect(block).toContainText(`(2/${RND_MAX_FILES})`);
      expect((await listFiles(rnd.page, code, 1)).map((x) => x.fileName).sort()).toEqual(["e10-a.pdf", "e10-b.png"]);

      await rnd.page.getByTestId("rnd-file-1").filter({ hasText: "e10-a.pdf" }).getByTestId("rnd-file-delete-1").click();
      await expect(rnd.page.getByTestId("rnd-file-1")).toHaveCount(1);
      expect((await listFiles(rnd.page, code, 1)).map((x) => x.fileName)).toEqual(["e10-b.png"]);
    } finally {
      await rnd.close();
    }
  });

  test("RND-E10b đã có 8 tệp, chọn thêm 3 → toast giới hạn 10, chỉ tải 2, khung báo đã đủ", async ({ browser }) => {
    const code = q("e10b");
    const rnd = await pageAs(browser, "rnd");
    try {
      await openPage(rnd.page, code);
      await openLine(rnd.page, 1);
      const block = rnd.page.getByTestId("rnd-attachments-1");
      await expect(block).toContainText(`(${RND_MAX_FILES - 2}/${RND_MAX_FILES})`);
      await block.locator('input[type="file"]').setInputFiles([1, 2, 3].map((i) => makeFile(`e10b-new-${i}.pdf`)));
      await expect(toast(rnd.page, `Chỉ được upload tối đa ${RND_MAX_FILES} files!`)).toBeVisible();
      await expect(rnd.page.getByTestId("rnd-file-1")).toHaveCount(RND_MAX_FILES);
      await expect(block).toContainText(`Đã đủ ${RND_MAX_FILES} files`);
      expect(await listFiles(rnd.page, code, 1)).toHaveLength(RND_MAX_FILES);
    } finally {
      await rnd.close();
    }
  });

  test("RND-E11 Hoàn thành trên UI: thiếu tệp → banner lỗi; form dirty → PUT rồi complete → về danh sách; mở lại → chỉ xem", async ({ browser }) => {
    // Hai lần complete qua UI và tải lại trang: cho 30 giây.
    test.setTimeout(30_000);
    const code = q("e11");
    const rnd = await pageAs(browser, "rnd");
    try {
      const net = new NetLog(rnd.page);
      await openPage(rnd.page, code);
      await openLine(rnd.page, 1);
      await rnd.page.getByTestId("rnd-complete").click();
      await expect(rnd.page.getByTestId("rnd-error-banner")).toContainText("Dòng 1 — Cần ít nhất 1 tệp đính kèm R&D");
      expect(await workflowStatusOf(rnd.page, code)).toBe("qa_rnd_review");

      await uploadRndOk(rnd.page, code, 1, "e11.pdf");
      await f(rnd.page, "rndNote", 1).fill("E11 trước Hoàn thành");
      const mark = net.mark();
      const done = rnd.page.waitForResponse((r) => r.request().method() === "POST" && COMPLETE.test(new URL(r.url()).pathname));
      await rnd.page.getByTestId("rnd-complete").click();
      expect((await done).status(), "complete").toBe(200);
      const puts = net.api("PUT", PUT_RND, mark);
      const completes = net.api("POST", COMPLETE, mark);
      expect(puts, "lưu trước").toHaveLength(1);
      expect(completes).toHaveLength(1);
      expect(puts[0].endSeq ?? Infinity, "PUT xong rồi mới complete").toBeLessThan(completes[0].seq);
      expect((await readRnd(rnd.page, code, 1)).rndNote).toBe("E11 trước Hoàn thành");
      expect(await workflowStatusOf(rnd.page, code)).toBe("executor_consolidation");

      // Hoàn thành xong → về danh sách báo giá; mở lại báo giá thì chỉ xem.
      await expect(rnd.page, "về danh sách báo giá").toHaveURL(/\/quotations$/);
      await openPage(rnd.page, code);
      await expect(rnd.page.getByTestId("qa-line-1")).toBeVisible({ timeout: 15_000 });
      await openLine(rnd.page, 1);
      await expect(rnd.page.getByTestId("rnd-line-body-1").locator("input, select, textarea"), "chỉ xem").toHaveCount(0);
      await expect(rnd.page.getByTestId("rnd-complete")).toHaveCount(0);
      // Không được tải thì khung tải tệp không hiện (AttachmentUploadWizard trả null khi disabled).
      await expect(rnd.page.getByTestId("rnd-attachments-1").locator('input[type="file"]')).toHaveCount(0);
    } finally {
      await rnd.close();
    }
  });

  const VIEWERS: Role[] = ["qa", "sales", "admin", "director", "executor", "accounting"];
  for (const role of VIEWERS) {
    test(`RND-E12 @role ${role} chỉ xem form R&D: không ô nhập R&D, không tải / xóa tệp, không Lưu R&D, không Hoàn thành`, async ({ browser }) => {
      const code = q("e12");
      const as = await pageAs(browser, role);
      try {
        await openPage(as.page, code);
        const body = await openLine(as.page, 1);
        await expect.soft(body.locator("input:not([type=file]), select, textarea"), "không ô nhập R&D").toHaveCount(0);
        await expect.soft(f(as.page, "productionPlan", 1), "thấy giá trị").toContainText("E12 productionPlan 1");
        await expect.soft(as.page.getByTestId("rnd-file-1"), "thấy tệp").toContainText("e12.pdf");
        await expect.soft(as.page.getByTestId("rnd-file-delete-1"), "không xóa").toHaveCount(0);
        await expect.soft(as.page.getByTestId("rnd-attachments-1").locator('input[type="file"]'), "không tải (khung tải không hiện)").toHaveCount(0);
        await expect.soft(as.page.getByTestId("rnd-complete"), "không Hoàn thành").toHaveCount(0);
        await expect.soft(as.page.getByTestId("rnd-save"), "không Lưu R&D").toHaveCount(0);
      } finally {
        await as.close();
      }
    });
  }

  test("RND-E13 In form R&D của một dòng: mở đủ mục, có tiêu đề in", async ({ browser }) => {
    const code = q("e13");
    const rnd = await pageAs(browser, "rnd");
    try {
      // window.print() chặn trình duyệt: thay bằng no-op, ghi lại lúc gọi và trạng thái trang khi đó.
      await rnd.page.addInitScript(() => {
        (window as unknown as { __printed: string[] }).__printed = [];
        window.print = () => {
          (window as unknown as { __printed: string[] }).__printed.push(document.body.dataset.print ?? "");
        };
      });
      await openPage(rnd.page, code);
      await rnd.page.getByTestId("qa-line-1").getByRole("button", { name: "In" }).click();
      await rnd.page.getByRole("menuitem", { name: "In form R&D" }).click();
      await expect.poll(() => rnd.page.evaluate(() => (window as unknown as { __printed: string[] }).__printed)).toEqual(["rnd"]);
      for (const key of ["productionPlan", "fluteKind", "finishGlue", "printOtherNotes"]) {
        await expect.soft(f(rnd.page, key, 1), key).toBeAttached();
      }
      await expect.soft(rnd.page.getByTestId("rnd-plate-1-7-anilox")).toBeAttached();
    } finally {
      await rnd.close();
    }
  });
});
