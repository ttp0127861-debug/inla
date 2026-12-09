export const MB = 1024 * 1024;

/** PNG 1×1 hợp lệ. */
export const PNG = Buffer.from(
  "89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6300010000000500010d0a2db40000000049454e44ae426082",
  "hex",
);
export const PDF = Buffer.from("%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n");

/** Nội dung tệp test theo đuôi (`.png` → PNG, `.pdf` → PDF, khác → "sit"); `size` lớn hơn thì đệm byte 0. */
export function fileBytes(name: string, size?: number): Buffer {
  const ext = name.split(".").pop()?.toLowerCase();
  const head = ext === "png" ? PNG : ext === "pdf" ? PDF : Buffer.from("sit");
  return size && size > head.length ? Buffer.concat([head, Buffer.alloc(size - head.length)]) : head;
}
