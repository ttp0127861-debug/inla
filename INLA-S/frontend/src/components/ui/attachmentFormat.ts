export function formatAttachmentBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "—";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function attachmentExtensionBadge(fileName: string, mimeType: string, fileExtension?: string): string {
  const raw = (fileExtension || fileName.split(".").pop() || "").replace(/^\./, "").toUpperCase();
  if (raw === "JPEG") return "JPG";
  if (raw) return raw.slice(0, 4);
  if (mimeType.includes("jpeg")) return "JPG";
  if (mimeType.includes("png")) return "PNG";
  if (mimeType.includes("webp")) return "WEBP";
  return "IMG";
}
