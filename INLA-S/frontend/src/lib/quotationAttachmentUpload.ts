import type { DraftLineAttachmentInput, QuotationAttachment } from "../api/quotations";
import { sanitizeStorageFileName } from "./storageKey";

export const QUOTATION_ATTACHMENT_MAX_FILES = 5;

export const QUOTATION_ATTACHMENT_MAX_FILES_ERROR = "Chỉ được upload tối đa 5 files!";

/** Số tệp tối đa mỗi dòng theo phân vùng (như backend `maxFilesFor`): R&D 10, EXECUTOR 3, còn lại 5. */
export const QUOTATION_RND_ATTACHMENT_MAX_FILES = 10;
export const QUOTATION_EXECUTOR_ATTACHMENT_MAX_FILES = 3;

export function quotationAttachmentMaxFiles(section: string | null | undefined): number {
  if (section === "rnd") return QUOTATION_RND_ATTACHMENT_MAX_FILES;
  if (section === "executor_consolidation") return QUOTATION_EXECUTOR_ATTACHMENT_MAX_FILES;
  return QUOTATION_ATTACHMENT_MAX_FILES;
}

export function quotationAttachmentMaxFilesError(maxFiles: number = QUOTATION_ATTACHMENT_MAX_FILES): string {
  return `Chỉ được upload tối đa ${maxFiles} files!`;
}

export function selectFilesWithinUploadLimit(
  incoming: File[],
  currentCount: number,
  maxFiles: number = QUOTATION_ATTACHMENT_MAX_FILES,
): { accepted: File[]; limitRejected: boolean } {
  const remaining = maxFiles - currentCount;
  if (remaining <= 0) {
    return { accepted: [], limitRejected: incoming.length > 0 };
  }
  if (incoming.length <= remaining) {
    return { accepted: incoming, limitRejected: false };
  }
  return { accepted: incoming.slice(0, remaining), limitRejected: true };
}

/* ---------- File nháp của Sales (logic thuần, chưa nối UI/body) ---------- */

const MB = 1024 * 1024;

/** Dung lượng tối đa mỗi tệp, mọi loại (như backend `validateAttachmentFile`). */
export const QUOTATION_ATTACHMENT_MAX_MB = 50;
const MAX_BYTES = QUOTATION_ATTACHMENT_MAX_MB * MB;

type AttachmentRule = { mimes: string[]; label: string };

/** Luật như backend `validateAttachmentFile`: đuôi → MIME hợp lệ. */
const ATTACHMENT_RULES: Record<string, AttachmentRule> = {
  jpg: { mimes: ["image/jpeg"], label: "ảnh" },
  jpeg: { mimes: ["image/jpeg"], label: "ảnh" },
  png: { mimes: ["image/png"], label: "ảnh" },
  webp: { mimes: ["image/webp"], label: "ảnh" },
  mp4: { mimes: ["video/mp4"], label: "video" },
  mov: { mimes: ["video/quicktime"], label: "video" },
  webm: { mimes: ["video/webm"], label: "video" },
  pdf: { mimes: ["application/pdf"], label: "tài liệu" },
  doc: { mimes: ["application/msword"], label: "tài liệu" },
  docx: { mimes: ["application/vnd.openxmlformats-officedocument.wordprocessingml.document"], label: "tài liệu" },
  xls: { mimes: ["application/vnd.ms-excel"], label: "tài liệu" },
  xlsx: { mimes: ["application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"], label: "tài liệu" },
};

export const SALES_ATTACHMENT_NAME_INVALID_ERROR = "Tên tệp không hợp lệ.";

/** `null` nếu hợp lệ, ngược lại thông báo lỗi. `normalizedName` là tên đã qua `sanitizeStorageFileName`. */
export function validateSalesAttachmentFile(
  file: Pick<File, "type" | "size">,
  normalizedName: string,
): string | null {
  const dot = normalizedName.lastIndexOf(".");
  const ext = dot >= 0 ? normalizedName.slice(dot + 1).toLowerCase() : "";
  const rule = ATTACHMENT_RULES[ext];
  if (!rule) return `Loại tệp không được hỗ trợ: ${normalizedName}`;
  const mime = (file.type ?? "").trim().toLowerCase();
  if (!rule.mimes.includes(mime)) return `Định dạng tệp không khớp đuôi .${ext}: ${normalizedName}`;
  if (file.size < 1) return `Tệp ${normalizedName} rỗng.`;
  if (file.size > MAX_BYTES) {
    return `Tệp ${rule.label} ${normalizedName} vượt quá ${QUOTATION_ATTACHMENT_MAX_MB} MB.`;
  }
  return null;
}

export type StagedSalesAttachment = {
  key: string;
  file: File;
  fileName: string;
  mimeType: string;
  size: number;
  previewUrl: string;
  /** Trùng tên file đã lưu: khi lưu sẽ ghi đè cùng key (UI hiện «Thay thế tệp đã lưu»). */
  replacesSaved?: boolean;
};

export type LineAttachmentsState = {
  /** `null` = dòng chưa nạp GET sales. */
  existing: QuotationAttachment[] | null;
  staged: StagedSalesAttachment[];
  removedStorageKeys: string[];
};

export function emptyLineAttachments(): LineAttachmentsState {
  return { existing: [], staged: [], removedStorageKeys: [] };
}

