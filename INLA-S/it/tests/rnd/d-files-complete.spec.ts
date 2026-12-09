import { test, expect, useSitCustomer } from "../../lib/test.ts";
import { session, urlStatus } from "../../lib/client.ts";
import { eventsOf, openTasksOf, RUN_TAG } from "../../lib/data.ts";
import { bodyFor as qaBodyFor, fullQa, putQa } from "../../lib/qa.ts";
import {
  asRole,
  attachmentId,
  completeRnd,
  confirmOnly,
  createRndQuotation,
  deleteFile,
  errorMessage,
  fullRnd,
  listFiles,
  OTHER_MAX_FILES,
  prepared,
  presign,
  putRnd,
  quotationAt,
  RND_MAX_FILES,
  rndBody,
  saveRndOk,
  storageKey,
  uploadOnePerLine,
  uploadRndOk,
  workflowStatusOf,
} from "../../lib/rnd.ts";

/**
 * RND-D. Tệp R&D (section `rnd`, tối đa 10 mỗi SKU) và Hoàn thành task chung `qa_rnd_review` (QUO-07):
 * backend kiểm theo thứ tự QA mọi dòng → R&D mọi dòng → mỗi SKU ≥ 1 tệp R&D đang sống, rồi chuyển
 * `executor_consolidation`. Luật loại tệp/dung lượng/dòng/storageKey (D4), message thiếu tệp (D7), thứ tự kiểm QA → R&D → tệp (D12),
 * QA sai (D10) và R&D thiếu dữ liệu (D11) đã chuyển sang unit test (`backend/quotation/test`: attachment-confirm, qa-rnd-shared-task,
 * rnd-complete-validation). Danh sách tệp đọc từ `attachments` của `GET …/line-items/{n}/rnd` (như Sales).
 */
const sit = useSitCustomer();
const L = 7;

/**
 * Dựng một lần, song song: `files` 7 dòng (mỗi case tệp dùng dòng riêng: D1 dòng 1–2, D2 dòng 3–4, D5 dòng 7),
 * một nháp cho D3, và mỗi case Hoàn thành một báo giá đã có sẵn điều kiện tiền đề (QA, R&D, tệp) của case đó.
 */
const data = prepared(async (codes) => {
  const rnd = session("rnd");
  const make = (name: string, layers: number[], qa = true) => createRndQuotation(sit(), codes, `${RUN_TAG} ${name}`, layers, { qa });
  const [files, draft, d6, d8, d9] = await Promise.all([
    make("RND-D tệp", Array(L).fill(3), false),
    quotationAt(sit(), codes, `${RUN_TAG} RND-D3`, "draft"),
    make("RND-D6", [3, 5]),
    make("RND-D8", [3, 5, 7]),
    make("RND-D9", [3]),
  ]);
  await Promise.all([
    (async () => {
      await saveRndOk(rnd, d6, rndBody(2, [fullRnd(1), fullRnd(2)]));
      await uploadOnePerLine(rnd, d6, 2);
    })(),
    (async () => {
      await saveRndOk(rnd, d8, rndBody(3, [fullRnd(1), fullRnd(2), fullRnd(3)]));
      await uploadRndOk(rnd, d8, 1, "d8-1.pdf");
      await uploadRndOk(rnd, d8, 1, "d8-2.pdf");
    })(),
    (async () => {
      await saveRndOk(rnd, d9, rndBody(1, [fullRnd(1)]));
      await uploadRndOk(rnd, d9, 1, "d9.pdf");
    })(),
  ]);
  return { files, draft, d6, d8, d9 };
});
const MISSING_FILE = (n: number) => `Dòng ${n} — Cần ít nhất 1 tệp đính kèm R&D`;

