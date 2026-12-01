/** Data URL — không dùng blob: (tránh revoke / 404 trên prod). */
export function readImageDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result;
      if (typeof result === "string" && result.startsWith("data:")) {
        resolve(result);
        return;
      }
      reject(new Error("Không đọc được file ảnh."));
    };
    reader.onerror = () => reject(reader.error ?? new Error("Không đọc được file ảnh."));
    reader.readAsDataURL(file);
  });
}

export function releasePreviewUrl(url: string) {
  if (url.startsWith("blob:")) {
    URL.revokeObjectURL(url);
  }
}