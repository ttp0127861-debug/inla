import type { Locator, Page } from "@playwright/test";
import { test, expect, useSitCustomer } from "../../lib/sale-submit.ts";
import { pageAs } from "../../lib/fixtures.ts";
import { makeFile } from "../../lib/files.ts";
import { NetLog } from "../../lib/net.ts";
import { RUN_TAG } from "../../lib/app.ts";
import {
  createRndQuotation,
  fullRnd,
  listFiles,
  prepared,
  readRnd,
  rndBody,
  rolePage,
  RND_MAX_FILES,
  saveRndOk,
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
  e3: { layers: [3] },
  e10: { layers: [3] },
  e11: { layers: [3], qa: true, rnd: true },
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
      const tag = "R";
      if (spec.rnd) await saveRndOk(rnd, code, rndBody(count, Array.from({ length: count }, (_, i) => fullRnd(i + 1, { tag }))));
      return code;
    }),
  );
  const at = Object.fromEntries(keys.map((k, i) => [k, list[i]])) as Record<Key, string>;
  return at;
});
const q = (key: Key) => data()[key];
const PUT_RND = /\/quotations\/[^/]+\/rnd$/;
const COMPLETE = /\/tasks\/qa_rnd_review\/complete$/;

async function openPage(page: Page, code: string): Promise<void> {
  await page.goto(`/quotations/${code}/qa`);
  await expect(page.getByTestId("qa-line-1")).toBeVisible({ timeout: 15_000 });
}

/** Mở dòng `n` ở bảng SKU chung của tab Kỹ thuật (hàng `qa-line-n`; mở ra cả Form QA và Form R&D) và «Phân tích R&D»; chờ dữ liệu R&D tải xong (hết `aria-busy`, không lỗi tải). */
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

/** Mở các mục con Sóng, In ấn, Thành phẩm của dòng `n`. */
async function openSections(page: Page, n: number): Promise<void> {
  for (const key of ["flute", "plates", "finish"]) await page.getByTestId(`rnd-${key}-toggle-${n}`).click();
}

const f = (page: Page, key: string, n: number) => page.getByTestId(`rnd-field-${key}-${n}`);
const plate = (page: Page, n: number, k: number, key: string) => page.getByTestId(`rnd-plate-${n}-${k}-${key}`);

/** Số bảng in hiện theo Số màu mực của Sales; bấm «+» cho tới khi bảng `k` hiện (R&D thêm bảng in thủ công). */
async function ensurePlate(page: Page, n: number, k: number): Promise<void> {
  const add = page.getByTestId(`rnd-plate-add-${n}`);
  for (let i = 0; i < 7 && (await page.getByTestId(`rnd-plate-${n}-${k}`).count()) === 0; i += 1) await add.click();
  await expect(page.getByTestId(`rnd-plate-${n}-${k}`)).toBeVisible();
}

/** Bấm Lưu và chờ response PUT /rnd; trả body đã gửi. */
async function saveAndWait(page: Page): Promise<{ lineItems: RndLineItemInput[] }> {
  const response = page.waitForResponse((r) => r.request().method() === "PUT" && PUT_RND.test(new URL(r.url()).pathname));
  await page.getByTestId("rnd-save").click();
  const res = await response;
  expect(res.status(), "PUT /rnd").toBe(200);
  return res.request().postDataJSON() as { lineItems: RndLineItemInput[] };
}

/** Điền đủ field bắt buộc của dòng `n` trên UI. */
async function fillRequired(page: Page, n: number, tag: string): Promise<void> {
  await f(page, "printingPlateCost", n).fill("1500000");
  await f(page, "dieCost", n).fill("250000");
  await f(page, "productionPlan", n).fill(`${tag} phương án ${n}`);
  await f(page, "palletCartonsPerLayer", n).selectOption("12");
  await f(page, "palletLayers", n).selectOption("5");
}

test.describe("RND-E. Form R&D trên UI", () => {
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
      await ensurePlate(rnd.page, 1, 2);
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
});
