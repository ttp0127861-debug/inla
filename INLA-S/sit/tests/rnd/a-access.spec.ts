import type { Page } from "@playwright/test";
import { test, expect, useSitCustomer } from "../../lib/sale-submit.ts";
import { apiCall, apiCallDirect, apiNoAuth, ATTACHMENTS_BUCKET, urlStatus } from "../../lib/fixtures.ts";
import { hasAccount, type Role } from "../../lib/accounts.ts";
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
  rolePage,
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
const data = prepared(async (browser, codes) => {
  const list = await Promise.all(STATUSES.map((status) => quotationAt(browser, sit(), codes, `${RUN_TAG} RND-A ${status}`, status)));
  const at = Object.fromEntries(STATUSES.map((s, i) => [s, list[i]])) as Record<Status, string>;
  await asRole(browser, "rnd", (page) => uploadRndOk(page, at.qa_rnd_review, 1, "a-file.pdf"));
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
  test("RND-A1 R&D lưu báo giá qa_rnd_review → 200, response chỉ gồm dòng includesRndDetail true", async ({ browser }) => {
    await asRole(browser, "rnd", async (page) => {
      const saved = await saveRndOk(page, at("qa_rnd_review"), rndBody(1, [fullRnd(1, { tag: "A1" })]));
      expect(saved.map((l) => l.lineNumber)).toEqual([1]);
      expect(saved[0].productionPlan).toBe("A1 productionPlan 1");
      const none = await saveRndOk(page, at("qa_rnd_review"), { lineItems: [{ lineNumber: 1, includesRndDetail: false }] });
      expect(none, "dòng false không có trong response").toEqual([]);
    });
  });

  for (const status of STATUSES) {
    test(`RND-A2 @role ma trận PUT /rnd: mọi role ở ${status}`, async ({ browser }) => {
      const code = at(status);
      const body = rndBody(1, [fullRnd(1, { tag: "A2" })]);
      const blocked = status !== "draft" && status !== "qa_rnd_review";
      const before = blocked ? await asRole(browser, "rnd", (page) => readRnd(page, code, 1)) : undefined;
      await eachRole(browser, ALL_ROLES, async (page, role) => {
        const expected = role === "rnd" ? RND_PUT_BY_STATUS[status] : 403;
        const res = await putRnd(page, code, body);
        expect.soft(res.status, `${role} PUT /rnd ở ${status}: ${JSON.stringify(res.json)}`).toBe(expected);
      });
      if (blocked) {
        // Bị chặn thì dữ liệu R&D giữ nguyên: bản lưu lúc Hoàn thành (tag mặc định "R"), hoặc chưa có gì với báo giá
        // bị ADMIN cancel ngay ở qa_rnd_review. So với bản đọc trước khi PUT.
        const row = await asRole(browser, "rnd", (page) => readRnd(page, code, 1));
        expect(row, "dữ liệu R&D không đổi").toEqual(before);
        if (status !== "cancelled") expect(row.productionPlan).toBe("R productionPlan 1");
      }
    });
  }

  test("RND-A3 không token → 401 cho PUT /rnd và GET …/rnd", async ({ browser }) => {
    await asRole(browser, "rnd", async (page) => {
      const code = at("qa_rnd_review");
      expect.soft(await apiNoAuth(page, "PUT", `/quotations/${code}/rnd`, rndBody(1, [fullRnd(1)])), "PUT").toBe(401);
      expect.soft(await apiNoAuth(page, "GET", `/quotations/${code}/line-items/1/rnd`), "GET").toBe(401);
    });
  });

  test("RND-A4 @role đọc GET …/line-items/{n}/rnd: mọi role đọc được báo giá đã gửi; nháp chỉ Sales chủ", async ({ browser }) => {
    await eachRole(browser, ALL_ROLES, async (page, role) => {
      const a = await apiCall(page, "GET", `/quotations/${at("qa_rnd_review")}/line-items/1/rnd`);
      expect.soft(a.status, `${role} đọc báo giá đã gửi`).toBe(200);
      if (a.status === 200) {
        expect.soft((a.json as { printPlates?: unknown[] }).printPlates, `${role} đủ 7 bảng in`).toHaveLength(7);
        const files = ((a.json as { attachments?: { fileName: string }[] }).attachments ?? []).map((f) => f.fileName);
        expect.soft(files, `${role} thấy tệp R&D`).toContain("a-file.pdf");
      }
      const d = await apiCall(page, "GET", `/quotations/${at("draft")}/line-items/1/rnd`);
      expect.soft(d.status, `${role} đọc nháp`).toBe(role === "sales" ? 200 : 404);
    });
  });

  test("RND-A5 GET …/rnd: dòng không tồn tại → 404; lineNumber 0 hoặc chữ → 400", async ({ browser }) => {
    await asRole(browser, "rnd", async (page) => {
      const code = at("qa_rnd_review");
      expect.soft((await apiCall(page, "GET", `/quotations/${code}/line-items/99/rnd`)).status, "dòng 99").toBe(404);
      expect.soft((await apiCall(page, "GET", `/quotations/${code}/line-items/0/rnd`)).status, "dòng 0").toBe(400);
      expect.soft((await apiCall(page, "GET", `/quotations/${code}/line-items/abc/rnd`)).status, "dòng abc").toBe(400);
    });
  });

  test("RND-A6 QA và R&D tách bạch: QA lưu không đổi dữ liệu R&D, R&D lưu không đổi dữ liệu QA", async ({ browser }) => {
    const code = at("qa_rnd_review");
    const rnd = await rolePage(browser, "rnd");
    const qa = await rolePage(browser, "qa");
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

  // Route không tồn tại: API Gateway trả 404 không kèm CORS, nên gọi từ Node (apiCallDirect) thay vì fetch trong trang.
  test("RND-A7 route R&D cũ đã bỏ: PUT …/line-items/{n}/rnd, GET/PUT development-minutes → 404", async ({ browser }) => {
    const code = at("qa_rnd_review");
    await asRole(browser, "rnd", async (page) => {
      expect.soft((await apiCallDirect(page, "PUT", `/quotations/${code}/line-items/1/rnd`, fullRnd(1))).status, "PUT theo dòng").toBe(404);
      expect.soft((await apiCallDirect(page, "GET", `/quotations/${code}/development-minutes`)).status, "GET biên bản").toBe(404);
      expect.soft((await apiCallDirect(page, "PUT", `/quotations/${code}/development-minutes`, { content: "x" })).status, "PUT biên bản").toBe(404);
      const detail = await apiCall(page, "GET", `/quotations/${code}`);
      expect(JSON.stringify(detail.json), "detail không còn developmentMinutes").not.toContain("developmentMinutes");
    });
  });

  test("RND-A8 @role presign section rnd: put/delete chỉ R&D (role khác, kể cả ADMIN → 403); get mọi role đọc được", async ({ browser }) => {
    const code = at("qa_rnd_review");
    const key = storageKey(code, 1, "rnd", "a-file.pdf");
    await eachRole(browser, ALL_ROLES, async (page, role) => {
      const put = await presign(page, "put", storageKey(code, 1, "rnd", `a8-${role}.pdf`), { contentType: "application/pdf", contentLength: 100 });
      expect.soft(put.status, `${role} presign put`).toBe(role === "rnd" ? 200 : 403);
      expect.soft((await presign(page, "delete", key)).status, `${role} presign delete`).toBe(role === "rnd" ? 200 : 403);
      expect.soft((await presign(page, "get", key)).status, `${role} presign get`).toBe(200);
    });
  });

  test("RND-A9 @role confirm / xóa tệp rnd bởi role khác (kể cả ADMIN) → 403, tệp giữ nguyên", async ({ browser }) => {
    const code = at("qa_rnd_review");
    await eachRole(browser, NON_RND_ROLES, async (page, role) => {
      expect.soft((await confirmOnly(page, code, 1, `a9-${role}.pdf`)).status, `${role} confirm`).toBe(403);
      expect.soft((await deleteFile(page, code, attachmentId(1, "a-file.pdf"))).status, `${role} xóa`).toBe(403);
    });
    const files = await asRole(browser, "rnd", async (page) => (await readRnd(page, code, 1)).attachments.map((f) => f.fileName));
    expect(files, "tệp của R&D còn, không có tệp của role khác").toEqual(["a-file.pdf"]);
  });

  test("RND-A10 R&D sau Hoàn thành (executor_consolidation): presign put/delete 403, confirm / xóa 409", async ({ browser }) => {
    const code = at("executor_consolidation");
    await asRole(browser, "rnd", async (page) => {
      expect.soft((await presign(page, "put", storageKey(code, 1, "rnd", "a10.pdf"), { contentType: "application/pdf", contentLength: 100 })).status, "presign put").toBe(403);
      expect.soft((await presign(page, "delete", storageKey(code, 1, "rnd", "rnd-1.pdf"))).status, "presign delete").toBe(403);
      expect.soft((await confirmOnly(page, code, 1, "a10.pdf")).status, "confirm").toBe(409);
      expect.soft((await deleteFile(page, code, attachmentId(1, "rnd-1.pdf"))).status, "xóa").toBe(409);
      expect((await readRnd(page, code, 1)).attachments.map((f) => f.fileName), "tệp không đổi").toEqual(["rnd-1.pdf"]);
    });
  });

  test("RND-A11 @role Hoàn thành task chung: role khác R&D (gồm QA, ADMIN) → 403; báo giá vẫn qa_rnd_review", async ({ browser }) => {
    const code = at("qa_rnd_review");
    await eachRole(browser, NON_RND_ROLES, async (page, role) => {
      expect.soft((await completeRnd(page, code)).status, `${role} complete`).toBe(403);
    });
    expect(await asRole(browser, "rnd", (page) => workflowStatusOf(page, code))).toBe("qa_rnd_review");
  });

  test("RND-A12 Hoàn thành hai lần → lần hai 409; Hoàn thành nháp → 404", async ({ browser }) => {
    await asRole(browser, "rnd", async (page) => {
      expect.soft((await completeRnd(page, at("executor_consolidation"))).status, "lần hai").toBe(409);
      expect.soft((await completeRnd(page, at("draft"))).status, "nháp").toBe(404);
      expect(await workflowStatusOf(page, at("executor_consolidation"))).toBe("executor_consolidation");
    });
  });

  test("RND-A13 presign put rnd trên nháp (R&D không đọc được) → 404", async ({ browser }) => {
    await asRole(browser, "rnd", async (page) => {
      const res = await apiCall(page, "POST", "/storage/presign", {
        action: "put",
        bucket: ATTACHMENTS_BUCKET,
        objectKey: storageKey(at("draft"), 1, "rnd", "a13.pdf"),
        contentType: "application/pdf",
        contentLength: 100,
      });
      expect(res.status).toBe(404);
    });
  });

  test("RND-A14 sau Hoàn thành: EXECUTOR, DIRECTOR, ACCOUNTING đọc được dữ liệu R&D và tệp R&D", async ({ browser }) => {
    await eachRole(browser, ["executor", "director", "accounting"], async (page, role) => {
      const got = await readRnd(page, at("executor_consolidation"), 1);
      expectRndStored(got, fullRnd(1));
      expect.soft(got.attachments.map((f) => f.fileName), `${role} thấy tệp R&D`).toEqual(["rnd-1.pdf"]);
    });
  });

  test("RND-A15 @role tải tệp R&D đã gửi: mọi role đọc được báo giá presign get 200 và tải về 200 (object có trên S3); sales2 → 404", async ({ browser }) => {
    const key = storageKey(at("executor_consolidation"), 1, "rnd", "rnd-1.pdf");
    await eachRole(browser, ALL_ROLES, async (page, role) => {
      const get = await presign(page, "get", key);
      expect.soft(get.status, `${role} presign get`).toBe(200);
      if (get.status === 200) expect.soft(await urlStatus(page, (get.json as { url: string }).url), `${role} tải về`).toBe(200);
    });
    if (hasAccount("sales2")) {
      // SALES chỉ tải tệp trên báo giá của chính mình.
      await asRole(browser, "sales2", async (page) => expect((await presign(page, "get", key)).status, "sales2 presign get").toBe(404));
    }
  });

  test("RND-A16 @role báo giá đã gửi: section executor_intake get → 404, put / delete / confirm / xóa → 403 mọi role; executor_consolidation chỉ EXECUTOR ghi (EXEC-F); put / delete section sales → 404", async ({ browser }) => {
    const code = at("executor_consolidation");
    const roles: Role[] = [...ALL_ROLES, ...(hasAccount("sales2") ? (["sales2"] as Role[]) : [])];
    const pdf = { contentType: "application/pdf", contentLength: 100 };
    // Mọi role và mọi lệnh chạy song song (chỉ đọc / bị chặn, không phụ thuộc nhau) để case nằm trong 20 giây.
    const checks = (page: Page, role: Role): [string, Promise<{ status: number }>, number][] => {
      // sales2 không đọc được báo giá của sales: API quotation trả 404 trước khi xét section.
      const api = role === "sales2" ? 404 : 403;
      const salesKey = storageKey(code, 1, "sales", "a16.pdf");
      return [
        ...(["executor_intake"] as const).flatMap((section): [string, Promise<{ status: number }>, number][] => {
          const key = storageKey(code, 1, section, "a16.pdf");
          // Chỉ xin URL, không gọi URL nhận được.
          return [
            [`presign get ${section}`, presign(page, "get", key), 404],
            [`presign put ${section}`, presign(page, "put", key, pdf), 403],
            [`presign delete ${section}`, presign(page, "delete", key), 403],
            [`confirm ${section}`, confirmOnly(page, code, 1, "a16.pdf", { section }), api],
            [`xóa ${section}`, deleteFile(page, code, attachmentId(1, "a16.pdf", section)), api],
          ];
        }),
        // Section executor_consolidation (QUO-08, 2026-12-08): có tệp, chỉ EXECUTOR ghi khi executor_consolidation.
        // Tệp a16.pdf không có → presign get 404 mọi role. Không confirm bằng EXECUTOR để không tạo tệp trên báo giá dùng chung.
        ...((): [string, Promise<{ status: number }>, number][] => {
          const section = "executor_consolidation";
          const key = storageKey(code, 1, section, "a16.pdf");
          // sales2 không đọc được báo giá → 404; EXECUTOR được ký URL; role khác đọc được nhưng không được ghi → 403.
          const write = role === "sales2" ? 404 : role === "executor" ? 200 : 403;
          return [
            [`presign get ${section}`, presign(page, "get", key), 404],
            [`presign put ${section}`, presign(page, "put", key, pdf), write],
            [`presign delete ${section}`, presign(page, "delete", key), write],
            ...(role === "executor"
              ? ([[`xóa ${section} (không có tệp)`, deleteFile(page, code, attachmentId(1, "a16.pdf", section)), 404]] as [string, Promise<{ status: number }>, number][])
              : ([
                  [`confirm ${section}`, confirmOnly(page, code, 1, "a16.pdf", { section }), api],
                  [`xóa ${section}`, deleteFile(page, code, attachmentId(1, "a16.pdf", section)), api],
                ] as [string, Promise<{ status: number }>, number][])),
          ];
        })(),
        // Section sales: chỉ SALES chủ khi còn nháp; báo giá đã gửi → 404 với mọi role, kể cả SALES chủ.
        ["presign put sales", presign(page, "put", salesKey, pdf), 404],
        ["presign delete sales", presign(page, "delete", salesKey), 404],
      ];
    };
    await Promise.all(
      roles.map(async (role) => {
        const page = await rolePage(browser, role);
        const list = checks(page, role);
        const statuses = await Promise.all(list.map(([, res]) => res.then((r) => r.status)));
        list.forEach(([name, , expected], i) => expect.soft(statuses[i], `${role} ${name}`).toBe(expected));
      }),
    );
    const files = await asRole(browser, "rnd", async (page) => (await readRnd(page, code, 1)).attachments.map((f) => f.fileName));
    expect(files, "tệp R&D không đổi").toEqual(["rnd-1.pdf"]);
  });
});
