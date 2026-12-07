import { test, expect, useSitCustomer } from "../../lib/sale-submit.ts";
import { apiCall, apiNoAuth, ATTACHMENTS_BUCKET } from "../../lib/fixtures.ts";
import { RUN_TAG } from "../../lib/app.ts";
import { bodyFor as qaBodyFor, fullQa, readAllQa, saveQaOk } from "../../lib/qa.ts";
import {
  ALL_ROLES,
  NON_RND_ROLES,
  STATUSES,
  asRole,
  attachmentId,
  completeRnd,
  confirmOnly,
  createRndQuotation,
  deleteFile,
  eachRole,
  fullRnd,
  presign,
  putRnd,
  quotationAt,
  readAllRnd,
  readRnd,
  rndBody,
  saveRndOk,
  storageKey,
  uploadRndOk,
  workflowStatusOf,
  type Status,
} from "../../lib/rnd.ts";

/**
 * RND-A. Quyền và trạng thái của R&D (QUO-07): `PUT /quotations/{code}/rnd` chỉ role R&D, chỉ khi `qa_rnd_review`;
 * đọc `GET …/line-items/{n}/rnd`; tệp section `rnd` (presign, confirm, xóa) chỉ R&D khi `qa_rnd_review`;
 * Hoàn thành task chung chỉ R&D. Kết quả đọc lại qua API, không truy vấn DB.
 */
const sit = useSitCustomer();

/** Kết quả mong đợi của R&D `PUT /rnd` theo trạng thái (role khác R&D luôn 403: kiểm role trước). */
const RND_PUT_BY_STATUS: Record<Status, number> = {
  draft: 404,
  qa_rnd_review: 200,
  executor_consolidation: 409,
  director_review: 409,
  approved: 409,
  rejected: 409,
  cancelled: 409,
};

