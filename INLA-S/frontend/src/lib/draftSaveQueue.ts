import { useEffect, useEffectEvent } from "react";
import { createQuotation, quotationsErrorMessage, updateQuotationDraft, type QuotationDraftSaveBody } from "../api/quotations";
import { deleteObjectFromS3, putObjectToS3 } from "../api/storage";
import { dismissToast, showToast, type ToastAction } from "../components/ui/toast";
import { clearQuotationLineSalesCache } from "./quotationLineSalesCache";
import { quotationAttachmentStorageKey } from "./storageKey";

export type DraftSaveUpload = { lineNumber: number; fileName: string; file: File; contentType: string };

export type DraftSaveJob = {
  id: string;
  mode: "create" | "edit";
  /** edit: có sẵn; create: null tới khi POST trả về. */
  code: string | null;
  body: QuotationDraftSaveBody;
  uploads: DraftSaveUpload[];
  deletes: { storageKey: string }[];
  /** Dữ liệu form lúc bấm Lưu nháp, để mở lại form khi lưu DB lỗi. */
  draft?: unknown;
  /** create mở lại từ job lỗi: `clientRequestId` của job cũ, tránh sinh nháp thứ hai. */
  requestId?: string;
  status: "pending" | "running" | "succeeded" | "failed";
  error?: string;
  /** fileName upload lỗi. */
  failedUploads?: string[];
};

type JobState = { dbDone: boolean; uploaded: Set<string> };

const jobs = new Map<string, DraftSaveJob>();
const states = new Map<string, JobState>();
const completions = new Map<string, Promise<void>>();
const tails = new Map<string, Promise<void>>();
/** id job → toast lỗi đang hiện. */
const toasts = new Map<string, string>();
const listeners = new Set<(jobs: DraftSaveJob[]) => void>();
let navigator: ((path: string) => void) | null = null;

export const DRAFT_SAVED_EVENT = "inla:draft-saved";

export function setDraftSaveNavigator(fn: ((path: string) => void) | null): void {
  navigator = fn;
}

function notify(): void {
  const snapshot = [...jobs.values()];
  listeners.forEach((l) => l(snapshot));
}

