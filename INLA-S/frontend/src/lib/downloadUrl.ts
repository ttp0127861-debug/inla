/**
 * Tải file từ URL (presigned GET có Content-Disposition attachment): tạo `<a>` ẩn, click rồi gỡ.
 * Trình duyệt tự tải, không đổi trang hiện tại.
 */
export function downloadUrl(url: string, fileName: string): void {
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  anchor.rel = "noopener";
  anchor.style.display = "none";
  document.body.appendChild(anchor);
  try {
    anchor.click();
  } finally {
    anchor.remove();
  }
}
