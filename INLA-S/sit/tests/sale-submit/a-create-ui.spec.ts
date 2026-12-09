import {
  test,
  expect,
  useSitCustomer,
  openNewFormForSitCustomer,
  fillLineViaUi,
  validLineSpec,
  submitAndWait,
  expectSubmitted,
} from "../../lib/sale-submit.ts";
import { apiCall } from "../../lib/fixtures.ts";
import { RUN_TAG, addLine, dashboardQuotationRow, saveDraftButton, submitButton } from "../../lib/app.ts";
import { codesCleanedAfterAll } from "../../lib/prepare.ts";

/**
 * A. Tạo mới rồi bấm «Lưu & xử lý», điền form BM02 hoàn toàn qua UI.
 * Mỗi case xong để lại một báo giá `qa_rnd_review`: ADMIN cancel một lần trong afterAll. Mỗi case tối đa 45 giây.
 */
const sit = useSitCustomer();
const tracked = codesCleanedAfterAll();

test.describe("SS-A. Tạo mới → Lưu & xử lý", () => {
  test.describe.configure({ timeout: 45_000 });
  test("SS-A1 điền đủ 1 dòng qua UI: 1 POST tạo rồi 1 POST submit, không PUT/presign, sang màn xem qa_rnd_review", async ({ page, net }) => {
    await openNewFormForSitCustomer(page);
    await fillLineViaUi(page, 0, validLineSpec(`${RUN_TAG} A1`));
    await expect(submitButton(page)).toBeEnabled();
    const mark = net.mark();
    const code = await submitAndWait(page);
    tracked.push(code);

    const create = net.api("POST", /\/quotations$/, mark);
    const submit = net.api("POST", /\/quotations\/QUO-[^/]+\/submit$/, mark);
    expect(create).toHaveLength(1);
    expect(create[0]!.status).toBe(201);
    expect(submit).toHaveLength(1);
    expect(submit[0]!.status).toBe(200);
    expect(submit[0]!.seq, "submit chỉ chạy sau khi tạo xong").toBeGreaterThan(create[0]!.endSeq!);
    expect(net.api("PUT", /\/quotations\//, mark)).toHaveLength(0);
    expect(net.presign("put", mark)).toHaveLength(0);

    await expect(page.getByText(sit().name).first()).toBeVisible();
    await expect(page.getByText(`${RUN_TAG} A1`).first()).toBeVisible();
    const detail = await expectSubmitted(page, code);
    expect(detail.lineItems).toHaveLength(1);
  });

  test("SS-A2 ba dòng: tổ hợp lớp/sóng 3, 5, 7; nhánh có điều kiện; 2 chiều phủ bì; chất pallet", async ({ page }) => {
    await openNewFormForSitCustomer(page);
    await addLine(page);
    await addLine(page);
    const specs = [
      // Nhánh có điều kiện: in màu kèm band mực, chống thấm kèm TC, cán màng kèm spec, lớp phủ kèm TC.
      validLineSpec(`${RUN_TAG} A2-3`, {
        layerCount: "3",
        flute: "B",
        paper: ["a1", "a2", "a3"],
        printColors: "2",
        inkBand: "le_50",
        moisture: "Chống thấm mặt ngoài",
        moistureTc: "30",
        lamination: "Cán màng mặt ngoài",
        laminationTc: "Cán màng mờ",
        outerCoating: "Phủ bóng",
        outerCoatingTc: "Độ bóng 80",
        productionVolume: "5000",
        productionVolumeUnit: "/tháng",
      }),
      // Chỉ 2 chiều phủ bì (chiều thứ ba trống), không nhập lọt lòng.
      validLineSpec(`${RUN_TAG} A2-5`, { layerCount: "5", flute: "BC", paper: ["b1", "b2", "b3", "b4", "b5"], outer: ["320", "220", ""] }),
      // Chất pallet (cột đai, có Bó/pallet).
      validLineSpec(`${RUN_TAG} A2-7`, {
        layerCount: "7",
        flute: "CBE",
        paper: ["c1", "c2", "c3", "c4", "c5", "c6", "c7"],
        strapped: true,
        bundlesPerPallet: "10",
      }),
    ];
    for (const [i, spec] of specs.entries()) await fillLineViaUi(page, i, spec);
    await expect(submitButton(page)).toBeEnabled();
    const code = await submitAndWait(page);
    tracked.push(code);
    const detail = await expectSubmitted(page, code);
    expect(detail.lineItems.map((l) => l.layerCount)).toEqual([3, 5, 7]);
    expect(detail.lineItems.map((l) => l.fluteType)).toEqual(["B", "BC", "CBE"]);
  });

  test("SS-A4 khách có 2 liên hệ: chọn liên hệ phụ thì snapshot đúng người đó", async ({ page }) => {
    await openNewFormForSitCustomer(page, "SIT Liên hệ phụ");
    await fillLineViaUi(page, 0, validLineSpec(`${RUN_TAG} A4`));
    const code = await submitAndWait(page);
    tracked.push(code);
    const detail = await expectSubmitted(page, code);
    // Liên hệ sống đã NULL sau submit: tên hiển thị lấy từ bản chụp liên hệ.
    expect(detail.quotation.contactFullName).toBe("SIT Liên hệ phụ");
  });

  test("SS-A8 sau khi gửi: F5 giữ trạng thái, mở /edit không sửa được, dashboard có dòng báo giá", async ({ page }) => {
    await openNewFormForSitCustomer(page);
    await fillLineViaUi(page, 0, validLineSpec(`${RUN_TAG} A8`));
    const code = await submitAndWait(page);
    tracked.push(code);
    await page.reload();
    await expect(page.getByText(`${RUN_TAG} A8`).first()).toBeVisible({ timeout: 30_000 });

    await page.goto(`/quotations/${code}/edit`);
    // Báo giá không còn là nháp: form sửa chuyển về màn xem.
    await expect(page).toHaveURL(new RegExp(`/quotations/${code}$`), { timeout: 20_000 });
    await expect(page.getByText(`${RUN_TAG} A8`).first()).toBeVisible({ timeout: 30_000 });
    await expect(saveDraftButton(page).and(page.locator(":enabled"))).toHaveCount(0);
    await expect(submitButton(page).and(page.locator(":enabled"))).toHaveCount(0);

    await page.goto("/dashboard");
    const row = await dashboardQuotationRow(page, code);
    await expect(row.getByText("QA / R&D đánh giá"), "dòng mang trạng thái của báo giá vừa gửi").toBeVisible();
  });
});
