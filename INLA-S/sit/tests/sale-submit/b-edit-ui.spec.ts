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
import { codesCleanedAfterAll, prepared, rolePage } from "../../lib/prepare.ts";

/**
 * SS-B. Sửa nháp rồi bấm «Lưu & xử lý» (nháp tạo qua API hoặc qua Lưu nháp; thao tác gửi luôn qua UI).
 * Gộp để tiết kiệm quota mã báo giá: SS-B1 + SS-B2 + SS-B6 một lần gửi (nháp 2 dòng tạo qua API, dựng trong beforeAll);
 * SS-B4 + SS-B5 một lần gửi (nháp có 2 file). Khóa nút theo tệp chờ (kể cả xóa tệp đã lưu): unit test
 * `SaleQuoteForm.validation.integration.test.tsx`, `SaleQuoteForm.draftSave.integration.test.tsx`.
 */
const sit = useSitCustomer();
const uiCodes = codesCleanedAfterAll();
const draft = prepared(async (browser, codes) => {
  const sales = await rolePage(browser, "sales");
  const code = await createDraftFor(sales, sit(), [uiReadyLine(1, `${RUN_TAG} B-1 cũ`), uiReadyLine(2, `${RUN_TAG} B-2`)]);
  codes.push(code);
  return code;
});

test.describe("SS-B. Sửa nháp → Lưu & xử lý", () => {
  test.describe.configure({ timeout: 45_000 });

  test("SS-B1 nháp đủ dữ liệu: nút bật khi chưa sửa gì (không đòi dirty); SS-B2 sửa tên SP; SS-B6 xóa dòng 2 và thêm dòng mới; gửi: 1 PUT rồi 1 submit, số dòng 1 và 3, REV-01 khớp", async ({ page, net }) => {
    test.setTimeout(60_000);
    const code = draft();
    await openEdit(page, code);
    await expect(saveDraftButton(page)).toBeDisabled();
    await expect(submitButton(page)).toBeEnabled();
    await lineField(page, await lineNumberOf(page, 0), "itemName").fill(`${RUN_TAG} B-1 mới`);
    await removeLine(page, 1);
    await addLine(page);
    await fillLineViaUi(page, 1, validLineSpec(`${RUN_TAG} B-3`));
    const mark = net.mark();
    expect(await submitAndWait(page)).toBe(code);
    const put = net.api("PUT", new RegExp(`/quotations/${code}$`), mark);
    const submit = net.api("POST", new RegExp(`/quotations/${code}/submit$`), mark);
    expect(put).toHaveLength(1);
    expect(put[0]!.status).toBe(200);
    expect(JSON.stringify(put[0]!.body)).toContain(`${RUN_TAG} B-1 mới`);
    expect(submit).toHaveLength(1);
    expect(submit[0]!.seq).toBeGreaterThan(put[0]!.endSeq!);
    expect(net.api("POST", /\/quotations$/, mark), "sửa nháp không được tạo báo giá mới").toHaveLength(0);
    await expectSubmitted(page, code);
    const detail = await readDetail(page, code);
    expect(detail.lineItems.map((l) => l.lineNumber)).toEqual([1, 3]);
    expect((await revisionsOf(page, code)).map((r) => r.revisionCode)).toEqual(["REV-01"]);
    const rev = await apiCall(page, "GET", `/quotations/${code}/revisions/REV-01`);
    expect(rev.status).toBe(200);
    const text = JSON.stringify(rev.json);
    expect(text).toContain(`${RUN_TAG} B-1 mới`);
    expect(text).toContain(`${RUN_TAG} B-3`);
    expect(text).not.toContain(`${RUN_TAG} B-2`);
  });

  test("SS-B4 nháp có 2 file đã lưu; SS-B5 xóa một file: Lưu nháp rồi mới gửi được; sau khi gửi file còn lại vẫn gắn và tải được", async ({ page }) => {
    await openNewFormForSitCustomer(page);
    await fillLineViaUi(page, 0, validLineSpec(`${RUN_TAG} B4`));
    await attachToOpenLine(page, [makeFile("b4.png"), makeFile("b5.png")]);
    const code = await saveDraftAndWait(page);
    uiCodes.push(code);
    const url = await presignGetUrl(page, `quotations/${code}/1/sales/b4.png`);
    await openEdit(page, code);
    await expandLine(page, 0);
    await page.getByRole("listitem").filter({ hasText: "b5.png" }).getByRole("button", { name: "Xóa" }).click();
    await expect(submitButton(page)).toBeDisabled();
    await saveDraftAndWait(page);
    await openEdit(page, code);
    await expect(submitButton(page)).toBeEnabled();
    expect(await submitAndWait(page)).toBe(code);
    expect(await readLineSales(page, code, 1)).toEqual({ status: 200, files: ["b4.png"] });
    expect(await urlStatus(page, url)).toBe(200);
  });
});
