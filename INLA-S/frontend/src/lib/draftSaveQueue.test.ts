import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  create: vi.fn(),
  update: vi.fn(),
  put: vi.fn(),
  del: vi.fn(),
  toast: vi.fn(),
  clear: vi.fn(),
}));

vi.mock("../api/quotations", () => ({
  createQuotation: m.create,
  updateQuotationDraft: m.update,
  quotationsErrorMessage: (e: unknown) => (e instanceof Error ? e.message : "lỗi"),
}));
vi.mock("../api/storage", () => ({ putObjectToS3: m.put, deleteObjectFromS3: m.del }));
vi.mock("../components/ui/toast", () => ({ showToast: m.toast }));
vi.mock("./quotationLineSalesCache", () => ({ clearQuotationLineSalesCache: m.clear }));

import { enqueueDraftSave, hasActiveDraftSaves, retryDraftSave, pendingDraftSaveFor } from "./draftSaveQueue";

const body = { customerId: "c", contactId: "k", lineItems: [] };
const file = (n: string) => new File(["x"], n, { type: "image/png" });
const up = (n: string, lineNumber = 1) => ({ lineNumber, fileName: n, file: file(n), contentType: "image/png" });
const flush = () => new Promise((r) => setTimeout(r, 0));
function deferred<T = unknown>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((a, b) => {
    resolve = a;
    reject = b;
  });
  return { promise, resolve, reject };
}
const detail = (code: string) => ({ quotation: { code } });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

beforeEach(() => {
  Object.values(m).forEach((f) => f.mockReset());
  m.put.mockResolvedValue(undefined);
  m.del.mockResolvedValue(undefined);
});

