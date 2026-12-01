export function isImageMimeOrName(file: File): boolean {
  if (file.type.startsWith("image/")) return true;
  return /\.(jpe?g|png|gif|webp|bmp|svg)$/i.test(file.name);
}

export function guessFileMime(file: File): string {
  const typed = file.type?.trim();
  if (typed) return typed;
  const lower = file.name.toLowerCase();
  if (lower.endsWith(".png")) return "image/png";
  if (lower.endsWith(".webp")) return "image/webp";
  if (lower.endsWith(".gif")) return "image/gif";
  if (lower.endsWith(".pdf")) return "application/pdf";
  if (lower.endsWith(".doc")) return "application/msword";
  if (lower.endsWith(".docx")) return "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
  if (lower.endsWith(".xls")) return "application/vnd.ms-excel";
  if (lower.endsWith(".xlsx")) return "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
  if (/\.(jpe?g)$/.test(lower)) return "image/jpeg";
  return "application/octet-stream";
}

export function normalizeSalesImageFile(file: File): File {
  if (file.type?.trim()) return file;
  return new File([file], file.name, { type: guessFileMime(file) });
}