function savedAttachments(a: LineAttachmentsState): QuotationAttachment[] {
  return (a.existing ?? []).filter((e) => !a.removedStorageKeys.includes(e.storageKey));
}

let stagedSeq = 0;

export function stageSalesAttachments(
  current: LineAttachmentsState,
  files: File[],
  previewUrlFor: (file: File) => string = () => "",
): { attachments: LineAttachmentsState; errors: string[] } {
  const errors: string[] = [];
  let staged = [...current.staged];
  let limitHit = false;

  for (const file of files) {
    const fileName = sanitizeStorageFileName(file.name);
    if (!fileName) {
      errors.push(SALES_ATTACHMENT_NAME_INVALID_ERROR);
      continue;
    }
    const invalid = validateSalesAttachmentFile(file, fileName);
    if (invalid) {
      errors.push(invalid);
      continue;
    }
    const interim: LineAttachmentsState = { ...current, staged };
    const sameStaged = staged.some((s) => s.fileName === fileName);
    const sameSaved = savedAttachments(interim).some((e) => e.fileName === fileName);
    // File thay thế file đã lưu/đang chờ cùng tên không làm tăng số file của dòng.
    if (!sameStaged && !sameSaved) {
      const savedNames = new Set(savedAttachments(interim).map((e) => e.fileName));
      const count = new Set([...savedNames, ...staged.map((s) => s.fileName)]).size;
      if (count >= QUOTATION_ATTACHMENT_MAX_FILES) {
        limitHit = true;
        continue;
      }
    }
    const replacesSaved = savedAttachments(interim).some((e) => e.fileName === fileName);
    const item: StagedSalesAttachment = {
      key: `staged-${++stagedSeq}`,
      file,
      fileName,
      mimeType: file.type,
      size: file.size,
      previewUrl: previewUrlFor(file),
      ...(replacesSaved ? { replacesSaved: true } : {}),
    };
    staged = [...staged.filter((s) => s.fileName !== fileName), item];
  }
  if (limitHit) errors.push(QUOTATION_ATTACHMENT_MAX_FILES_ERROR);
  return { attachments: { ...current, staged }, errors };
}

/** Phần `attachments` của một dòng khi lưu nháp; `undefined` khi chưa biết file của dòng. */
export function lineAttachmentsBody(row: { attachments: LineAttachmentsState }): DraftLineAttachmentInput[] | undefined {
  const a = row.attachments;
  if (a.existing === null && a.staged.length === 0) return undefined;
  const byName = new Map<string, DraftLineAttachmentInput>();
  for (const e of savedAttachments(a)) {
    byName.set(e.fileName, { fileName: e.fileName, mimeType: e.mimeType, size: e.fileSizeBytes });
  }
  for (const s of a.staged) {
    byName.set(s.fileName, { fileName: s.fileName, mimeType: s.mimeType, size: s.size });
  }
  return [...byName.values()];
}

type RowWithAttachments = { lineNumber: number; attachments: LineAttachmentsState };

/** Upload + delete cho `DraftSaveJob` (key upload do hàng đợi tính khi đã có mã). */
export function draftAttachmentOps(
  rows: RowWithAttachments[],
  removedSavedLines: RowWithAttachments[],
): {
  uploads: { lineNumber: number; fileName: string; file: File; contentType: string }[];
  deletes: { storageKey: string }[];
} {
  const uploads = rows.flatMap((r) =>
    r.attachments.staged.map((s) => ({
      lineNumber: r.lineNumber,
      fileName: s.fileName,
      file: s.file,
      contentType: s.mimeType,
    })),
  );
  const candidates: { lineNumber: number; fileName: string | null; storageKey: string }[] = [];
  for (const r of rows) {
    for (const storageKey of r.attachments.removedStorageKeys) {
      const fileName = r.attachments.existing?.find((e) => e.storageKey === storageKey)?.fileName ?? null;
      candidates.push({ lineNumber: r.lineNumber, fileName, storageKey });
    }
  }
  for (const r of removedSavedLines) {
    for (const e of r.attachments.existing ?? []) {
      candidates.push({ lineNumber: r.lineNumber, fileName: e.fileName, storageKey: e.storageKey });
    }
  }
  const seen = new Set<string>();
  const deletes: { storageKey: string }[] = [];
  for (const c of candidates) {
    if (seen.has(c.storageKey)) continue;
    seen.add(c.storageKey);
    // Upload cùng lineNumber + fileName ghi đè object cũ: không cần xóa.
    if (c.fileName && uploads.some((u) => u.lineNumber === c.lineNumber && u.fileName === c.fileName)) continue;
    deletes.push({ storageKey: c.storageKey });
  }
  return { uploads, deletes };
}

export function hasPendingAttachments(rows: RowWithAttachments[], removedSavedLines: RowWithAttachments[]): boolean {
  if (rows.some((r) => r.attachments.staged.length > 0 || r.attachments.removedStorageKeys.length > 0)) return true;
  return removedSavedLines.some((r) => (r.attachments.existing?.length ?? 0) > 0);
}

/** Chữ ký file chờ cho dirty check: không gồm `existing` hay `File`. */
export function attachmentsSignature(rows: RowWithAttachments[]): { lineNumber: number; staged: string[]; removed: string[] }[] {
  return rows.map((r) => ({
    lineNumber: r.lineNumber,
    staged: r.attachments.staged.map((s) => `${s.fileName}:${s.size}`),
    removed: [...r.attachments.removedStorageKeys],
  }));
}
