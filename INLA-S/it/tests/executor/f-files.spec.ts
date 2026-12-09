import { test, expect, useSitCustomer, prepared } from "../../lib/test.ts";
import { apiCall, asRole, eachRole, urlStatus } from "../../lib/client.ts";
import { RUN_TAG } from "../../lib/data.ts";
import { readExecutor } from "../../lib/executor.ts";
import { ALL_ROLES, attachmentId, confirmOnly, deleteFile, presign, quotationAt, storageKey, uploadFile } from "../../lib/rnd.ts";

/**
 * EXEC-F. Tệp EXECUTOR theo SKU (QUO-08, section `executor_consolidation`, user decision 2026-12-08):
 * chỉ EXECUTOR, chỉ khi báo giá ở `executor_consolidation`, tối đa 3 tệp mỗi SKU, không bắt buộc khi Hoàn thành.
 * Danh sách: `attachments` trong `GET …/line-items/{n}/executor`. Mọi role đọc được báo giá đều tải xuống được.
 *
 * Dữ liệu dựng một lần (`beforeAll`, song song): báo giá 1 dòng ở `executor_consolidation` (mỗi case một báo giá
 * vì case ghi tệp) và một báo giá ở `qa_rnd_review`, một ở `approved`.
 */
test.describe.configure({ timeout: 45_000 });
const sit = useSitCustomer();
const SECTION = "executor_consolidation";
const KEYS = ["f1", "f2", "review", "approved"] as const;
type Key = (typeof KEYS)[number];
const data = prepared(async (codes) => {
  const status = (k: Key) => (k === "review" ? "qa_rnd_review" : k === "approved" ? "approved" : "executor_consolidation");
  const list = await Promise.all(KEYS.map((k) => quotationAt(sit(), codes, `${RUN_TAG} EXEC-F ${k}`, status(k))));
  return Object.fromEntries(KEYS.map((k, i) => [k, list[i]])) as Record<Key, string>;
});
const q = (key: Key) => data()[key];
const pdf = { contentType: "application/pdf", contentLength: 100 };
const names = async (api: Parameters<typeof readExecutor>[0], code: string) =>
  ((await readExecutor(api, code, 1)).attachments ?? []).map((f) => f.fileName).sort();

test.describe("EXEC-F. Tệp EXECUTOR theo SKU", () => {
  test("EXEC-F1 EXECUTOR tải 3 tệp (presign → S3 → confirm 201), tệp thứ 4 → 409; GET …/executor trả đủ 3; xóa tệp của mình", async () => {
    const code = q("f1");
    await asRole("executor", async (api) => {
      for (const name of ["f1-a.pdf", "f1-b.png", "f1-c.pdf"]) {
        const res = await uploadFile(api, code, 1, name, SECTION);
        expect.soft(res.status, `confirm ${name}: ${JSON.stringify(res.json)}`).toBe(201);
      }
      expect(await names(api, code), "đủ 3 tệp").toEqual(["f1-a.pdf", "f1-b.png", "f1-c.pdf"]);
      const fourth = await confirmOnly(api, code, 1, "f1-d.pdf", { section: SECTION });
      expect.soft(fourth.status, "tệp thứ 4").toBe(409);
      expect.soft(JSON.stringify(fourth.json)).toMatch(/Maximum 3 attachments/);
      const sameName = await confirmOnly(api, code, 1, "f1-a.pdf", { section: SECTION });
      expect.soft(sameName.status, "ghi đè cùng tên khi đã đủ 3").toBe(201);
      expect.soft((await deleteFile(api, code, attachmentId(1, "f1-c.pdf", SECTION))).status, "xóa tệp của mình").toBe(200);
      expect(await names(api, code), "còn 2 tệp").toEqual(["f1-a.pdf", "f1-b.png"]);
    });
  });

  test("EXEC-F2 @role role khác EXECUTOR: presign put / delete → 403, confirm / xóa → 403; mọi role tải xuống tệp EXECUTOR (presign get 200)", async () => {
    const code = q("f2");
    await asRole("executor", async (api) => {
      expect((await uploadFile(api, code, 1, "f2.pdf", SECTION)).status, "EXECUTOR tải tệp").toBe(201);
    });
    const key = storageKey(code, 1, SECTION, "f2.pdf");
    await eachRole(ALL_ROLES, async (api, role) => {
      const get = await presign(api, "get", key);
      expect.soft(get.status, `${role} presign get`).toBe(200);
      if (get.status === 200) expect.soft(await urlStatus((get.json as { url: string }).url), `${role} tải về`).toBe(200);
      if (role === "executor") return;
      expect.soft((await presign(api, "put", storageKey(code, 1, SECTION, `f2-${role}.pdf`), pdf)).status, `${role} presign put`).toBe(403);
      expect.soft((await presign(api, "delete", key)).status, `${role} presign delete`).toBe(403);
      expect.soft((await confirmOnly(api, code, 1, `f2-${role}.pdf`, { section: SECTION })).status, `${role} confirm`).toBe(403);
      expect.soft((await deleteFile(api, code, attachmentId(1, "f2.pdf", SECTION))).status, `${role} xóa`).toBe(403);
    });
    expect(await asRole("executor", (api) => names(api, code)), "tệp không đổi").toEqual(["f2.pdf"]);
    // QUO-11 tab «File đính kèm»: mọi role đọc được báo giá thấy tệp EXECUTOR trong GET …/attachments.
    await eachRole(ALL_ROLES, async (api, role) => {
      const res = await apiCall(api, "GET", `/quotations/${code}/attachments`);
      expect.soft(res.status, `${role} GET attachments`).toBe(200);
      const files = ((res.json as { attachments?: { fileName: string; section: string }[] }).attachments ?? []).filter((f) => f.section === SECTION);
      expect.soft(files.map((f) => f.fileName), `${role} thấy tệp EXECUTOR`).toEqual(["f2.pdf"]);
    });
  });

  test("EXEC-F3 EXECUTOR ngoài executor_consolidation (qa_rnd_review, approved): presign put / delete → 403, confirm → 409", async () => {
    await asRole("executor", async (api) => {
      for (const key of ["review", "approved"] as const) {
        const code = q(key);
        expect.soft((await presign(api, "put", storageKey(code, 1, SECTION, "f3.pdf"), pdf)).status, `${key} presign put`).toBe(403);
        expect.soft((await presign(api, "delete", storageKey(code, 1, SECTION, "f3.pdf"))).status, `${key} presign delete`).toBe(403);
        expect.soft((await confirmOnly(api, code, 1, "f3.pdf", { section: SECTION })).status, `${key} confirm`).toBe(409);
        expect.soft(await names(api, code), `${key} không có tệp`).toEqual([]);
      }
    });
  });

});
