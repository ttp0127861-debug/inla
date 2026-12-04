import { mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const DIR = join(tmpdir(), "inla-sit-files");
export const MB = 1024 * 1024;

/** PNG 1×1 hợp lệ. */
const PNG = Buffer.from(
  "89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6300010000000500010d0a2db40000000049454e44ae426082",
  "hex",
);
const PDF = Buffer.from("%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n");

/** Tạo file test lúc chạy (không commit file nặng). `size` > nội dung mẫu thì đệm thêm byte 0. */
export function makeFile(name: string, size?: number): string {
  mkdirSync(DIR, { recursive: true });
  const ext = name.split(".").pop()?.toLowerCase();
  const head = ext === "png" ? PNG : ext === "pdf" ? PDF : Buffer.from("sit");
  const data = size && size > head.length ? Buffer.concat([head, Buffer.alloc(size - head.length)]) : head;
  const path = join(DIR, `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, name);
  mkdirSync(join(path, ".."), { recursive: true });
  writeFileSync(path, data);
  return path;
}