test.describe("RND-D. Tệp R&D", () => {
  test("RND-D1 tải tệp thật (presign → S3 → confirm) → có trong GET …/rnd của đúng dòng, mới nhất trước; tải được về", async () => {
    const code = data().files;
    await asRole("rnd", async (api) => {
      const first = await uploadRndOk(api, code, 1, "d1-a.pdf");
      expect(first).toMatchObject({ fileName: "d1-a.pdf", section: "rnd", lineNumber: 1 });
      await uploadRndOk(api, code, 1, "d1-b.png");
      const files = await listFiles(api, code, 1);
      expect(files.map((f) => f.fileName), "mới nhất trước").toEqual(["d1-b.png", "d1-a.pdf"]);
      expect(files[0].storageKey).toBe(storageKey(code, 1, "rnd", "d1-b.png"));
      expect(await listFiles(api, code, 2), "dòng 2 không có tệp của dòng 1").toEqual([]);
      const get = await presign(api, "get", storageKey(code, 1, "rnd", "d1-a.pdf"));
      expect(get.status).toBe(200);
      const status = await urlStatus((get.json as { url: string }).url);
      expect(status, "tải về từ S3").toBe(200);
    });
  });

  test("RND-D2 tối đa 10 tệp mỗi SKU: tệp 11 → 409; giới hạn tính riêng từng SKU; tệp trùng tên ghi đè không tính thêm", async () => {
    const code = data().files;
    await asRole("rnd", async (api) => {
      const results = await Promise.all(Array.from({ length: RND_MAX_FILES }, (_, i) => confirmOnly(api, code, 3, `d2-${i + 1}.pdf`)));
      expect(results.map((r) => r.status), "10 tệp đầu").toEqual(Array(RND_MAX_FILES).fill(201));
      const over = await confirmOnly(api, code, 3, "d2-11.pdf");
      expect(over.status, JSON.stringify(over.json)).toBe(409);
      expect(errorMessage(over.json)).toContain(`Maximum ${RND_MAX_FILES}`);
      expect((await confirmOnly(api, code, 3, "d2-3.pdf")).status, "trùng tên khi đã đủ 10 → ghi đè").toBe(201);
      expect(await listFiles(api, code, 3)).toHaveLength(RND_MAX_FILES);
      expect((await confirmOnly(api, code, 4, "d2-l4.pdf")).status, "SKU khác vẫn tải được").toBe(201);
    });
  });

  test("RND-D3 phân vùng khác vẫn tối đa 5 (Sales trên nháp)", async () => {
    const draft = data().draft;
    await asRole("sales", async (api) => {
      const results = await Promise.all(Array.from({ length: OTHER_MAX_FILES }, (_, i) => confirmOnly(api, draft, 1, `d3-${i + 1}.pdf`, { section: "sales" })));
      expect(results.map((r) => r.status), "5 tệp đầu").toEqual(Array(OTHER_MAX_FILES).fill(201));
      expect((await confirmOnly(api, draft, 1, "d3-6.pdf", { section: "sales" })).status, "tệp 6").toBe(409);
    });
  });

  test("RND-D5 xóa tệp → biến khỏi danh sách; tải lại cùng tên → sống lại; xóa tệp không có → 404", async () => {
    const code = data().files;
    await asRole("rnd", async (api) => {
      await uploadRndOk(api, code, 7, "d5.pdf");
      expect((await deleteFile(api, code, attachmentId(7, "d5.pdf"))).status).toBe(200);
      expect(await listFiles(api, code, 7)).toEqual([]);
      expect((await deleteFile(api, code, attachmentId(7, "d5.pdf"))).status, "xóa lần hai").toBe(404);
      expect((await deleteFile(api, code, "khong-hop-le")).status, "id sai").toBe(400);
      await uploadRndOk(api, code, 7, "d5.pdf");
      expect((await listFiles(api, code, 7)).map((f) => f.fileName)).toEqual(["d5.pdf"]);
    });
  });
});

test.describe("RND-D. Hoàn thành task chung", () => {
  test("RND-D6 đủ QA + R&D + mỗi SKU ≥ 1 tệp → 200, executor_consolidation; sự kiện, hộp việc, QA/R&D không sửa được nữa", async () => {
    const code = data().d6;
    await asRole("rnd", async (api) => {
      const done = await completeRnd(api, code);
      expect(done.status, JSON.stringify(done.json)).toBe(200);
      expect(await workflowStatusOf(api, code)).toBe("executor_consolidation");
      expect(await openTasksOf(api, code), "task chung biến khỏi hộp việc R&D").toEqual([]);
      expect((await putRnd(api, code, rndBody(2, [fullRnd(1, { tag: "x" })]))).status, "R&D lưu → 409").toBe(409);
    });
    const events = await asRole("sales", (api) => eventsOf(api, code));
    // Backend ghi hai sự kiện task_complete: đóng task (qa_rnd_review → qa_rnd_review) và chuyển bước
    // (qa_rnd_review → executor_consolidation), cùng người thực hiện (services/tasks.js).
    const complete = events.filter((e) => e.actionType === "task_complete");
    expect(complete.map((e) => `${e.fromStatus}>${e.toStatus}`).sort(), "đóng task + chuyển bước").toEqual([
      "qa_rnd_review>executor_consolidation",
      "qa_rnd_review>qa_rnd_review",
    ]);
    for (const e of complete) expect(e).toMatchObject({ actorRole: "R&D" });
    await asRole("qa", async (api) => {
      expect(await openTasksOf(api, code), "task chung biến khỏi hộp việc QA").toEqual([]);
      expect((await putQa(api, code, qaBodyFor(2, [fullQa(1, 3, { tag: "x" })]))).status, "QA lưu → 409").toBe(409);
    });
    const exec = await asRole("executor", (api) => openTasksOf(api, code));
    expect(exec.map((t) => [t.taskType, t.taskStatus]), "task Executor xuất hiện").toEqual([["executor_consolidation", "in_progress"]]);
  });

  // Ngoại lệ validation cần DB thật: «tệp SKU 1 không tính cho SKU khác» là câu SQL NOT EXISTS theo dòng; message gộp đã có unit test (RND-D7/D8).
  test("RND-D8 nhiều SKU thiếu tệp → message gộp đủ các dòng; tệp SKU 1 không tính cho SKU khác", async () => {
    const code = data().d8;
    await asRole("rnd", async (api) => {
      const res = await completeRnd(api, code);
      expect(res.status).toBe(400);
      expect(errorMessage(res.json)).toBe([MISSING_FILE(2), MISSING_FILE(3)].join("\n"));
    });
  });

  // Ngoại lệ validation cần DB thật: tệp đã xóa mềm (deleted_at) không được tính, câu SQL đếm tệp sống.
  test("RND-D9 tệp đã xóa không được tính", async () => {
    const code = data().d9;
    await asRole("rnd", async (api) => {
      expect((await deleteFile(api, code, attachmentId(1, "d9.pdf"))).status).toBe(200);
      const res = await completeRnd(api, code);
      expect(res.status).toBe(400);
      expect(errorMessage(res.json)).toBe(MISSING_FILE(1));
    });
  });
});
