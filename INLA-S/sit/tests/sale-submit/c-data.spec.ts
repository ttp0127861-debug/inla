import {
  test,
  expect,
  useSitCustomer,
  cleanupAfterAll,
  createDraftFor,
  uiReadyLine,
  submitViaApi,
  expectSubmitted,
  readDetail,
  revisionsOf,
  eventsOf,
} from "../../lib/sale-submit.ts";
import { apiCall, pageAs } from "../../lib/fixtures.ts";
import { RUN_TAG } from "../../lib/app.ts";

/**
 * SS-C. Dữ liệu sau submit, đọc qua API (không truy vấn DB). Dùng chung một báo giá đã gửi cho các case chỉ đọc;
 * SS-C6 dùng báo giá riêng vì phép thử có thể làm đổi trạng thái.
 */
test.describe.configure({ mode: "serial" });
const sit = useSitCustomer();
const shared: string[] = [];
cleanupAfterAll(shared);
let code = "";

test.beforeAll(async ({ browser }) => {
  const sales = await pageAs(browser, "sales");
  try {
    code = await createDraftFor(sales.page, sit(), [uiReadyLine(1, `${RUN_TAG} C`), uiReadyLine(2, `${RUN_TAG} C-2`)]);
    shared.push(code);
    const res = await submitViaApi(sales.page, code);
    expect(res.status, `submit ${JSON.stringify(res.json)}`).toBe(200);
  } finally {
    await sales.close();
  }
});

test.describe("SS-C. Dữ liệu sau submit", () => {
  test("SS-C1 trạng thái qa_rnd_review, cycle new đã submit, 2 dòng còn nguyên", async ({ page }) => {
    const d = await expectSubmitted(page, code);
    expect(d.lineItems.map((l) => l.lineNumber)).toEqual([1, 2]);
    expect(code).toMatch(/^QUO-\d{6}-\d{3}-\d{2,3}$/);
  });

  test("SS-C2 snapshot khách và liên hệ; khách/liên hệ sống bị NULL; sửa khách gốc không đổi snapshot", async ({ page, browser }) => {
    const d = await readDetail(page, code);
    expect(d.quotation.customerId ?? null).toBeNull();
    expect(d.quotation.contactId ?? null).toBeNull();
    const before = JSON.stringify(d.customerSnapshot);
    expect(before).toContain(sit().name);
    expect(before).toContain("SIT Liên hệ chính");

    const admin = await pageAs(browser, "admin");
    const marker = `SIT-note-${Date.now()}`;
    try {
      const put = await apiCall(admin.page, "PUT", `/customers/${sit().code}`, { notes: marker });
      expect(put.status, `PUT customer ${JSON.stringify(put.json)}`).toBe(200);
      const after = JSON.stringify((await readDetail(page, code)).customerSnapshot);
      expect(after).toBe(before);
      expect(after).not.toContain(marker);
    } finally {
      await apiCall(admin.page, "PUT", `/customers/${sit().code}`, { notes: null });
      await admin.close();
    }
  });

  test("SS-C3 task qa_review (4 giờ) và rnd_review (5 giờ) đều pending, deadline = bắt đầu + số giờ, không có executor_intake", async ({ page }) => {
    const tasks = (await readDetail(page, code)).tasks ?? [];
    expect(tasks).toHaveLength(2);
    const byType = Object.fromEntries(tasks.map((t) => [t.taskType, t]));
    expect(byType.qa_review?.slaDurationHours).toBe(4);
    expect(byType.rnd_review?.slaDurationHours).toBe(5);
    for (const t of tasks) {
      expect(t.taskStatus).toBe("pending");
      const hours = (Date.parse(t.slaDeadlineAt) - Date.parse(t.slaStartedAt)) / 3_600_000;
      expect(hours).toBeCloseTo(t.slaDurationHours!, 2);
    }
    expect(tasks.map((t) => t.taskType)).not.toContain("executor_intake");
  });

  test("SS-C4 đúng một revision REV-01 có snapshot gồm cả hai dòng", async ({ page }) => {
    expect((await revisionsOf(page, code)).map((r) => r.revisionCode)).toEqual(["REV-01"]);
    const rev = await apiCall(page, "GET", `/quotations/${code}/revisions/REV-01`);
    expect(rev.status).toBe(200);
    const text = JSON.stringify(rev.json);
    expect(text).toContain(`${RUN_TAG} C`);
    expect(text).toContain(`${RUN_TAG} C-2`);
  });

  test("SS-C5 sự kiện workflow: submit từ draft sang qa_rnd_review do role SALES", async ({ page }) => {
    const events = await eventsOf(page, code);
    const submit = events.filter((e) => e.actionType === "submit");
    expect(submit).toHaveLength(1);
    expect(submit[0]!.fromStatus).toBe("draft");
    expect(submit[0]!.toStatus).toBe("qa_rnd_review");
    expect(submit[0]!.actorRole.toLowerCase()).toBe("sales");
  });

  test("SS-C6 đã gửi thì: submit lần 2, PUT, DELETE đều 409 và không sinh thêm task hay revision", async ({ page, tracked }) => {
    const own = await createDraftFor(page, sit(), [uiReadyLine(1, `${RUN_TAG} C6`)]);
    tracked.push(own);
    expect((await submitViaApi(page, own)).status).toBe(200);
    const before = await readDetail(page, own);
    expect((await submitViaApi(page, own)).status).toBe(409);
    expect((await apiCall(page, "PUT", `/quotations/${own}`, { customerId: sit().id, contactId: sit().primaryContactId, lineItems: [{ lineNumber: 1 }] })).status).toBe(409);
    expect((await apiCall(page, "DELETE", `/quotations/${own}`)).status).toBe(409);
    const after = await readDetail(page, own);
    expect(after.tasks).toHaveLength(2);
    expect(JSON.stringify(after.tasks)).toBe(JSON.stringify(before.tasks));
    expect(await revisionsOf(page, own)).toHaveLength(1);
    expect(after.lineItems).toHaveLength(1);
  });
});
