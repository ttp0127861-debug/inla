import { presignedDownloadUrl } from "../api/storage";

export const ATTACHMENT_DOWNLOAD_ERROR =
  "Tệp chưa tải lên xong hoặc bị lỗi. Mở nháp và đính kèm lại.";

/** Hết hạn mặc định của URL presign khi không biết (giữ ngắn hơn hạn thật). */
const URL_TTL_MS = 4 * 60 * 1000;

const urlCache = new Map<string, { url: string; expiresAt: number }>();

/** Chỉ giữ trong bộ nhớ trang; dùng lại tới khi hết hạn. */
async function cachedPresignedUrl(storageKey: string): Promise<string> {
  const hit = urlCache.get(storageKey);
  if (hit && hit.expiresAt > Date.now()) return hit.url;
  const url = await presignedDownloadUrl(storageKey);
  urlCache.set(storageKey, { url, expiresAt: Date.now() + URL_TTL_MS });
  return url;
}

export function clearAttachmentUrlCache(): void {
  urlCache.clear();
}

function saveBlob(blob: Blob, fileName: string): void {
  const objectUrl = URL.createObjectURL(blob);
  try {
    const anchor = document.createElement("a");
    anchor.href = objectUrl;
    anchor.download = fileName;
    anchor.rel = "noopener";
    anchor.click();
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/**
 * Tải file đã lưu bằng presigned GET: fetch → blob → anchor download.
 * Không điều hướng tab hiện tại. Lỗi → throw Error(ATTACHMENT_DOWNLOAD_ERROR).
 */
export async function downloadStoredAttachment(storageKey: string, fileName: string): Promise<void> {
  let blob: Blob;
  try {
    const url = await cachedPresignedUrl(storageKey);
    const res = await fetch(url);
    if (!res.ok) {
      urlCache.delete(storageKey);
      throw new Error(`HTTP ${res.status}`);
    }
    blob = await res.blob();
  } catch {
    throw new Error(ATTACHMENT_DOWNLOAD_ERROR);
  }
  saveBlob(blob, fileName);
}
