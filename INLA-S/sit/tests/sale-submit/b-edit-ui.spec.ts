import {
  test,
  expect,
  useSitCustomer,
  openNewFormForSitCustomer,
  fillLineViaUi,
  validLineSpec,
  submitAndWait,
  createDraftFor,
  uiReadyLine,
  readDetail,
  revisionsOf,
  expectSubmitted,
} from "../../lib/sale-submit.ts";
import { apiCall, presignGetUrl, readLineSales, urlStatus } from "../../lib/fixtures.ts";
import {
  RUN_TAG,
  addLine,
  attachToOpenLine,
  expandLine,
  lineField,
  lineNumberOf,
  openEdit,
  removeLine,
  saveDraftAndWait,
  saveDraftButton,
  submitButton,
} from "../../lib/app.ts";
import { makeFile } from "../../lib/files.ts";

/** SS-B. Sửa nháp rồi bấm «Lưu & xử lý» (nháp tạo qua API hoặc qua Lưu nháp; thao tác gửi luôn qua UI). */
const sit = useSitCustomer();

test.describe("SS-B. Sửa nháp → Lưu & xử lý", () => {
  test("SS-B1 nháp đủ dữ liệu, không sửa gì: nút bật (không đòi dirty); 1 PUT rồi 1 submit", async ({ page, net, tracked }) => {
    const code = await createDraftFor(page, sit(), [uiReadyLine(1, `${RUN_TAG} B1`)]);
    tracked.push(code);
    await openEdit(page, code);
    await expect(saveDraftButton(page)).toBeDisabled();
    await expect(submitButton(page)).toBeEnabled();
    const mark = net.mark();
    expect(await submitAndWait(page)).toBe(code);
    const put = net.api("PUT", new RegExp(`/quotations/${code}$`), mark);
    const submit = net.api("POST", new RegExp(`/quotations/${code}/submit$`), mark);
    expect(put).toHaveLength(1);
    expect(put[0]!.status).toBe(200);
    expect(submit).toHaveLength(1);
    expect(submit[0]!.seq).toBeGreaterThan(put[0]!.endSeq!);
    expect(net.api("POST", /\/quotations$/, mark), "sửa nháp không được tạo báo giá mới").toHaveLength(0);
    await expectSubmitted(page, code);
  });

  test("SS-B2 sửa tên SP rồi gửi: PUT mang giá trị mới, REV-01 chứa giá trị mới", async ({ page, net, tracked }) => {
    const code = await createDraftFor(page, sit(), [uiReadyLine(1, `${RUN_TAG} B2 cũ`)]);
    tracked.push(code);
    await openEdit(page, code);
    await lineField(page, await lineNumberOf(page, 0), "itemName").fill(`${RUN_TAG} B2 mới`);
    const mark = net.mark();
    await submitAndWait(page);
    const put = net.api("PUT", new RegExp(`/quotations/${code}$`), mark)[0]!;
    expect(JSON.stringify(put.body)).toContain(`${RUN_TAG} B2 mới`);
    const revisions = await revisionsOf(page, code);
    expect(revisions.map((r) => r.revisionCode)).toEqual(["REV-01"]);
    const rev = await apiCall(page, "GET", `/quotations/${code}/revisions/REV-01`);
    expect(rev.status).toBe(200);
    expect(JSON.stringify(rev.json)).toContain(`${RUN_TAG} B2 mới`);
  });

  test("SS-B3 nháp thiếu dữ liệu: nút khóa; điền đủ qua UI thì gửi được", async ({ page, tracked }) => {
    const code = await createDraftFor(page, sit(), [{ lineNumber: 1, itemName: `${RUN_TAG} B3` }]);
    tracked.push(code);
    await openEdit(page, code);
    await expect(submitButton(page)).toBeDisabled();
    await fillLineViaUi(page, 0, validLineSpec(`${RUN_TAG} B3`));
    await expect(submitButton(page)).toBeEnabled();
    expect(await submitAndWait(page)).toBe(code);
    await expectSubmitted(page, code);
  });

  test("SS-B4 nháp có file đã lưu: sau khi gửi file vẫn gắn và tải được", async ({ page, tracked }) => {
    await openNewFormForSitCustomer(page);
    await fillLineViaUi(page, 0, validLineSpec(`${RUN_TAG} B4`));
    await attachToOpenLine(page, [makeFile("b4.png")]);
    const code = await saveDraftAndWait(page);
    tracked.push(code);
    const url = await presignGetUrl(page, `quotations/${code}/1/sales/b4.png`);
    await openEdit(page, code);
    await expect(submitButton(page)).toBeEnabled();
    expect(await submitAndWait(page)).toBe(code);
    expect(await readLineSales(page, code, 1)).toEqual({ status: 200, files: ["b4.png"] });
    expect(await urlStatus(page, url)).toBe(200);
  });

  test("SS-B5 xóa file đã lưu: nút khóa (file chờ xóa); Lưu nháp rồi mới gửi được", async ({ page, tracked }) => {
    await openNewFormForSitCustomer(page);
    await fillLineViaUi(page, 0, validLineSpec(`${RUN_TAG} B5`));
    await attachToOpenLine(page, [makeFile("b5.png")]);
    const code = await saveDraftAndWait(page);
    tracked.push(code);
    await openEdit(page, code);
    await expandLine(page, 0);
    await page.getByRole("listitem").filter({ hasText: "b5.png" }).getByRole("button", { name: "Xóa" }).click();
    await expect(submitButton(page)).toBeDisabled();
    await submitButton(page).locator("xpath=..").hover();
    await expect(page.getByText("Lưu nháp trước khi gửi xử lý.").first()).toBeVisible();
    await saveDraftAndWait(page);
    await openEdit(page, code);
    await expect(submitButton(page)).toBeEnabled();
    await submitAndWait(page);
    expect((await readLineSales(page, code, 1)).files).toEqual([]);
  });

  test("SS-B6 hai dòng: xóa dòng 2, thêm dòng mới rồi gửi: số dòng là 1 và 3, snapshot khớp", async ({ page, tracked }) => {
    const code = await createDraftFor(page, sit(), [uiReadyLine(1, `${RUN_TAG} B6-1`), uiReadyLine(2, `${RUN_TAG} B6-2`)]);
    tracked.push(code);
    await openEdit(page, code);
    await removeLine(page, 1);
    await addLine(page);
    await fillLineViaUi(page, 1, validLineSpec(`${RUN_TAG} B6-3`));
    await submitAndWait(page);
    const detail = await readDetail(page, code);
    expect(detail.lineItems.map((l) => l.lineNumber)).toEqual([1, 3]);
    const rev = await apiCall(page, "GET", `/quotations/${code}/revisions/REV-01`);
    const text = JSON.stringify(rev.json);
    expect(text).toContain(`${RUN_TAG} B6-3`);
    expect(text).not.toContain(`${RUN_TAG} B6-2`);
  });
});
