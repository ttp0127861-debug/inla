import type { AttachmentSection } from "../api/quotations";

/** Quy ước tên file + storageKey: backend/s3 skill `s3-storage-access` § Storage key conventions. */

const MAX_FILE_NAME_LENGTH = 120;
// eslint-disable-next-line no-control-regex
const FORBIDDEN_CHARS = /[/\\?#%*:|"<>\u0000-\u001f\u007f-\u009f]/g;

export function sanitizeStorageFileName(name: string): string {
  let s = name.normalize("NFC");
  s = s.replace(/\s+/g, "-");
  s = s.replace(FORBIDDEN_CHARS, "");
  s = s.replace(/-{2,}/g, "-");
  const dot = s.lastIndexOf(".");
  let base = dot > 0 ? s.slice(0, dot) : s;
  let ext = dot > 0 ? s.slice(dot).toLowerCase() : "";
  if (dot === 0) {
    base = s;
    ext = "";
  }
  if (base.length + ext.length > MAX_FILE_NAME_LENGTH) {
    base = base.slice(0, Math.max(0, MAX_FILE_NAME_LENGTH - ext.length));
    if (!base) ext = ext.slice(0, MAX_FILE_NAME_LENGTH);
  }
  const out = (base + ext).normalize("NFC");
  return isValidStorageFileName(out) ? out : "";
}

export function isValidStorageFileName(name: string): boolean {
  if (!name || name === "." || name === ".." || name.startsWith(".")) return false;
  if (name.length > MAX_FILE_NAME_LENGTH) return false;
  if (name !== name.normalize("NFC")) return false;
  if (/\s/.test(name)) return false;
  if (/-{2,}/.test(name)) return false;
  FORBIDDEN_CHARS.lastIndex = 0;
  if (FORBIDDEN_CHARS.test(name)) return false;
  const dot = name.lastIndexOf(".");
  if (dot > 0 && name.slice(dot) !== name.slice(dot).toLowerCase()) return false;
  return true;
}

export function quotationAttachmentStorageKey(code: string, lineNumber: number, section: AttachmentSection, fileName: string): string {
  return `quotations/${code}/${lineNumber}/${section}/${fileName}`;
}
