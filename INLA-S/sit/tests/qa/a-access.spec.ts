import { test, expect, useSitCustomer, createDraftFor } from "../../lib/sale-submit.ts";
import { apiCall, apiNoAuth, ATTACHMENTS_BUCKET, pageAs } from "../../lib/fixtures.ts";
import { hasAccount, type Role } from "../../lib/accounts.ts";
import { RUN_TAG } from "../../lib/app.ts";
import { apiSession, prepared } from "../../lib/prepare.ts";
import { bodyFor, createQaQuotation, createQaQuotations, fullQa, putQa, QA_LAYERS, qaSalesLine, readAllQa, saveQaOk } from "../../lib/qa.ts";

/**
 * QA-A. Quyền ghi QA (`PUT /quotations/{code}/qa`, openapi `saveQuotationQa`): chỉ role QA, chỉ khi báo giá ở
 * qa_rnd_review; presign section `qa`: get → 404, put/delete → 403 mọi role (chỉ `sales`, `rnd` có tệp); QA không start/complete task chung.
 */
const sit = useSitCustomer();
/** Mỗi case một báo giá riêng (tên case → số lớp từng dòng), dựng song song một lần trong `beforeAll`. */
const SPECS: Record<string, readonly number[]> = {
  "QA-A1": QA_LAYERS,
  "QA-A2": QA_LAYERS,
  "QA-A3": [3],
  "QA-A5": [3],
  "QA-A6": [3],
  "QA-A7": [3],
};
const data = prepared((browser, codes) => createQaQuotations(browser, sit(), codes, SPECS));
const q = (key: string) => data()[key];

/** Mọi role không phải QA (sales2 chỉ khi có tài khoản). ADMIN cũng 403. */
const OTHER_ROLES: Role[] = ["sales", "rnd", "admin", "director", "executor", "accounting", ...(hasAccount("sales2") ? (["sales2"] as Role[]) : [])];
const ALL_ROLES: Role[] = ["qa", ...OTHER_ROLES];

test.describe("QA-A. Quyền ghi QA", () => {
  test("QA-A1 QA lưu báo giá qa_rnd_review → 200, response chỉ gồm dòng includesQaDetail true", async ({ browser }) => {
    const code = q("QA-A1");
    const qa = await apiSession(browser, "qa");
    try {
      const saved = await saveQaOk(qa.page, code, bodyFor(QA_LAYERS.length, [fullQa(2, QA_LAYERS[1])]));
      expect(saved.map((l) => l.lineNumber)).toEqual([2]);
      expect(saved[0].runBurstStandard).toBe("Q bục 2");
    } finally {
      await qa.close();
    }
  });

  test("QA-A2 @role role khác QA (kể cả ADMIN) → 403, dữ liệu QA không đổi", async ({ browser }) => {
    const code = q("QA-A2");
    const qa = await apiSession(browser, "qa");
    try {
      const before = await readAllQa(qa.page, code, QA_LAYERS.length);
      const body = bodyFor(QA_LAYERS.length, QA_LAYERS.map((n, i) => fullQa(i + 1, n, { tag: "A2" })));
      for (const role of OTHER_ROLES) {
        const as = await apiSession(browser, role);
        try {
          expect.soft((await putQa(as.page, code, body)).status, `${role} PUT /qa`).toBe(403);
        } finally {
          await as.close();
        }
      }
      expect(await readAllQa(qa.page, code, QA_LAYERS.length), "dữ liệu QA không đổi").toEqual(before);
    } finally {
      await qa.close();
    }
  });

  test("QA-A3 không token → 401", async ({ browser }) => {
    const code = q("QA-A3");
    const qa = await apiSession(browser, "qa");
    try {
      expect(await apiNoAuth(qa.page, "PUT", `/quotations/${code}/qa`, bodyFor(1, [fullQa(1, 3)]))).toBe(401);
    } finally {
      await qa.close();
    }
  });

  test("QA-A4 nháp (QA không đọc được) → 404", async ({ browser, tracked }) => {
    const sales = await apiSession(browser, "sales");
    const qa = await apiSession(browser, "qa");
    try {
      const code = await createDraftFor(sales.page, sit(), [qaSalesLine(1, 3, `${RUN_TAG} QA-A4`)]);
      tracked.push(code);
      // openapi: «Quotation not found or not readable → 404»; nháp không hiện với role khác Sales chủ.
      expect((await putQa(qa.page, code, bodyFor(1, [fullQa(1, 3)]))).status).toBe(404);
    } finally {
      await sales.close();
      await qa.close();
    }
  });

  test("QA-A5 báo giá đã cancel → 409, dữ liệu QA không đổi", async ({ browser }) => {
    const code = q("QA-A5");
    const admin = await apiSession(browser, "admin");
    const qa = await apiSession(browser, "qa");
    try {
      expect((await apiCall(admin.page, "POST", `/quotations/${code}/cancel`, {})).status, "ADMIN cancel").toBe(200);
      const before = await readAllQa(qa.page, code, 1);
      expect((await putQa(qa.page, code, bodyFor(1, [fullQa(1, 3)]))).status).toBe(409);
      expect(await readAllQa(qa.page, code, 1)).toEqual(before);
    } finally {
      await admin.close();
      await qa.close();
    }
  });

  test("QA-A6 @role presign section qa: get → 404, put/delete → 403 mọi role, kể cả QA và ADMIN", async ({ browser }) => {
    const code = q("QA-A6");
    const objectKey = `quotations/${code}/1/qa/qa-a6.png`;
    const bodies = {
      put: { action: "put", bucket: ATTACHMENTS_BUCKET, objectKey, contentType: "image/png", contentLength: 10 },
      get: { action: "get", bucket: ATTACHMENTS_BUCKET, objectKey },
      delete: { action: "delete", bucket: ATTACHMENTS_BUCKET, objectKey },
    };
    for (const role of ALL_ROLES) {
      const as = await apiSession(browser, role);
      try {
        for (const [action, body] of Object.entries(bodies)) {
          expect.soft((await apiCall(as.page, "POST", "/storage/presign", body)).status, `${role} ${action}`).toBe(action === "get" ? 404 : 403);
        }
      } finally {
        await as.close();
      }
    }
  });

  test("QA-A7 QA start / complete task chung qa_rnd_review → 403, báo giá vẫn qa_rnd_review", async ({ browser }) => {
    const code = q("QA-A7");
    const qa = await apiSession(browser, "qa");
    try {
      await saveQaOk(qa.page, code, bodyFor(1, [fullQa(1, 3)]));
      expect.soft((await apiCall(qa.page, "POST", `/quotations/${code}/tasks/qa_rnd_review/start`, {})).status, "start").toBe(403);
      expect.soft((await apiCall(qa.page, "POST", `/quotations/${code}/tasks/qa_rnd_review/complete`, {})).status, "complete").toBe(403);
      const got = await apiCall(qa.page, "GET", `/quotations/${code}`);
      expect((got.json as { quotation: { workflowStatus: string } }).quotation.workflowStatus).toBe("qa_rnd_review");
    } finally {
      await qa.close();
    }
  });
});
