import {
  test,
  expect,
  useSitCustomer,
  openNewFormForSitCustomer,
  fillLineViaUi,
  validLineSpec,
  submitAndWait,
  readDetail,
  expectSubmitted,
} from "../../lib/sale-submit.ts";
import { apiCall, pageAs } from "../../lib/fixtures.ts";
import { RUN_TAG, addLine, attachToOpenLine, dashboardQuotationRow, lineField, lineNumberOf, lineRow, saveDraftButton, submitButton } from "../../lib/app.ts";
import { makeFile } from "../../lib/files.ts";

/**
 * A. Tạo mới rồi bấm «Lưu & xử lý», điền form BM02 hoàn toàn qua UI.
 * Mỗi case xong để lại một báo giá `qa_rnd_review`: ADMIN cancel ở bước dọn (fixture `tracked`).
 */
const sit = useSitCustomer();
/** yymmdd theo giờ Việt Nam (UTC+7). */
const VN_DAY = new Date(Date.now() + 7 * 3_600_000).toISOString().slice(2, 10).replace(/-/g, "");
const INLINE_CUSTOMER_NAME = `SIT inline-submit ${VN_DAY}`;
/** MST 10 chữ số, mỗi ngày một số: 9999 + yymmdd. */
const INLINE_CUSTOMER_TAX_ID = `9999${VN_DAY}`;
const TOOLTIP = "Bạn không thể submit báo giá khi chưa đủ thông tin!";

