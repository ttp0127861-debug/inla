import {
  test,
  expect,
  useSitCustomer,
  createDraftFor,
  uiReadyLine,
  submitViaApi,
  expectSubmitted,
  readDetail,
  revisionsOf,
  eventsOf,
  qaRndInboxTasksOf,
  type OpenTask,
} from "../../lib/sale-submit.ts";
import { apiCall } from "../../lib/fixtures.ts";
import { prepared, rolePage } from "../../lib/prepare.ts";
import { RUN_TAG } from "../../lib/app.ts";
import type { RevisionDetailResponse } from "../../lib/api/index.ts";

/**
 * SS-C. Dữ liệu sau submit, đọc qua API (không truy vấn DB). Dùng chung một báo giá đã gửi cho các case chỉ đọc;
 * SS-C6 dùng báo giá riêng vì phép thử có thể làm đổi trạng thái. Gọi API qua phiên dùng lại của Sales.
 */
const sit = useSitCustomer();
const C7_NUMBERS = Array.from({ length: 200 }, (_, i) => i + 1);
const C7_NAMES = C7_NUMBERS.map((n) => `${RUN_TAG} C7-${n}`);
let code = "";

/**
 * Dựng song song một lần: báo giá chung (2 dòng), báo giá riêng của C6, và báo giá 200 dòng của C7 (lưu rồi gửi; status
 * gửi giữ lại để C7 tự kiểm). Mọi báo giá đều đã gửi; ADMIN cancel trong afterAll.
 */
const ready = prepared(async (browser, codes) => {
  const sales = await rolePage(browser, "sales");
  const sendNew = async (lines: Record<string, unknown>[]) => {
    const made = await createDraftFor(sales, sit(), lines);
    codes.push(made);
    return { code: made, submit: await submitViaApi(sales, made) };
  };
  const [shared, c6, c7] = await Promise.all([
    sendNew([uiReadyLine(1, `${RUN_TAG} C`), uiReadyLine(2, `${RUN_TAG} C-2`)]),
    sendNew([uiReadyLine(1, `${RUN_TAG} C6`)]),
    sendNew(C7_NUMBERS.map((n, i) => uiReadyLine(n, C7_NAMES[i]!))),
  ]);
  expect(shared.submit.status, `submit ${JSON.stringify(shared.submit.json)}`).toBe(200);
  expect(c6.submit.status, `submit C6 ${JSON.stringify(c6.submit.json)}`).toBe(200);
  code = shared.code;
  return { c6: c6.code, c7 };
});
test.beforeEach(() => ready());

