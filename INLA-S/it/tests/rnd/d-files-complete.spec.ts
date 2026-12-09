import { test, expect, useSitCustomer } from "../../lib/test.ts";
import { session, urlStatus, type Session } from "../../lib/client.ts";
import { eventsOf, openTasksOf, RUN_TAG } from "../../lib/data.ts";
import { MB } from "../../lib/files.ts";
import { bodyFor as qaBodyFor, fullQa, putQa, saveQaOk } from "../../lib/qa.ts";
import {
  asRole,
  attachmentId,
  completeRnd,
  confirmAttachment,
  confirmOnly,
  createRndQuotation,
  deleteFile,
  errorMessage,
  fullRnd,
  listFiles,
  minimalRnd,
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
 * `executor_consolidation`. Danh sách tệp đọc từ `attachments` của `GET …/line-items/{n}/rnd` (như Sales).
 */
const sit = useSitCustomer();
const L = 7;

/**
 * Dựng một lần, song song: `files` 7 dòng (mỗi case tệp dùng dòng riêng: D1 dòng 1–2, D2 dòng 3–4, D4 dòng 5–6, D5 dòng 7),
 * một nháp cho D3, và mỗi case Hoàn thành một báo giá đã có sẵn điều kiện tiền đề (QA, R&D, tệp) của case đó.
 */
const data = prepared(async (codes) => {
  const rnd = session("rnd");
  const make = (name: string, layers: number[], qa = true) => createRndQuotation(sit(), codes, `${RUN_TAG} ${name}`, layers, { qa });
  const [files, draft, d6, d7, d8, d9, d10, d11, d12] = await Promise.all([
    make("RND-D tệp", Array(L).fill(3), false),
    quotationAt(sit(), codes, `${RUN_TAG} RND-D3`, "draft"),
    make("RND-D6", [3, 5]),
    make("RND-D7", [3, 5]),
    make("RND-D8", [3, 5, 7]),
    make("RND-D9", [3]),
    make("RND-D10", [3, 5], false),
    make("RND-D11", [3, 5]),
    make("RND-D12", [3], false),
  ]);
  await Promise.all([
    (async () => {
      await saveRndOk(rnd, d6, rndBody(2, [fullRnd(1), fullRnd(2)]));
      await uploadOnePerLine(rnd, d6, 2);
    })(),
    (async () => {
      await saveRndOk(rnd, d7, rndBody(2, [fullRnd(1), fullRnd(2)]));
      await uploadRndOk(rnd, d7, 1, "d7.pdf");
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
    (async () => {
      await saveQaOk(session("qa"), d10, qaBodyFor(2, [fullQa(1, 3)]));
      await saveRndOk(rnd, d10, rndBody(2, [fullRnd(1), fullRnd(2)]));
      await uploadOnePerLine(rnd, d10, 2);
    })(),
    (async () => {
      await saveRndOk(rnd, d11, rndBody(2, [fullRnd(1)]));
      await uploadOnePerLine(rnd, d11, 2);
    })(),
  ]);
  return { files, draft, d6, d7, d8, d9, d10, d11, d12 };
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

  test("RND-D4 luật loại tệp và dung lượng cho section rnd → 400", async () => {
    const code = data().files;
    await asRole("rnd", async (api) => {
      expect.soft((await confirmOnly(api, code, 5, "d4.exe", { mimeType: "application/x-msdownload" })).status, ".exe").toBe(400);
      expect.soft((await confirmOnly(api, code, 5, "d4.pdf", { mimeType: "image/png" })).status, "MIME lệch đuôi").toBe(400);
      expect.soft((await confirmOnly(api, code, 5, "d4-big.pdf", { size: 50 * MB + 1 })).status, "> 50 MB").toBe(400);
      expect.soft((await confirmOnly(api, code, 5, "d4-max.pdf", { size: 50 * MB })).status, "đúng 50 MB").toBe(201);
      expect.soft((await confirmOnly(api, code, 99, "d4.pdf")).status, "dòng không có").toBe(400);
      const wrongKey = await apiConfirmWithKey(api, code, storageKey(code, 6, "rnd", "d4.pdf"));
      expect.soft(wrongKey, "storageKey lệch dòng").toBe(400);
      expect((await listFiles(api, code, 5)).map((f) => f.fileName)).toEqual(["d4-max.pdf"]);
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

  test("RND-D7 một SKU thiếu tệp → 400 «Dòng n — Cần ít nhất 1 tệp…», trạng thái giữ nguyên", async () => {
    const code = data().d7;
    await asRole("rnd", async (api) => {
      const res = await completeRnd(api, code);
      expect(res.status).toBe(400);
      expect(errorMessage(res.json)).toBe(MISSING_FILE(2));
      expect(await workflowStatusOf(api, code)).toBe("qa_rnd_review");
    });
  });

  test("RND-D8 nhiều SKU thiếu tệp → message gộp đủ các dòng; tệp SKU 1 không tính cho SKU khác", async () => {
    const code = data().d8;
    await asRole("rnd", async (api) => {
      const res = await completeRnd(api, code);
      expect(res.status).toBe(400);
      expect(errorMessage(res.json)).toBe([MISSING_FILE(2), MISSING_FILE(3)].join("\n"));
    });
  });

  test("RND-D9 tệp đã xóa không được tính", async () => {
    const code = data().d9;
    await asRole("rnd", async (api) => {
      expect((await deleteFile(api, code, attachmentId(1, "d9.pdf"))).status).toBe(200);
      const res = await completeRnd(api, code);
      expect(res.status).toBe(400);
      expect(errorMessage(res.json)).toBe(MISSING_FILE(1));
    });
  });

  test("RND-D10 QA chưa hợp lệ ở một dòng → 400, trạng thái giữ nguyên", async () => {
    const code = data().d10;
    await asRole("rnd", async (api) => {
      const res = await completeRnd(api, code);
      expect(res.status, JSON.stringify(res.json)).toBe(400);
      expect(errorMessage(res.json)).not.toContain("R&D");
      expect(await workflowStatusOf(api, code)).toBe("qa_rnd_review");
    });
  });

  test("RND-D11 R&D thiếu dữ liệu một dòng → 400 «Dòng n — …»", async () => {
    const code = data().d11;
    await asRole("rnd", async (api) => {
      const res = await completeRnd(api, code);
      expect(res.status).toBe(400);
      expect(errorMessage(res.json)).toMatch(/^Dòng 2 — /);
      expect(await workflowStatusOf(api, code)).toBe("qa_rnd_review");
    });
  });

  test("RND-D12 thứ tự kiểm: QA sai + R&D sai + thiếu tệp → lỗi QA; QA đúng → lỗi R&D; R&D đúng → lỗi tệp", async () => {
    const code = data().d12;
    await asRole("rnd", async (api) => {
      const first = await completeRnd(api, code);
      expect(first.status).toBe(400);
      expect(errorMessage(first.json), "kiểm QA trước").not.toMatch(/R&D/);
    });
    await asRole("qa", (api) => saveQaOk(api, code, qaBodyFor(1, [fullQa(1, 3)])));
    await asRole("rnd", async (api) => {
      const second = await completeRnd(api, code);
      expect(second.status).toBe(400);
      expect(errorMessage(second.json), "rồi R&D").toMatch(/^Dòng 1 — (Chưa có dữ liệu R&D|Nhập |Chọn )/);
      await saveRndOk(api, code, rndBody(1, [minimalRnd(1)]));
      const third = await completeRnd(api, code);
      expect(errorMessage(third.json), "rồi tệp").toBe(MISSING_FILE(1));
      await uploadRndOk(api, code, 1, "d12.pdf");
      expect((await completeRnd(api, code)).status, "đủ cả ba → 200").toBe(200);
    });
  });
});

/** Confirm với `storageKey` tùy ý (kiểm backend so khớp key với dòng / section / tên). */
async function apiConfirmWithKey(api: Session, code: string, key: string): Promise<number> {
  const res = await confirmAttachment(api, code, { lineNumber: 5, fileName: "d4.pdf", mimeType: "application/pdf", section: "rnd", size: 100, storageKey: key });
  return res.status;
}
