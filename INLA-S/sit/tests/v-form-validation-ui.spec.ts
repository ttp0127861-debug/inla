import type { Page } from "@playwright/test";
import {
  test,
  expect,
  useSitCustomer,
  openNewFormForSitCustomer,
  fillLineViaUi,
  validLineSpec,
  createDraftFor,
  SIT_CUSTOMER_NAME,
} from "../lib/sale-submit.ts";
import { RUN_TAG, attachToOpenLine, contactSelect, expandLine, lineField, lineNumberOf, openEdit, openNewDraft, saveDraftButton, submitButton } from "../lib/app.ts";
import { MB, makeFile } from "../lib/files.ts";
import { prepared, rolePage } from "../lib/prepare.ts";

/**
 * V. Validation trên UI của form BM02 (tạo mới và sửa nháp), gom mỗi form một test: mở form một lần, mỗi kiểm tra là một
 * `test.step` (giữ mã case cũ trong tên bước) dùng `expect.soft`, xong bước thì đưa form về trạng thái hợp lệ cho bước sau.
 * Không bước nào gửi request ghi (lưu, gửi): các case có gửi request thật vẫn nằm ở nhóm A, B, C và bộ sale-submit.
 * Một bước lỗi cứng (không tìm thấy ô) thì các bước sau trong cùng test không chạy.
 *
 * Gom từ: draft A6, A7, A9, B2, B10, C2, C3, C4; sale-submit SS-A3b2, SS-A3c (phần khóa nút), SS-A6, SS-A6b, SS-B3.
 */
const sit = useSitCustomer();
const TOOLTIP = "Bạn không thể submit báo giá khi chưa đủ thông tin!";
const SAVE_FIRST = "Lưu nháp trước khi gửi xử lý.";

async function expectTooltip(page: Page, text: string, visible = true): Promise<void> {
  await page.mouse.move(0, 0);
  await submitButton(page).locator("xpath=..").hover();
  if (visible) await expect.soft(page.getByText(text).first(), `tooltip «${text}»`).toBeVisible();
  else await expect.soft(page.getByText(text), `không còn tooltip «${text}»`).toHaveCount(0);
}

async function removeStaged(page: Page, fileName: string): Promise<void> {
  const staged = page.getByRole("listitem").filter({ hasText: fileName });
  await staged.getByRole("button", { name: "Xóa" }).click();
  await expect(staged).toHaveCount(0);
}

/** Nháp thiếu dữ liệu (chỉ Tên SP), dựng qua API cho test form sửa. */
const draft = prepared(async (browser, codes) => {
  const code = await createDraftFor(await rolePage(browser, "sales"), sit(), [{ lineNumber: 1, itemName: `${RUN_TAG} V-edit` }]);
  codes.push(code);
  return code;
});

