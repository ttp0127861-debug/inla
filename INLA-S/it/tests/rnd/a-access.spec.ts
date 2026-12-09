import { test, expect, useSitCustomer } from "../../lib/test.ts";
import { apiCall, apiNoAuth, ATTACHMENTS_BUCKET, session, urlStatus } from "../../lib/client.ts";
import { hasAccount, type Role } from "../../lib/accounts.ts";
import { RUN_TAG } from "../../lib/data.ts";
import { bodyFor as qaBodyFor, fullQa, readAllQa, saveQaOk } from "../../lib/qa.ts";
import {
  ALL_ROLES,
  NON_RND_ROLES,
  STATUSES,
  asRole,
  attachmentId,
  completeRnd,
  confirmOnly,
  deleteFile,
  eachRole,
  expectRndStored,
  fullRnd,
  prepared,
  presign,
  putRnd,
  quotationAt,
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
 *
 * Dữ liệu dựng một lần cho cả file (`beforeAll`, song song): 7 báo giá 1 dòng, mỗi trạng thái một báo giá, đi luồng thật
 * (R&D Hoàn thành với `fullRnd(1)` + tệp `rnd-1.pdf`, EXECUTOR, DIRECTOR, ADMIN cancel). Báo giá `qa_rnd_review` có QA
 * hợp lệ và một tệp R&D `a-file.pdf`. Case chỉ đọc hoặc bị chặn dùng chung các báo giá này.
 */
const sit = useSitCustomer();
const data = prepared(async (codes) => {
  const list = await Promise.all(STATUSES.map((status) => quotationAt(sit(), codes, `${RUN_TAG} RND-A ${status}`, status)));
  const at = Object.fromEntries(STATUSES.map((s, i) => [s, list[i]])) as Record<Status, string>;
  await asRole("rnd", (api) => uploadRndOk(api, at.qa_rnd_review, 1, "a-file.pdf"));
  return { at };
});
const at = (status: Status) => data().at[status];

/** Kết quả mong đợi của R&D `PUT /rnd` theo trạng thái (role khác R&D luôn 403: kiểm role trước). */
const RND_PUT_BY_STATUS: Record<Status, number> = {
  draft: 404,
  qa_rnd_review: 200,
  executor_consolidation: 409,
  approved: 409,
  rejected: 409,
  cancelled: 409,
};

test.describe("RND-A. Quyền và trạng thái", () => {
  test("RND-A1 R&D lưu báo giá qa_rnd_review → 200, response chỉ gồm dòng includesRndDetail true", async () => {
    await asRole("rnd", async (api) => {
      const saved = await saveRndOk(api, at("qa_rnd_review"), rndBody(1, [fullRnd(1, { tag: "A1" })]));
      expect(saved.map((l) => l.lineNumber)).toEqual([1]);
      expect(saved[0].productionPlan).toBe("A1 productionPlan 1");
      const none = await saveRndOk(api, at("qa_rnd_review"), { lineItems: [{ lineNumber: 1, includesRndDetail: false }] });
      expect(none, "dòng false không có trong response").toEqual([]);
    });
  });

  for (const status of STATUSES) {
    test(`RND-A2 @role ma trận PUT /rnd: mọi role ở ${status}`, async () => {
      const code = at(status);
      const body = rndBody(1, [fullRnd(1, { tag: "A2" })]);
      const blocked = status !== "draft" && status !== "qa_rnd_review";
      const before = blocked ? await asRole("rnd", (api) => readRnd(api, code, 1)) : undefined;
      await eachRole(ALL_ROLES, async (api, role) => {
        const expected = role === "rnd" ? RND_PUT_BY_STATUS[status] : 403;
        const res = await putRnd(api, code, body);
        expect.soft(res.status, `${role} PUT /rnd ở ${status}: ${JSON.stringify(res.json)}`).toBe(expected);
      });
      if (blocked) {
        // Bị chặn thì dữ liệu R&D giữ nguyên: bản lưu lúc Hoàn thành (tag mặc định "R"), hoặc chưa có gì với báo giá
        // bị ADMIN cancel ngay ở qa_rnd_review. So với bản đọc trước khi PUT.
        const row = await asRole("rnd", (api) => readRnd(api, code, 1));
        expect(row, "dữ liệu R&D không đổi").toEqual(before);
        if (status !== "cancelled") expect(row.productionPlan).toBe("R productionPlan 1");
      }
    });
  }

  test("RND-A3 không token → 401 cho PUT /rnd và GET …/rnd", async () => {
    await asRole("rnd", async (api) => {
      const code = at("qa_rnd_review");
      expect.soft(await apiNoAuth("PUT", `/quotations/${code}/rnd`, rndBody(1, [fullRnd(1)])), "PUT").toBe(401);
      expect.soft(await apiNoAuth("GET", `/quotations/${code}/line-items/1/rnd`), "GET").toBe(401);
    });
  });

  test("RND-A4 @role đọc GET …/line-items/{n}/rnd: mọi role đọc được báo giá đã gửi; nháp chỉ Sales chủ", async () => {
    await eachRole(ALL_ROLES, async (api, role) => {
      const a = await apiCall(api, "GET", `/quotations/${at("qa_rnd_review")}/line-items/1/rnd`);
      expect.soft(a.status, `${role} đọc báo giá đã gửi`).toBe(200);
      if (a.status === 200) {
        expect.soft((a.json as { printPlates?: unknown[] }).printPlates, `${role} đủ 7 bảng in`).toHaveLength(7);
        const files = ((a.json as { attachments?: { fileName: string }[] }).attachments ?? []).map((f) => f.fileName);
        expect.soft(files, `${role} thấy tệp R&D`).toContain("a-file.pdf");
      }
      const d = await apiCall(api, "GET", `/quotations/${at("draft")}/line-items/1/rnd`);
      expect.soft(d.status, `${role} đọc nháp`).toBe(role === "sales" ? 200 : 404);
    });
  });

  test("RND-A5 GET …/rnd: dòng không tồn tại → 404; lineNumber 0 hoặc chữ → 400", async () => {
    await asRole("rnd", async (api) => {
      const code = at("qa_rnd_review");
      expect.soft((await apiCall(api, "GET", `/quotations/${code}/line-items/99/rnd`)).status, "dòng 99").toBe(404);
      expect.soft((await apiCall(api, "GET", `/quotations/${code}/line-items/0/rnd`)).status, "dòng 0").toBe(400);
      expect.soft((await apiCall(api, "GET", `/quotations/${code}/line-items/abc/rnd`)).status, "dòng abc").toBe(400);
    });
  });

  test("RND-A6 QA và R&D tách bạch: QA lưu không đổi dữ liệu R&D, R&D lưu không đổi dữ liệu QA", async () => {
    const code = at("qa_rnd_review");
    const rnd = session("rnd");
    const qa = session("qa");
    await saveRndOk(rnd, code, rndBody(1, [fullRnd(1, { tag: "A6" })]));
    const rndBefore = await readRnd(rnd, code, 1);
    const qaBefore = await readAllQa(qa, code, 1);

    await saveQaOk(qa, code, qaBodyFor(1, [fullQa(1, 3, { tag: "A6" })]));
    expect(await readRnd(rnd, code, 1), "QA lưu → R&D không đổi").toEqual(rndBefore);
    const qaAfterQa = await readAllQa(qa, code, 1);
    expect(qaAfterQa).not.toEqual(qaBefore);

    await saveRndOk(rnd, code, rndBody(1, [fullRnd(1, { tag: "A6b" })]));
    expect(await readAllQa(qa, code, 1), "R&D lưu → QA không đổi").toEqual(qaAfterQa);
  });

  // Route không tồn tại: API Gateway trả 404 (IT gọi thẳng từ Node nên đọc được status, không vướng CORS).
  test("RND-A7 route R&D cũ đã bỏ: PUT …/line-items/{n}/rnd, GET/PUT development-minutes → 404", async () => {
    const code = at("qa_rnd_review");
    await asRole("rnd", async (api) => {
      expect.soft((await apiCall(api, "PUT", `/quotations/${code}/line-items/1/rnd`, fullRnd(1))).status, "PUT theo dòng").toBe(404);
      expect.soft((await apiCall(api, "GET", `/quotations/${code}/development-minutes`)).status, "GET biên bản").toBe(404);
      expect.soft((await apiCall(api, "PUT", `/quotations/${code}/development-minutes`, { content: "x" })).status, "PUT biên bản").toBe(404);
      const detail = await apiCall(api, "GET", `/quotations/${code}`);
      expect(JSON.stringify(detail.json), "detail không còn developmentMinutes").not.toContain("developmentMinutes");
    });
  });

  test("RND-A8 @role presign section rnd: put/delete chỉ R&D (role khác, kể cả ADMIN → 403); get mọi role đọc được", async () => {
    const code = at("qa_rnd_review");
    const key = storageKey(code, 1, "rnd", "a-file.pdf");
    await eachRole(ALL_ROLES, async (api, role) => {
      const put = await presign(api, "put", storageKey(code, 1, "rnd", `a8-${role}.pdf`), { contentType: "application/pdf", contentLength: 100 });
      expect.soft(put.status, `${role} presign put`).toBe(role === "rnd" ? 200 : 403);
      expect.soft((await presign(api, "delete", key)).status, `${role} presign delete`).toBe(role === "rnd" ? 200 : 403);
      expect.soft((await presign(api, "get", key)).status, `${role} presign get`).toBe(200);
    });
  });

  test("RND-A9 @role confirm / xóa tệp rnd bởi role khác (kể cả ADMIN) → 403, tệp giữ nguyên", async () => {
    const code = at("qa_rnd_review");
    await eachRole(NON_RND_ROLES, async (api, role) => {
      expect.soft((await confirmOnly(api, code, 1, `a9-${role}.pdf`)).status, `${role} confirm`).toBe(403);
      expect.soft((await deleteFile(api, code, attachmentId(1, "a-file.pdf"))).status, `${role} xóa`).toBe(403);
    });
    const files = await asRole("rnd", async (api) => (await readRnd(api, code, 1)).attachments.map((f) => f.fileName));
    expect(files, "tệp của R&D còn, không có tệp của role khác").toEqual(["a-file.pdf"]);
  });

  test("RND-A10 R&D sau Hoàn thành (executor_consolidation): presign put/delete 403, confirm / xóa 409", async () => {
    const code = at("executor_consolidation");
    await asRole("rnd", async (api) => {
      expect.soft((await presign(api, "put", storageKey(code, 1, "rnd", "a10.pdf"), { contentType: "application/pdf", contentLength: 100 })).status, "presign put").toBe(403);
      expect.soft((await presign(api, "delete", storageKey(code, 1, "rnd", "rnd-1.pdf"))).status, "presign delete").toBe(403);
      expect.soft((await confirmOnly(api, code, 1, "a10.pdf")).status, "confirm").toBe(409);
      expect.soft((await deleteFile(api, code, attachmentId(1, "rnd-1.pdf"))).status, "xóa").toBe(409);
      expect((await readRnd(api, code, 1)).attachments.map((f) => f.fileName), "tệp không đổi").toEqual(["rnd-1.pdf"]);
    });
  });

  test("RND-A11 @role Hoàn thành task chung: role khác R&D (gồm QA, ADMIN) → 403; báo giá vẫn qa_rnd_review", async () => {
    const code = at("qa_rnd_review");
    await eachRole(NON_RND_ROLES, async (api, role) => {
      expect.soft((await completeRnd(api, code)).status, `${role} complete`).toBe(403);
    });
    expect(await asRole("rnd", (api) => workflowStatusOf(api, code))).toBe("qa_rnd_review");
  });

  test("RND-A12 Hoàn thành hai lần → lần hai 409; Hoàn thành nháp → 404", async () => {
    await asRole("rnd", async (api) => {
      expect.soft((await completeRnd(api, at("executor_consolidation"))).status, "lần hai").toBe(409);
      expect.soft((await completeRnd(api, at("draft"))).status, "nháp").toBe(404);
      expect(await workflowStatusOf(api, at("executor_consolidation"))).toBe("executor_consolidation");
    });
  });

  test("RND-A13 presign put rnd trên nháp (R&D không đọc được) → 404", async () => {
    await asRole("rnd", async (api) => {
      const res = await apiCall(api, "POST", "/storage/presign", {
        action: "put",
        bucket: ATTACHMENTS_BUCKET,
        objectKey: storageKey(at("draft"), 1, "rnd", "a13.pdf"),
        contentType: "application/pdf",
        contentLength: 100,
      });
      expect(res.status).toBe(404);
    });
  });

  test("RND-A14 sau Hoàn thành: EXECUTOR, DIRECTOR, ACCOUNTING đọc được dữ liệu R&D và tệp R&D", async () => {
    await eachRole(["executor", "director", "accounting"], async (api, role) => {
      const got = await readRnd(api, at("executor_consolidation"), 1);
      expectRndStored(got, fullRnd(1));
      expect.soft(got.attachments.map((f) => f.fileName), `${role} thấy tệp R&D`).toEqual(["rnd-1.pdf"]);
    });
  });

  test("RND-A15 @role tải tệp R&D đã gửi: mọi role đọc được báo giá presign get 200 và tải về 200 (object có trên S3); sales2 → 404", async () => {
    const key = storageKey(at("executor_consolidation"), 1, "rnd", "rnd-1.pdf");
    await eachRole(ALL_ROLES, async (api, role) => {
      const get = await presign(api, "get", key);
      expect.soft(get.status, `${role} presign get`).toBe(200);
      if (get.status === 200) expect.soft(await urlStatus((get.json as { url: string }).url), `${role} tải về`).toBe(200);
    });
    if (hasAccount("sales2")) {
      // SALES chỉ tải tệp trên báo giá của chính mình.
      await asRole("sales2", async (api) => expect((await presign(api, "get", key)).status, "sales2 presign get").toBe(404));
    }
  });

  // Ma trận quyền tệp đính kèm (role × trạng thái × section × presign/confirm/xóa, gồm sales2) được phủ 100% bằng UT:
  // backend/quotation/test/attachment-permission-matrix.test.js (quyết định quyền) và backend/s3/test/presign-scope.test.js
  // (map allowed/forbidden → 200/403/404). IT chỉ giữ 1 happy case và 1 exceptional case để kiểm dây nối thật
  // (token → Lambda s3 → Lambda quotation → DB). Không thêm role/section vào đây: chạy cả ma trận trên API dev làm
  // Lambda trả 500 «Unexpected error» ngẫu nhiên vì quá tải.
  test("RND-A16 presign put section executor_consolidation ở executor_consolidation: EXECUTOR → 200; R&D → 403", async () => {
    const code = at("executor_consolidation");
    const key = storageKey(code, 1, "executor_consolidation", "a16.pdf");
    const pdf = { contentType: "application/pdf", contentLength: 100 };
    await asRole("executor", async (api) => expect((await presign(api, "put", key, pdf)).status, "EXECUTOR (happy)").toBe(200));
    await asRole("rnd", async (api) => expect((await presign(api, "put", key, pdf)).status, "R&D (exceptional)").toBe(403));
  });
});
