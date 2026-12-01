export const QUOTATION_ATTACHMENT_MAX_FILES = 5;

export const QUOTATION_ATTACHMENT_MAX_FILES_ERROR = "Chỉ được upload tối đa 5 files!";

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