export function subscribeDraftSaves(listener: (jobs: DraftSaveJob[]) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function hasActiveDraftSaves(): boolean {
  return [...jobs.values()].some((j) => j.status === "pending" || j.status === "running");
}

/** Còn job đang chạy/chờ hoặc job lỗi chưa bị bỏ: dữ liệu chỉ nằm trong bộ nhớ. */
export function hasUnsavedDraftSaves(): boolean {
  return jobs.size > 0;
}

export function getDraftSaveJob(id: string): DraftSaveJob | undefined {
  return jobs.get(id);
}

/** Bỏ job cùng dữ liệu nhập và tệp của nó. */
export function discardDraftSave(id: string): void {
  if (!jobs.delete(id)) return;
  states.delete(id);
  const toastId = toasts.get(id);
  if (toastId) dismissToast(toastId);
  toasts.delete(id);
  notify();
}

/** Promise hoàn tất của các job đang chạy/chờ của `code`; null nếu không có. */
export function pendingDraftSaveFor(code: string): Promise<void> | null {
  const active = [...jobs.values()].filter((j) => j.code === code && (j.status === "pending" || j.status === "running"));
  if (active.length === 0) return null;
  return Promise.all(active.map((j) => completions.get(j.id) ?? Promise.resolve())).then(() => undefined);
}

/** Gọi `callback` mỗi khi một job Lưu nháp thành công (event `inla:draft-saved`). */
export function useDraftSavedListener(callback: () => void): void {
  const onSaved = useEffectEvent(callback);
  useEffect(() => {
    const handler = () => onSaved();
    window.addEventListener(DRAFT_SAVED_EVENT, handler);
    return () => window.removeEventListener(DRAFT_SAVED_EVENT, handler);
  }, []);
}

function uploadId(u:{ lineNumber: number; fileName: string }): string {
  return `${u.lineNumber}/${u.fileName}`;
}

function failedToast(job: DraftSaveJob, message: string): void {
  const actions: ToastAction[] = [{ label: "Thử lại", onClick: () => retryDraftSave(job.id) }];
  const code = job.code;
  if (job.draft && !states.get(job.id)?.dbDone) {
    const path = code ? `/quotations/${code}/edit` : "/quotations/new";
    actions.push({ label: "Sửa lại", onClick: () => navigator?.(`${path}?restore=${job.id}`), keepOpen: true });
  }
  if (code) {
    actions.push({ label: "Mở nháp", onClick: () => navigator?.(`/quotations/${code}/edit`), keepOpen: true });
  }
  const toastId = showToast(message, "error", actions, {
    confirmMessage: "Bỏ dữ liệu và tệp chưa lưu? Không thể khôi phục.",
    onConfirm: () => discardDraftSave(job.id),
  });
  toasts.set(job.id, toastId);
}

async function runJob(id: string): Promise<void> {
  const job = jobs.get(id);
  const state = states.get(id);
  if (!job || !state) return;
  job.status = "running";
  job.error = undefined;
  job.failedUploads = undefined;
  notify();

  const options = { redirectOnForbidden: false };
  let dbError: unknown = null;
  let deletePromise: Promise<unknown> = Promise.resolve();

  const uploadAll = (code: string) =>
    Promise.allSettled(
      job.uploads
        .filter((u) => !state.uploaded.has(uploadId(u)))
        .map(async (u) => {
          await putObjectToS3(quotationAttachmentStorageKey(code, u.lineNumber, "sales", u.fileName), u.file, u.contentType);
          state.uploaded.add(uploadId(u));
        }),
    );

  let uploadResults: PromiseSettledResult<void>[] = [];
  let uploadFiles: DraftSaveUpload[] = [];
  const pendingUploads = () => job.uploads.filter((u) => !state.uploaded.has(uploadId(u)));

  if (state.dbDone && job.code) {
    uploadFiles = pendingUploads();
    uploadResults = await uploadAll(job.code);
  } else if (job.mode === "edit" && job.code) {
    const code = job.code;
    // DB trước, upload sau: DB lỗi thì không để lại object mồ côi trên S3.
    try {
      await updateQuotationDraft(code, job.body, options);
      state.dbDone = true;
    } catch (err) {
      dbError = err;
    }
    if (state.dbDone) {
      const uploadKeys = new Set(job.uploads.map((u) => quotationAttachmentStorageKey(code, u.lineNumber, "sales", u.fileName)));
      deletePromise = Promise.allSettled(
        job.deletes
          .filter((d) => !uploadKeys.has(d.storageKey))
          .map((d) =>
            deleteObjectFromS3(d.storageKey).catch((err) => {
              console.warn("Không xóa được tệp trên S3:", d.storageKey, err);
            }),
          ),
      );
      uploadFiles = pendingUploads();
      uploadResults = await uploadAll(code);
      await deletePromise;
    }
  } else {
    try {
      // job.id là UUID cố định của job: Thử lại sau khi mất phản hồi POST không sinh nháp thứ hai.
      const created = await createQuotation({ ...job.body, clientRequestId: job.requestId ?? job.id }, options);
      job.code = created.quotation.code;
      // `clientRequestId` cũ có thể trả nháp đã tạo trước đó mà không áp body mới → PUT lại.
      if (job.requestId) await updateQuotationDraft(job.code, job.body, options);
      state.dbDone = true;
    } catch (err) {
      dbError = err;
    }
    if (state.dbDone && job.code) {
      uploadFiles = pendingUploads();
      uploadResults = await uploadAll(job.code);
    }
  }

  if (dbError) {
    job.status = "failed";
    job.error = quotationsErrorMessage(dbError);
    notify();
    failedToast(job, job.error);
    return;
  }

  const code = job.code as string;
  const failed = uploadFiles.filter((_, i) => uploadResults[i]?.status === "rejected").map((u) => u.fileName);
  clearQuotationLineSalesCache(code);
  window.dispatchEvent(new CustomEvent(DRAFT_SAVED_EVENT, { detail: { code } }));
  if (failed.length > 0) {
    job.status = "failed";
    job.failedUploads = failed;
    job.error = `Đã lưu nháp ${code} nhưng ${failed.length} tệp chưa tải lên: ${failed.join(", ")}.`;
    notify();
    failedToast(job, job.error);
    return;
  }
  job.status = "succeeded";
  jobs.delete(id);
  states.delete(id);
  notify();
  showToast(`Đã lưu nháp ${code}.`);
}

function schedule(id: string): void {
  const job = jobs.get(id);
  if (!job) return;
  const prev = job.code ? tails.get(job.code) : undefined;
  const p = (prev ?? Promise.resolve()).then(() => runJob(id)).catch((err) => {
    console.warn("Job lưu nháp lỗi bất ngờ:", err);
  });
  completions.set(id, p);
  if (job.code) {
    const code = job.code;
    tails.set(code, p);
    void p.then(() => {
      if (tails.get(code) === p) tails.delete(code);
    });
  }
  void p.then(() => completions.delete(id));
}

export function enqueueDraftSave(input: Omit<DraftSaveJob, "id" | "status">): string {
  // id cũng là `clientRequestId` mặc định của POST nên phải là UUID.
  const id = crypto.randomUUID();
  jobs.set(id, { ...input, id, status: "pending" });
  states.set(id, { dbDone: false, uploaded: new Set() });
  notify();
  schedule(id);
  return id;
}

export function retryDraftSave(id: string): void {
  const job = jobs.get(id);
  if (!job || job.status !== "failed") return;
  job.status = "pending";
  notify();
  schedule(id);
}

/** Chỉ dùng trong test: xóa mọi job, trạng thái và listener điều hướng. */
export function __resetDraftSaveQueueForTests(): void {
  jobs.clear();
  states.clear();
  completions.clear();
  tails.clear();
  toasts.clear();
  navigator = null;
  notify();
}