describe("draftSaveQueue", () => {
  it("edit: upload và delete chỉ sau khi DB xong, truyền redirectOnForbidden:false", async () => {
    const db = deferred();
    m.update.mockReturnValue(db.promise);
    const put = deferred();
    m.put.mockReturnValue(put.promise);
    const events = vi.fn();
    window.addEventListener("inla:draft-saved", events);
    enqueueDraftSave({ mode: "edit", code: "QUO-1", body, uploads: [up("a.png")], deletes: [{ storageKey: "old" }] });
    await flush();
    expect(m.update).toHaveBeenCalledWith("QUO-1", body, { redirectOnForbidden: false });
    expect(m.put).not.toHaveBeenCalled();
    expect(m.del).not.toHaveBeenCalled();
    db.resolve(detail("QUO-1"));
    await flush();
    expect(m.put).toHaveBeenCalledWith("quotations/QUO-1/1/sales/a.png", expect.any(File), "image/png");
    expect(m.del).toHaveBeenCalledWith("old");
    put.resolve(undefined);
    await flush();
    expect(m.clear).toHaveBeenCalledWith("QUO-1");
    expect(m.toast).toHaveBeenCalledWith("Đã lưu nháp QUO-1.");
    expect(events).toHaveBeenCalledTimes(1);
    expect(hasActiveDraftSaves()).toBe(false);
  });

  it("edit: DB lỗi thì không xóa S3", async () => {
    m.update.mockRejectedValue(new Error("boom"));
    enqueueDraftSave({ mode: "edit", code: "QUO-2", body, uploads: [], deletes: [{ storageKey: "old" }] });
    await flush();
    expect(m.del).not.toHaveBeenCalled();
    expect(m.toast).toHaveBeenCalledWith("boom", "error", expect.any(Array));
  });

  it("edit: DB lỗi thì không upload lên S3, Thử lại thành công upload mỗi file đúng 1 lần", async () => {
    m.update.mockRejectedValueOnce(new Error("hết hạn")).mockResolvedValue(detail("QUO-5"));
    const id = enqueueDraftSave({ mode: "edit", code: "QUO-5", body, uploads: [up("a.png")], deletes: [{ storageKey: "old" }] });
    await flush();
    expect(m.put).not.toHaveBeenCalled();
    expect(m.del).not.toHaveBeenCalled();
    expect(m.toast).toHaveBeenCalledWith("hết hạn", "error", expect.any(Array));
    retryDraftSave(id);
    await flush();
    expect(m.put).toHaveBeenCalledTimes(1);
    expect(m.toast).toHaveBeenLastCalledWith("Đã lưu nháp QUO-5.");
  });

  it("create: upload chỉ sau khi POST trả mã, key dùng mã mới", async () => {
    const db = deferred();
    m.create.mockReturnValue(db.promise);
    enqueueDraftSave({ mode: "create", code: null, body, uploads: [up("b.png", 2)], deletes: [] });
    await flush();
    expect(m.create).toHaveBeenCalledWith({ ...body, clientRequestId: expect.stringMatching(UUID) }, { redirectOnForbidden: false });
    expect(m.put).not.toHaveBeenCalled();
    db.resolve(detail("QUO-9"));
    await flush();
    expect(m.put).toHaveBeenCalledWith("quotations/QUO-9/2/sales/b.png", expect.any(File), "image/png");
  });

  it("create lỗi rồi Thử lại: POST lại cùng clientRequestId (backend trả nháp đã tạo, không sinh nháp trùng)", async () => {
    m.create.mockRejectedValueOnce(new Error("mất phản hồi")).mockResolvedValue(detail("QUO-10"));
    const id = enqueueDraftSave({ mode: "create", code: null, body, uploads: [], deletes: [] });
    await flush();
    expect(m.toast.mock.calls[0][1]).toBe("error");
    retryDraftSave(id);
    await flush();
    expect(m.create).toHaveBeenCalledTimes(2);
    const [first, second] = m.create.mock.calls.map((c) => c[0].clientRequestId);
    expect(first).toMatch(UUID);
    expect(second).toBe(first);
    expect(m.toast).toHaveBeenLastCalledWith("Đã lưu nháp QUO-10.");
  });

  it("hai lần Lưu nháp tạo mới khác nhau dùng clientRequestId khác nhau", async () => {
    m.create.mockResolvedValueOnce(detail("QUO-11")).mockResolvedValueOnce(detail("QUO-12"));
    enqueueDraftSave({ mode: "create", code: null, body, uploads: [], deletes: [] });
    enqueueDraftSave({ mode: "create", code: null, body, uploads: [], deletes: [] });
    await flush();
    const ids = m.create.mock.calls.map((c) => c[0].clientRequestId);
    expect(ids).toHaveLength(2);
    expect(ids[0]).not.toBe(ids[1]);
  });

  it("upload lỗi 1 file: toast nêu tên file, retry chỉ upload lại file đó", async () => {
    m.update.mockResolvedValue(detail("QUO-3"));
    m.put.mockImplementation(async (key: string) => {
      if (key.endsWith("bad.png") && m.put.mock.calls.length <= 2) throw new Error("x");
    });
    const id = enqueueDraftSave({ mode: "edit", code: "QUO-3", body, uploads: [up("ok.png"), up("bad.png")], deletes: [] });
    await flush();
    expect(m.toast.mock.calls[0][0]).toContain("bad.png");
    expect(m.toast.mock.calls[0][1]).toBe("error");
    retryDraftSave(id);
    await flush();
    expect(m.update).toHaveBeenCalledTimes(1);
    expect(m.put).toHaveBeenCalledTimes(3);
    expect(m.put.mock.calls[2][0]).toContain("bad.png");
    expect(m.toast).toHaveBeenLastCalledWith("Đã lưu nháp QUO-3.");
  });

  it("hai job cùng code chạy tuần tự", async () => {
    const first = deferred();
    m.update.mockReturnValueOnce(first.promise).mockResolvedValue(detail("QUO-4"));
    enqueueDraftSave({ mode: "edit", code: "QUO-4", body, uploads: [], deletes: [] });
    enqueueDraftSave({ mode: "edit", code: "QUO-4", body, uploads: [], deletes: [] });
    await flush();
    expect(m.update).toHaveBeenCalledTimes(1);
    expect(pendingDraftSaveFor("QUO-4")).not.toBeNull();
    first.resolve(detail("QUO-4"));
    await flush();
    expect(m.update).toHaveBeenCalledTimes(2);
    expect(pendingDraftSaveFor("QUO-4")).toBeNull();
  });

  const stale = "Đã có bản lưu mới hơn, không gửi lại bản cũ.";

  it("job lỗi bị job mới cùng code thay thế: Thử lại không gửi", async () => {
    m.update.mockRejectedValueOnce(new Error("mất mạng")).mockResolvedValue(detail("QUO-20"));
    const old = enqueueDraftSave({ mode: "edit", code: "QUO-20", body, uploads: [up("a.png")], deletes: [] });
    await flush();
    enqueueDraftSave({ mode: "edit", code: "QUO-20", body, uploads: [], deletes: [] });
    await flush();
    retryDraftSave(old);
    await flush();
    expect(m.update).toHaveBeenCalledTimes(2);
    expect(m.put).not.toHaveBeenCalled();
    expect(m.toast).toHaveBeenLastCalledWith(stale, "error");
  });

  it("job đang chạy lỗi sau khi job mới đã enqueue: Thử lại không gửi", async () => {
    const first = deferred();
    m.update.mockReturnValueOnce(first.promise).mockResolvedValue(detail("QUO-21"));
    const old = enqueueDraftSave({ mode: "edit", code: "QUO-21", body, uploads: [], deletes: [] });
    await flush();
    enqueueDraftSave({ mode: "edit", code: "QUO-21", body, uploads: [], deletes: [] });
    first.reject(new Error("mất mạng"));
    await flush();
    retryDraftSave(old);
    await flush();
    expect(m.update).toHaveBeenCalledTimes(2);
    expect(m.toast).toHaveBeenLastCalledWith(stale, "error");
  });

  it("job tạo mới còn đang upload khi đã có job sửa cùng code: Thử lại không tải tệp cũ", async () => {
    const put = deferred();
    m.create.mockResolvedValue(detail("QUO-22"));
    m.put.mockReturnValueOnce(put.promise);
    m.update.mockResolvedValue(detail("QUO-22"));
    const old = enqueueDraftSave({ mode: "create", code: null, body, uploads: [up("a.png")], deletes: [] });
    await flush();
    enqueueDraftSave({ mode: "edit", code: "QUO-22", body, uploads: [], deletes: [] });
    await flush();
    put.reject(new Error("x"));
    await flush();
    retryDraftSave(old);
    await flush();
    expect(m.put).toHaveBeenCalledTimes(1);
    expect(m.toast).toHaveBeenLastCalledWith(stale, "error");
  });

  it("create mất phản hồi POST, đã có job sửa cùng mã: Thử lại không tải tệp cũ", async () => {
    m.create.mockRejectedValueOnce(new Error("mất phản hồi")).mockResolvedValue(detail("QUO-23"));
    m.update.mockResolvedValue(detail("QUO-23"));
    const old = enqueueDraftSave({ mode: "create", code: null, body, uploads: [up("a.png")], deletes: [] });
    await flush();
    enqueueDraftSave({ mode: "edit", code: "QUO-23", body, uploads: [], deletes: [] });
    await flush();
    retryDraftSave(old);
    await flush();
    expect(m.create).toHaveBeenCalledTimes(2);
    expect(m.put).not.toHaveBeenCalled();
    expect(m.toast).toHaveBeenLastCalledWith(stale, "error");
    expect(hasActiveDraftSaves()).toBe(false);
    expect(pendingDraftSaveFor("QUO-23")).toBeNull();
  });
});