test.describe("RND-A. Quyền và trạng thái", () => {
  test("RND-A1 R&D lưu báo giá qa_rnd_review → 200, response chỉ gồm dòng includesRndDetail true", async ({ browser, tracked }) => {
    const code = await createRndQuotation(browser, sit(), tracked, `${RUN_TAG} RND-A1`, [3, 5]);
    await asRole(browser, "rnd", async (page) => {
      const saved = await saveRndOk(page, code, rndBody(2, [fullRnd(2)]));
      expect(saved.map((l) => l.lineNumber)).toEqual([2]);
      expect(saved[0].productionPlan).toBe("R productionPlan 2");
    });
  });

  for (const status of STATUSES) {
    test(`RND-A2 @role ma trận PUT /rnd: mọi role ở ${status}`, async ({ browser, tracked }) => {
      const code = await quotationAt(browser, sit(), tracked, `${RUN_TAG} RND-A2 ${status}`, status);
      const body = rndBody(1, [fullRnd(1, { tag: "A2" })]);
      await eachRole(browser, ALL_ROLES, async (page, role) => {
        const expected = role === "rnd" ? RND_PUT_BY_STATUS[status] : 403;
        const res = await putRnd(page, code, body);
        expect.soft(res.status, `${role} PUT /rnd ở ${status}: ${JSON.stringify(res.json)}`).toBe(expected);
      });
      if (status !== "draft" && status !== "qa_rnd_review") {
        // Bị chặn thì dữ liệu R&D giữ nguyên bản R&D đã lưu lúc Hoàn thành (tag mặc định "R").
        const row = await asRole(browser, "rnd", (page) => readRnd(page, code, 1));
        expect(row.productionPlan, "dữ liệu R&D không đổi").toBe("R productionPlan 1");
      }
    });
  }

  test("RND-A3 không token → 401 cho PUT /rnd và GET …/rnd", async ({ browser, tracked }) => {
    const code = await createRndQuotation(browser, sit(), tracked, `${RUN_TAG} RND-A3`, [3], { qa: false });
    await asRole(browser, "rnd", async (page) => {
      expect.soft(await apiNoAuth(page, "PUT", `/quotations/${code}/rnd`, rndBody(1, [fullRnd(1)])), "PUT").toBe(401);
      expect.soft(await apiNoAuth(page, "GET", `/quotations/${code}/line-items/1/rnd`), "GET").toBe(401);
    });
  });

  test("RND-A4 @role đọc GET …/line-items/{n}/rnd: mọi role đọc được báo giá đã gửi; nháp chỉ Sales chủ", async ({ browser, tracked }) => {
    const sent = await createRndQuotation(browser, sit(), tracked, `${RUN_TAG} RND-A4 gửi`, [3], { qa: false });
    const draft = await quotationAt(browser, sit(), tracked, `${RUN_TAG} RND-A4 nháp`, "draft");
    await eachRole(browser, ALL_ROLES, async (page, role) => {
      const a = await apiCall(page, "GET", `/quotations/${sent}/line-items/1/rnd`);
      expect.soft(a.status, `${role} đọc báo giá đã gửi`).toBe(200);
      if (a.status === 200) {
        expect.soft((a.json as { printPlates?: unknown[] }).printPlates, `${role} đủ 7 bảng in`).toHaveLength(7);
        expect.soft((a.json as { attachments?: unknown[] }).attachments, `${role} có attachments`).toEqual([]);
      }
      const d = await apiCall(page, "GET", `/quotations/${draft}/line-items/1/rnd`);
      expect.soft(d.status, `${role} đọc nháp`).toBe(role === "sales" ? 200 : 404);
    });
  });

  test("RND-A5 GET …/rnd: dòng không tồn tại → 404; lineNumber 0 hoặc chữ → 400", async ({ browser, tracked }) => {
    const code = await createRndQuotation(browser, sit(), tracked, `${RUN_TAG} RND-A5`, [3], { qa: false });
    await asRole(browser, "rnd", async (page) => {
      expect.soft((await apiCall(page, "GET", `/quotations/${code}/line-items/99/rnd`)).status, "dòng 99").toBe(404);
      expect.soft((await apiCall(page, "GET", `/quotations/${code}/line-items/0/rnd`)).status, "dòng 0").toBe(400);
      expect.soft((await apiCall(page, "GET", `/quotations/${code}/line-items/abc/rnd`)).status, "dòng abc").toBe(400);
    });
  });

  test("RND-A6 QA và R&D tách bạch: QA lưu không đổi dữ liệu R&D, R&D lưu không đổi dữ liệu QA", async ({ browser, tracked }) => {
    const code = await createRndQuotation(browser, sit(), tracked, `${RUN_TAG} RND-A6`, [3, 5]);
    await asRole(browser, "rnd", (page) => saveRndOk(page, code, rndBody(2, [fullRnd(1), fullRnd(2)])));
    const rndBefore = await asRole(browser, "rnd", (page) => readAllRnd(page, code, 2));
    const qaBefore = await asRole(browser, "qa", (page) => readAllQa(page, code, 2));

    await asRole(browser, "qa", (page) => saveQaOk(page, code, qaBodyFor(2, [fullQa(1, 3, { tag: "A6" }), fullQa(2, 5, { tag: "A6" })])));
    expect(await asRole(browser, "rnd", (page) => readAllRnd(page, code, 2)), "QA lưu → R&D không đổi").toEqual(rndBefore);

    const qaAfterQa = await asRole(browser, "qa", (page) => readAllQa(page, code, 2));
    expect(qaAfterQa).not.toEqual(qaBefore);
    await asRole(browser, "rnd", (page) => saveRndOk(page, code, rndBody(2, [fullRnd(1, { tag: "A6" }), fullRnd(2, { tag: "A6" })])));
    expect(await asRole(browser, "qa", (page) => readAllQa(page, code, 2)), "R&D lưu → QA không đổi").toEqual(qaAfterQa);
  });

  test("RND-A7 route R&D cũ đã bỏ: PUT …/line-items/{n}/rnd, GET/PUT development-minutes → 404", async ({ browser, tracked }) => {
    const code = await createRndQuotation(browser, sit(), tracked, `${RUN_TAG} RND-A7`, [3], { qa: false });
    await asRole(browser, "rnd", async (page) => {
      expect.soft((await apiCall(page, "PUT", `/quotations/${code}/line-items/1/rnd`, fullRnd(1))).status, "PUT theo dòng").toBe(404);
      expect.soft((await apiCall(page, "GET", `/quotations/${code}/development-minutes`)).status, "GET biên bản").toBe(404);
      expect.soft((await apiCall(page, "PUT", `/quotations/${code}/development-minutes`, { content: "x" })).status, "PUT biên bản").toBe(404);
    });
    const detail = await asRole(browser, "rnd", (page) => apiCall(page, "GET", `/quotations/${code}`));
    expect(JSON.stringify(detail.json), "detail không còn developmentMinutes").not.toContain("developmentMinutes");
  });

  test("RND-A8 @role presign section rnd: put/delete chỉ R&D (role khác, kể cả ADMIN → 403); get mọi role đọc được", async ({ browser, tracked }) => {
    const code = await createRndQuotation(browser, sit(), tracked, `${RUN_TAG} RND-A8`, [3], { qa: false });
    await asRole(browser, "rnd", (page) => uploadRndOk(page, code, 1, "a8.pdf"));
    const key = storageKey(code, 1, "rnd", "a8.pdf");
    await eachRole(browser, ALL_ROLES, async (page, role) => {
      const put = await presign(page, "put", storageKey(code, 1, "rnd", `a8-${role}.pdf`), { contentType: "application/pdf", contentLength: 100 });
      expect.soft(put.status, `${role} presign put`).toBe(role === "rnd" ? 200 : 403);
      expect.soft((await presign(page, "delete", key)).status, `${role} presign delete`).toBe(role === "rnd" ? 200 : 403);
      expect.soft((await presign(page, "get", key)).status, `${role} presign get`).toBe(200);
    });
  });

  test("RND-A9 @role confirm / xóa tệp rnd bởi role khác (kể cả ADMIN) → 403, tệp giữ nguyên", async ({ browser, tracked }) => {
    const code = await createRndQuotation(browser, sit(), tracked, `${RUN_TAG} RND-A9`, [3], { qa: false });
    await asRole(browser, "rnd", (page) => uploadRndOk(page, code, 1, "a9.pdf"));
    await eachRole(browser, NON_RND_ROLES, async (page, role) => {
      expect.soft((await confirmOnly(page, code, 1, `a9-${role}.pdf`)).status, `${role} confirm`).toBe(403);
      expect.soft((await deleteFile(page, code, attachmentId(1, "a9.pdf"))).status, `${role} xóa`).toBe(403);
    });
    const files = await asRole(browser, "rnd", async (page) => (await readRnd(page, code, 1)).attachments.map((f) => f.fileName));
    expect(files, "chỉ còn tệp của R&D").toEqual(["a9.pdf"]);
  });

  test("RND-A10 R&D sau Hoàn thành (executor_consolidation): presign put/delete 403, confirm / xóa 409", async ({ browser, tracked }) => {
    const code = await quotationAt(browser, sit(), tracked, `${RUN_TAG} RND-A10`, "executor_consolidation");
    await asRole(browser, "rnd", async (page) => {
      const kept = (await readRnd(page, code, 1)).attachments.map((f) => f.fileName);
      expect(kept, "tệp của lúc Hoàn thành").toEqual(["rnd-1.pdf"]);
      expect.soft((await presign(page, "put", storageKey(code, 1, "rnd", "a10.pdf"), { contentType: "application/pdf", contentLength: 100 })).status, "presign put").toBe(403);
      expect.soft((await presign(page, "delete", storageKey(code, 1, "rnd", "rnd-1.pdf"))).status, "presign delete").toBe(403);
      expect.soft((await confirmOnly(page, code, 1, "a10.pdf")).status, "confirm").toBe(409);
      expect.soft((await deleteFile(page, code, attachmentId(1, "rnd-1.pdf"))).status, "xóa").toBe(409);
      expect((await readRnd(page, code, 1)).attachments.map((f) => f.fileName), "tệp không đổi").toEqual(kept);
    });
  });

  test("RND-A11 @role Hoàn thành task chung: role khác R&D (gồm QA, ADMIN) → 403; báo giá vẫn qa_rnd_review", async ({ browser, tracked }) => {
    const code = await createRndQuotation(browser, sit(), tracked, `${RUN_TAG} RND-A11`, [3]);
    await eachRole(browser, NON_RND_ROLES, async (page, role) => {
      expect.soft((await completeRnd(page, code)).status, `${role} complete`).toBe(403);
    });
    expect(await asRole(browser, "rnd", (page) => workflowStatusOf(page, code))).toBe("qa_rnd_review");
  });

  test("RND-A12 Hoàn thành hai lần → lần hai 409; Hoàn thành nháp → 404", async ({ browser, tracked }) => {
    const code = await quotationAt(browser, sit(), tracked, `${RUN_TAG} RND-A12`, "executor_consolidation");
    const draft = await quotationAt(browser, sit(), tracked, `${RUN_TAG} RND-A12 nháp`, "draft");
    await asRole(browser, "rnd", async (page) => {
      expect.soft((await completeRnd(page, code)).status, "lần hai").toBe(409);
      expect.soft((await completeRnd(page, draft)).status, "nháp").toBe(404);
      expect(await workflowStatusOf(page, code)).toBe("executor_consolidation");
    });
  });

  test("RND-A13 presign put rnd với bucket ATTACHMENTS_BUCKET trên nháp (R&D không đọc được) → 404", async ({ browser, tracked }) => {
    const draft = await quotationAt(browser, sit(), tracked, `${RUN_TAG} RND-A13`, "draft");
    await asRole(browser, "rnd", async (page) => {
      const res = await apiCall(page, "POST", "/storage/presign", {
        action: "put",
        bucket: ATTACHMENTS_BUCKET,
        objectKey: storageKey(draft, 1, "rnd", "a13.pdf"),
        contentType: "application/pdf",
        contentLength: 100,
      });
      expect(res.status).toBe(404);
    });
  });
});