test.describe("SS-A. Tạo mới → Lưu & xử lý", () => {
  test("SS-A1 điền đủ 1 dòng qua UI: 1 POST tạo rồi 1 POST submit, không PUT/presign, sang màn xem qa_rnd_review", async ({ page, net, tracked }) => {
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

  test("SS-A2 ba dòng với tổ hợp lớp và sóng khác nhau (3, 5, 7 lớp)", async ({ page, tracked }) => {
    await openNewFormForSitCustomer(page);
    await addLine(page);
    await addLine(page);
    const specs = [
      validLineSpec(`${RUN_TAG} A2-3`, { layerCount: "3", flute: "B", paper: ["a1", "a2", "a3"] }),
      validLineSpec(`${RUN_TAG} A2-5`, { layerCount: "5", flute: "BC", paper: ["b1", "b2", "b3", "b4", "b5"] }),
      validLineSpec(`${RUN_TAG} A2-7`, { layerCount: "7", flute: "CBE", paper: ["c1", "c2", "c3", "c4", "c5", "c6", "c7"] }),
    ];
    for (const [i, spec] of specs.entries()) await fillLineViaUi(page, i, spec);
    const code = await submitAndWait(page);
    tracked.push(code);
    const detail = await expectSubmitted(page, code);
    expect(detail.lineItems.map((l) => l.layerCount)).toEqual([3, 5, 7]);
    expect(detail.lineItems.map((l) => l.fluteType)).toEqual(["B", "BC", "CBE"]);
  });

  test("SS-A3a nhánh có điều kiện: in màu kèm band mực, chống thấm kèm TC, cán màng kèm spec, lớp phủ kèm TC", async ({ page, tracked }) => {
    await openNewFormForSitCustomer(page);
    await fillLineViaUi(
      page,
      0,
      validLineSpec(`${RUN_TAG} A3a`, {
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
    );
    const code = await submitAndWait(page);
    tracked.push(code);
    const detail = await expectSubmitted(page, code);
    expect(detail.lineItems).toHaveLength(1);
  });

  test("SS-A3b chỉ 2 chiều phủ bì (chiều thứ ba trống) vẫn gửi được; không nhập lọt lòng", async ({ page, tracked }) => {
    await openNewFormForSitCustomer(page);
    await fillLineViaUi(page, 0, validLineSpec(`${RUN_TAG} A3b`, { outer: ["320", "220", ""] }));
    const code = await submitAndWait(page);
    tracked.push(code);
    await expectSubmitted(page, code);
  });

  test("SS-A3b2 chỉ nhập lọt lòng đủ bộ, không phủ bì: frontend khóa nút (backend cũng chặn, xem SS-E outer-none)", async ({ page }) => {
    await openNewFormForSitCustomer(page);
    await fillLineViaUi(page, 0, validLineSpec(`${RUN_TAG} A3b2`, { outer: undefined, inner: ["300", "200", "150"] }));
    await expect(submitButton(page)).toBeDisabled();
  });

  test("SS-A3c chất pallet: Bó/pallet bắt buộc (bỏ trống thì khóa nút), nhập thì gửi được", async ({ page, tracked }) => {
    await openNewFormForSitCustomer(page);
    await fillLineViaUi(page, 0, validLineSpec(`${RUN_TAG} A3c`, { strapped: true, bundlesPerPallet: "10" }));
    await expect(submitButton(page)).toBeEnabled();
    const bundles = lineField(page, await lineNumberOf(page, 0), "bundlesPerPallet");
    await bundles.fill("");
    await expect(submitButton(page)).toBeDisabled();
    await bundles.fill("10");
    const code = await submitAndWait(page);
    tracked.push(code);
    await expectSubmitted(page, code);
  });

  test("SS-A4 khách có 2 liên hệ: chọn liên hệ phụ thì snapshot đúng người đó", async ({ page, tracked }) => {
    await openNewFormForSitCustomer(page, "SIT Liên hệ phụ");
    await fillLineViaUi(page, 0, validLineSpec(`${RUN_TAG} A4`));
    const code = await submitAndWait(page);
    tracked.push(code);
    const detail = await readDetail(page, code);
    expect(detail.quotation.workflowStatus).toBe("qa_rnd_review");
    expect(JSON.stringify(detail.quotation) + JSON.stringify(detail.customerSnapshot)).toContain("SIT Liên hệ phụ");
  });

  test("SS-A5 bấm đúp «Lưu & xử lý»: đúng 1 POST tạo và 1 POST submit", async ({ page, net, tracked }) => {
    await openNewFormForSitCustomer(page);
    await fillLineViaUi(page, 0, validLineSpec(`${RUN_TAG} A5`));
    const mark = net.mark();
    await submitButton(page).dblclick();
    await expect(page).toHaveURL(/\/quotations\/QUO-\d{6}-\d{3}-\d{2,3}$/, { timeout: 45_000 });
    const code = page.url().match(/QUO-\d{6}-\d{3}-\d{2,3}/)![0];
    tracked.push(code);
    await page.waitForTimeout(1500);
    expect(net.api("POST", /\/quotations$/, mark)).toHaveLength(1);
    expect(net.api("POST", /\/submit$/, mark)).toHaveLength(1);
  });

  test("SS-A6 bật/tắt nút: khóa kèm tooltip khi thiếu; xóa từng trường bắt buộc thì khóa, điền lại thì mở", async ({ page, tracked }) => {
    void tracked;
    await openNewFormForSitCustomer(page);
    await expect(submitButton(page)).toBeDisabled();
    await submitButton(page).locator("xpath=..").hover();
    await expect(page.getByText(TOOLTIP).first()).toBeVisible();

    const spec = validLineSpec(`${RUN_TAG} A6`);
    await fillLineViaUi(page, 0, spec);
    await expect(submitButton(page)).toBeEnabled();

    const n = await lineNumberOf(page, 0);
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
      const input = lineField(page, n, f.id);
      await input.fill("");
      await expect(submitButton(page), `xóa «${f.label}» phải khóa nút`).toBeDisabled();
      await input.fill(f.value);
      if (f.id === "outerCoating") {
        // Xóa lớp phủ ngoài thì UI xóa luôn TC lớp phủ ngoài (TC chỉ có nghĩa khi có lớp phủ): điền lại lớp phủ thì TC trống,
        // nút vẫn khóa cho tới khi điền lại TC.
        const tc = lineField(page, n, "outerCoatingTc");
        await expect(tc, "TC lớp phủ ngoài bị xóa cùng lớp phủ").toHaveValue("");
        await expect(submitButton(page), "thiếu TC lớp phủ ngoài thì vẫn khóa").toBeDisabled();
        await tc.fill(spec.outerCoatingTc!);
      }
      await expect(submitButton(page), `điền lại «${f.label}» phải mở nút`).toBeEnabled();
    }
    // Phủ bì: xóa 2 trong 3 chiều thì còn 1 chiều → khóa; điền lại thì mở.
    for (const side of ["Width", "Height"]) await lineField(page, n, `outer${side}Mm`).fill("");
    await expect(submitButton(page)).toBeDisabled();
    await lineField(page, n, "outerWidthMm").fill("220");
    await expect(submitButton(page)).toBeEnabled();
  });

  test("SS-A6b có file chờ upload: «Lưu & xử lý» khóa kèm tooltip «Lưu nháp trước…»; Lưu nháp vẫn dùng được", async ({ page }) => {
    await openNewFormForSitCustomer(page);
    await fillLineViaUi(page, 0, validLineSpec(`${RUN_TAG} A6b`));
    await attachToOpenLine(page, [makeFile("a6b.png")]);
    await expect(submitButton(page)).toBeDisabled();
    await submitButton(page).locator("xpath=..").hover();
    await expect(page.getByText("Lưu nháp trước khi gửi xử lý.").first()).toBeVisible();
    await expect(saveDraftButton(page)).toBeEnabled();
  });

  test("SS-A7 khách tạo từ drawer (mỗi ngày 1 khách): khách được chọn sẵn, chưa có liên hệ nên nút khóa", async ({ page, browser }) => {
    // Khách không xóa được, và combobox chỉ liệt kê khách có liên hệ chính nên không chọn lại được khách chưa có liên hệ.
    // Vì vậy tên và MST theo ngày (giờ VN): lần chạy đầu trong ngày tạo qua drawer; chạy lại cùng ngày thì bỏ qua.
    const admin = await pageAs(browser, "admin");
    try {
      const found = await apiCall(admin.page, "GET", `/customers?q=${encodeURIComponent(INLINE_CUSTOMER_NAME)}&pageSize=50`);
      expect(found.status).toBe(200);
      const exists = (found.json as { customers: { name: string; taxId?: string | null }[] }).customers.some(
        (c) => c.name === INLINE_CUSTOMER_NAME || c.taxId === INLINE_CUSTOMER_TAX_ID,
      );
      test.skip(exists, `Khách «${INLINE_CUSTOMER_NAME}» đã tạo qua drawer trong hôm nay; drawer đã được kiểm ở lần chạy đầu ngày.`);
    } finally {
      await admin.close();
    }

    await page.goto("/quotations/new");
    const customer = page.getByTestId("quote-customer");
    await page.getByRole("button", { name: /Tạo khách hàng mới/ }).click();
    await page.getByPlaceholder("Nhập tên khách hàng").fill(INLINE_CUSTOMER_NAME);
    await page.getByPlaceholder("Nhập mã số thuế").fill(INLINE_CUSTOMER_TAX_ID);
    await page.getByPlaceholder("Nhập Tỉnh/Thành phố").fill("Hà Nội");
    await page.getByRole("button", { name: /^Lưu/ }).click();
    await expect(customer).toHaveValue(new RegExp(INLINE_CUSTOMER_NAME), { timeout: 20_000 });
    await fillLineViaUi(page, 0, validLineSpec(`${RUN_TAG} A7`));
    // Khách mới chưa có liên hệ: rule «Customer must have an active primary contact» → nút khóa.
    await expect(submitButton(page)).toBeDisabled();
    await expect(saveDraftButton(page)).toBeDisabled();
  });

  test("SS-A8 sau khi gửi: F5 giữ trạng thái, mở /edit không sửa được, dashboard có dòng báo giá", async ({ page, tracked }) => {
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