test.describe("V. Validation UI form BM02", () => {
  test.describe.configure({ timeout: 90_000 });

  test("V1 form tạo mới: nút theo từng trường bắt buộc, ô số, pallet, phủ bì, tệp (số lượng, dung lượng, định dạng, tệp chờ), thiếu liên hệ", async ({ page, net }) => {
    const mark = net.mark();
    await openNewFormForSitCustomer(page);
    const spec = validLineSpec(`${RUN_TAG} V1`);

    await test.step("SS-A6 form trống: «Lưu & xử lý» khóa kèm tooltip thiếu thông tin", async () => {
      await expect.soft(submitButton(page)).toBeDisabled();
      await expectTooltip(page, TOOLTIP);
    });

    await fillLineViaUi(page, 0, spec);
    await expect(submitButton(page), "dòng hợp lệ thì mở nút").toBeEnabled();
    const n = await lineNumberOf(page, 0);
    const field = (id: string) => lineField(page, n, id);

    await test.step("SS-A6 xóa từng trường bắt buộc thì khóa, điền lại thì mở", async () => {
      const required = [
        { label: "Tên SP", id: "itemName", value: spec.name },
        { label: "Số lượng", id: "quantity", value: spec.quantity },
        { label: "Sản lượng", id: "productionVolume", value: spec.productionVolume! },
        { label: "Thùng/bó", id: "unitsPerBundle", value: spec.unitsPerBundle },
        { label: "Kiểu dáng thùng", id: "boxStyle", value: spec.boxStyle },
        { label: "Kết cấu giấy 1", id: "paperLayer1", value: spec.paper[0]! },
        { label: "Bục", id: "burst", value: spec.burst },
        { label: "Nén", id: "compression", value: spec.compression },
        { label: "Trọng lượng", id: "productWeightG", value: spec.weight },
        { label: "Lớp phủ ngoài", id: "outerCoating", value: spec.outerCoating },
        { label: "Địa điểm giao", id: "deliveryLocation", value: spec.delivery },
      ];
      for (const f of required) {
        await field(f.id).fill("");
        await expect.soft(submitButton(page), `xóa «${f.label}» phải khóa nút`).toBeDisabled();
        await field(f.id).fill(f.value);
        if (f.id === "outerCoating") {
          // Xóa lớp phủ ngoài thì UI xóa luôn TC lớp phủ ngoài: điền lại lớp phủ thì TC trống, nút vẫn khóa tới khi điền TC.
          await expect.soft(field("outerCoatingTc"), "TC lớp phủ ngoài bị xóa cùng lớp phủ").toHaveValue("");
          await expect.soft(submitButton(page), "thiếu TC lớp phủ ngoài thì vẫn khóa").toBeDisabled();
          await field("outerCoatingTc").fill(spec.outerCoatingTc!);
        }
        await expect(submitButton(page), `điền lại «${f.label}» phải mở nút`).toBeEnabled();
      }
    });

    await test.step("A7 Số lượng chỉ nhận chữ số", async () => {
      await field("quantity").fill("abc");
      await expect.soft(field("quantity"), "«abc» → trống").toHaveValue("");
      await field("quantity").fill("12a3");
      await expect.soft(field("quantity"), "«12a3» → 123").toHaveValue("123");
      await field("quantity").fill(spec.quantity);
      await expect(submitButton(page)).toBeEnabled();
    });

    await test.step("SS-A6 phủ bì chỉ còn 1 chiều thì khóa; SS-A3b2 chỉ lọt lòng đủ bộ, không phủ bì cũng khóa", async () => {
      for (const side of ["Width", "Height"]) await field(`outer${side}Mm`).fill("");
      await expect.soft(submitButton(page), "phủ bì 1 chiều").toBeDisabled();
      await field("outerLengthMm").fill("");
      for (const [side, v] of [["Length", "300"], ["Width", "200"], ["Height", "150"]] as const) await field(`inner${side}Mm`).fill(v);
      await expect.soft(submitButton(page), "chỉ lọt lòng").toBeDisabled();
      for (const [side, v] of [["Length", spec.outer![0]], ["Width", spec.outer![1]], ["Height", spec.outer![2]]] as const) {
        await field(`outer${side}Mm`).fill(v);
      }
      await expect(submitButton(page), "đủ phủ bì thì mở").toBeEnabled();
    });

    await test.step("SS-A3c chất pallet: Bó/pallet bắt buộc", async () => {
      await field("palletStackStrapped").check();
      await field("bundlesPerPallet").fill("10");
      await expect.soft(submitButton(page), "có Bó/pallet").toBeEnabled();
      await field("bundlesPerPallet").fill("");
      await expect.soft(submitButton(page), "bỏ trống Bó/pallet").toBeDisabled();
      await field("bundlesPerPallet").fill("10");
      await expect(submitButton(page)).toBeEnabled();
    });

    await expandLine(page, 0);
    const fileMark = net.mark();

    await test.step("C4 sai định dạng (.gif) bị từ chối", async () => {
      await attachToOpenLine(page, [makeFile("v-c4.gif")]);
      await expect.soft(page.getByText(/Loại tệp không được hỗ trợ: v-c4\.gif/).first()).toBeVisible();
    });

    await test.step("C2 tệp thứ 6 bị từ chối: «Chỉ được upload tối đa 5 files!», chỉ giữ 5", async () => {
      await attachToOpenLine(page, [1, 2, 3, 4, 5, 6].map((i) => makeFile(`v-c2-${i}.png`)));
      await expect.soft(page.getByText("Chỉ được upload tối đa 5 files!").first()).toBeVisible();
      for (const i of [1, 2, 3, 4, 5]) await expect.soft(page.getByText(`v-c2-${i}.png`).first()).toBeVisible();
      await expect.soft(page.getByText("v-c2-6.png")).toHaveCount(0);
      for (const i of [1, 2, 3, 4, 5]) await removeStaged(page, `v-c2-${i}.png`);
    });

    await test.step("C3 tối đa 50 MB: đúng 50 MB nhận, 50 MB + 1 byte từ chối", async () => {
      await attachToOpenLine(page, [makeFile("v-c3-max.pdf", 50 * MB)]);
      await expect.soft(page.getByText("v-c3-max.pdf").first()).toBeVisible();
      await attachToOpenLine(page, [makeFile("v-c3-big.mp4", 50 * MB + 1)]);
      await expect.soft(page.getByText(/vượt quá 50 MB/).first()).toBeVisible();
      await expect.soft(page.getByText("v-c3-big.mp4")).toHaveCount(0);
    });

    await test.step("A9 / SS-A6b có tệp chờ: «Lưu & xử lý» khóa kèm tooltip «Lưu nháp trước…», Lưu nháp vẫn dùng được; bỏ tệp thì mở lại", async () => {
      await expect.soft(submitButton(page)).toBeDisabled();
      await expectTooltip(page, SAVE_FIRST);
      await expect.soft(saveDraftButton(page)).toBeEnabled();
      await removeStaged(page, "v-c3-max.pdf");
      await expect.soft(submitButton(page)).toBeEnabled();
    });

    expect.soft(net.since(fileMark), "chọn / từ chối / bỏ tệp không gửi request nào").toEqual([]);
    expect.soft(net.api("POST", /\/quotations$/, mark), "không bước nào tạo báo giá").toHaveLength(0);

    await test.step("A6 thiếu người liên hệ: khóa Lưu nháp và Lưu & xử lý, bấm không gửi; chọn liên hệ thì mở Lưu nháp", async () => {
      await openNewDraft(page, { customerQuery: SIT_CUSTOMER_NAME, pickContact: false });
      await lineField(page, await lineNumberOf(page, 0), "itemName").fill(`${RUN_TAG} V1-A6`);
      await expect.soft(contactSelect(page)).toHaveValue("");
      await expect.soft(saveDraftButton(page)).toBeDisabled();
      await expect.soft(submitButton(page)).toBeDisabled();
      const beforeClick = net.mark();
      await saveDraftButton(page).click({ force: true });
      expect.soft(net.api("POST", /\/quotations$/, beforeClick)).toHaveLength(0);
      const value = await contactSelect(page).locator("option").nth(1).getAttribute("value");
      await contactSelect(page).selectOption(value!);
      await expect.soft(saveDraftButton(page)).toBeEnabled();
    });
  });

  test("V2 form sửa nháp: chưa đổi gì thì khóa Lưu nháp; nháp thiếu dữ liệu khóa «Lưu & xử lý», điền đủ thì mở; tệp chờ khóa kèm tooltip, bỏ tệp thì hết", async ({ page, net }) => {
    const code = draft();
    const mark = net.mark();
    await openEdit(page, code);

    await test.step("B2 chưa đổi gì: Lưu nháp khóa; SS-B3 nháp thiếu dữ liệu: «Lưu & xử lý» khóa kèm tooltip", async () => {
      await expect.soft(saveDraftButton(page)).toBeDisabled();
      await expect.soft(submitButton(page)).toBeDisabled();
      await expectTooltip(page, TOOLTIP);
    });

    await test.step("SS-B3 điền đủ qua UI thì «Lưu & xử lý» mở (không đòi Lưu nháp trước)", async () => {
      await fillLineViaUi(page, 0, validLineSpec(`${RUN_TAG} V-edit`));
      await expect.soft(submitButton(page)).toBeEnabled();
      await expect.soft(saveDraftButton(page), "đã đổi thì Lưu nháp mở").toBeEnabled();
    });

    await test.step("B10 có tệp chờ: khóa kèm tooltip «Lưu nháp trước…»; bỏ tệp thì hết tooltip và mở lại", async () => {
      await expandLine(page, 0);
      await attachToOpenLine(page, [makeFile("v-b10.png")]);
      await expect.soft(submitButton(page)).toBeDisabled();
      await expectTooltip(page, SAVE_FIRST);
      await removeStaged(page, "v-b10.png");
      await expectTooltip(page, SAVE_FIRST, false);
      await expect.soft(submitButton(page)).toBeEnabled();
    });

    expect.soft(net.api("PUT", new RegExp(`/quotations/${code}$`), mark), "không bước nào lưu").toHaveLength(0);
  });
});
