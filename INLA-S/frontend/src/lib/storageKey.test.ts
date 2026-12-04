import { describe, expect, it } from "vitest";
import { isValidStorageFileName, quotationAttachmentStorageKey, sanitizeStorageFileName } from "./storageKey";

describe("sanitizeStorageFileName", () => {
  it("khoảng trắng → '-', gộp lặp, đuôi viết thường, giữ chữ Việt", () => {
    expect(sanitizeStorageFileName("Ảnh mẫu  01.JPG")).toBe("Ảnh-mẫu-01.jpg");
  });
  it("chuẩn hóa NFC", () => {
    const decomposed = "Ảnh.png";
    expect(sanitizeStorageFileName(decomposed)).toBe("\u1EA2nh.png");
  });
  it("bỏ ký tự cấm", () => {
    expect(sanitizeStorageFileName('a/b\\c?d#e%f*g:h|i"j<k>l.png')).toBe("abcdefghijkl.png");
  });
  it("tên bắt đầu bằng '.' không hợp lệ", () => {
    expect(isValidStorageFileName(".env")).toBe(false);
    expect(sanitizeStorageFileName(".env")).toBe("");
    expect(isValidStorageFileName("..")).toBe(false);
  });
  it("tên 200 ký tự cắt còn 120, giữ đuôi", () => {
    const out = sanitizeStorageFileName(`${"a".repeat(200)}.PNG`);
    expect(out).toHaveLength(120);
    expect(out.endsWith(".png")).toBe(true);
    expect(isValidStorageFileName(out)).toBe(true);
  });
});

describe("quotationAttachmentStorageKey", () => {
  it("dựng key đúng định dạng", () => {
    expect(quotationAttachmentStorageKey("QUO-261201-963-01", 3, "sales", "a.jpg")).toBe("quotations/QUO-261201-963-01/3/sales/a.jpg");
  });
  it("dựng key cho section rnd", () => {
    expect(quotationAttachmentStorageKey("QUO-261201-963-01", 2, "rnd", "b.pdf")).toBe("quotations/QUO-261201-963-01/2/rnd/b.pdf");
  });
});