test.describe("SS-C. Dữ liệu sau submit", () => {
  test("SS-C1 trạng thái qa_rnd_review, cycle new đã submit, 2 dòng còn nguyên", async ({ browser }) => {
    const page = await rolePage(browser, "sales");
    const d = await expectSubmitted(page, code);
    expect(d.lineItems.map((l) => l.lineNumber)).toEqual([1, 2]);
    expect(code).toMatch(/^QUO-\d{6}-\d{3}-\d{2,3}$/);
  });

  test("SS-C2 snapshot khách và liên hệ; khách/liên hệ sống bị NULL; sửa khách gốc không đổi snapshot", async ({ browser }) => {
    const page = await rolePage(browser, "sales");
    const d = await readDetail(page, code);
    expect(d.quotation.customerId ?? null).toBeNull();
    expect(d.quotation.contactId ?? null).toBeNull();
    expect(d.quotation.customerSnapshotId).toBeTruthy();
    expect(d.quotation.contactSnapshotId).toBeTruthy();
    // Khách sống đã NULL nên tên hiển thị trên landing lấy từ bản chụp.
    expect(d.quotation.customerName).toBe(sit().name);
    expect(d.quotation.contactFullName).toBe("SIT Liên hệ chính");

    // Đổi tên khách gốc (field landing hiển thị được) rồi kiểm tên trên báo giá đã gửi vẫn là tên lúc gửi.
    // Tên tạm giữ tiền tố `SIT sale-submit ` để ensureSitCustomer tìm lại và khôi phục nếu lần chạy bị ngắt.
    const admin = await rolePage(browser, "admin");
    const tempName = `${sit().name} ${RUN_TAG}-C2`;
    try {
      const put = await apiCall(admin, "PUT", `/customers/${sit().code}`, { name: tempName });
      expect(put.status, `PUT customer ${JSON.stringify(put.json)}`).toBe(200);
      const after = (await readDetail(page, code)).quotation;
      expect(after.customerName).toBe(sit().name);
      expect(after.contactFullName).toBe("SIT Liên hệ chính");
    } finally {
      const restore = await apiCall(admin, "PUT", `/customers/${sit().code}`, { name: sit().name });
      expect(restore.status, `khôi phục tên khách SIT ${JSON.stringify(restore.json)}`).toBe(200);
    }
  });

  test("SS-C3 một task chung qa_rnd_review (5 giờ) in_progress từ lúc submit, deadline = bắt đầu + số giờ, không có executor_intake", async ({ browser }) => {
    const page = await rolePage(browser, "sales");
    const tasks = await qaRndInboxTasksOf(page, code);
    expect(tasks).toHaveLength(1);
    expect(tasks[0].taskType).toBe("qa_rnd_review");
    expect(tasks[0].slaDurationHours).toBe(5);
    for (const t of tasks) {
      expect(t.taskStatus).toBe("in_progress");
      expect(t.startedAt, "task bắt đầu ngay khi submit").toBeTruthy();
      expect(t.slaStartedAt, "có mốc bắt đầu SLA").toBeTruthy();
      expect(t.slaDeadlineAt, "có hạn SLA").toBeTruthy();
      const hours = (Date.parse(t.slaDeadlineAt!) - Date.parse(t.slaStartedAt!)) / 3_600_000;
      expect(hours).toBeCloseTo(t.slaDurationHours!, 2);
    }
    expect(tasks.map((t) => t.taskType)).not.toContain("executor_intake");
  });

  test("SS-C4 đúng một revision REV-01 có snapshot gồm cả hai dòng, chụp ở chu kỳ new", async ({ browser }) => {
    const page = await rolePage(browser, "sales");
    expect((await revisionsOf(page, code)).map((r) => r.revisionCode)).toEqual(["REV-01"]);
    const rev = await apiCall(page, "GET", `/quotations/${code}/revisions/REV-01`);
    expect(rev.status).toBe(200);
    const { revision, snapshot } = rev.json as RevisionDetailResponse;
    expect(revision.revisionNumber).toBe(1);
    expect(snapshot.currentCycle?.cycleType, "snapshot chụp ở chu kỳ new").toBe("new");
    expect(snapshot.currentCycle?.id).toBe(revision.cycleId);
    const text = JSON.stringify(snapshot.lineItems);
    expect(text).toContain(`${RUN_TAG} C`);
    expect(text).toContain(`${RUN_TAG} C-2`);
  });

  test("SS-C5 sự kiện workflow: submit từ draft sang qa_rnd_review do role SALES", async ({ browser }) => {
    const page = await rolePage(browser, "sales");
    const events = await eventsOf(page, code);
    const submit = events.filter((e) => e.actionType === "submit");
    expect(submit).toHaveLength(1);
    expect(submit[0]!.fromStatus).toBe("draft");
    expect(submit[0]!.toStatus).toBe("qa_rnd_review");
    expect((submit[0]!.actorRole ?? "").toLowerCase()).toBe("sales");
  });

  test("SS-C6 đã gửi thì: submit lần 2, PUT, DELETE đều 409 và không sinh thêm task hay revision", async ({ browser }) => {
    const page = await rolePage(browser, "sales");
    const own = ready().c6;
    const byType = (tasks: OpenTask[]) => JSON.stringify([...tasks].sort((a, b) => (a.taskType ?? "").localeCompare(b.taskType ?? "")));
    const tasksBefore = await qaRndInboxTasksOf(page, own);
    expect(tasksBefore, "đúng 1 task chung QA + R&D").toHaveLength(1);
    expect((await submitViaApi(page, own)).status).toBe(409);
    expect((await apiCall(page, "PUT", `/quotations/${own}`, { customerId: sit().id, contactId: sit().primaryContactId, lineItems: [{ lineNumber: 1 }] })).status).toBe(409);
    expect((await apiCall(page, "DELETE", `/quotations/${own}`)).status).toBe(409);
    const after = await readDetail(page, own);
    expect(after.quotation.workflowStatus).toBe("qa_rnd_review");
    expect(byType(await qaRndInboxTasksOf(page, own))).toBe(byType(tasksBefore));
    expect(await revisionsOf(page, own)).toHaveLength(1);
    expect((await eventsOf(page, own)).filter((e) => e.actionType === "submit")).toHaveLength(1);
    expect(after.lineItems).toHaveLength(1);
  });

  // QUO-017: tối đa 200 dòng (201 dòng bị chặn ở bộ Lưu nháp, H3). Gửi qua API để chứng minh backend chịu được mức tối đa:
  // validation từng dòng, snapshot và revision với 200 dòng, trong giới hạn thời gian của Lambda/API Gateway.
  test("SS-C7 200 dòng (mức tối đa QUO-017) qua API: lưu nháp 201, gửi 200, landing và REV-01 đủ 200 dòng đúng thứ tự", async ({ browser }) => {
    const page = await rolePage(browser, "sales");
    const [numbers, names] = [C7_NUMBERS, C7_NAMES];
    const { code: own, submit: sub } = ready().c7;
    expect(sub.status, `submit ${JSON.stringify(sub.json).slice(0, 300)}`).toBe(200);
    const d = await expectSubmitted(page, own);
    expect(d.lineItems.map((l) => l.lineNumber), "landing đủ 200 dòng, đúng thứ tự").toEqual(numbers);
    expect(d.lineItems.map((l) => l.itemName)).toEqual(names);
    expect((await revisionsOf(page, own)).map((r) => r.revisionCode)).toEqual(["REV-01"]);
    const rev = await apiCall(page, "GET", `/quotations/${own}/revisions/REV-01`);
    expect(rev.status).toBe(200);
    const { snapshot } = rev.json as RevisionDetailResponse;
    const snapLines = [...(snapshot.lineItems ?? [])].sort((a, b) => a.lineNumber - b.lineNumber);
    expect(snapLines.map((l) => l.lineNumber), "REV-01 chụp đủ 200 dòng").toEqual(numbers);
    expect(snapLines.map((l) => l.salesData.productSpec.itemName)).toEqual(names);
  });
});
