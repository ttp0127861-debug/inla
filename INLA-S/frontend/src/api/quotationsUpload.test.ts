import { beforeEach, describe, expect, it, vi } from "vitest";

const putObjectToS3 = vi.fn();
const apiJsonRequest = vi.fn();
vi.mock("./storage", () => ({ putObjectToS3: (...a: unknown[]) => putObjectToS3(...a) }));
vi.mock("./http", async (orig) => ({
  ...(await orig<typeof import("./http")>()),
  apiJsonRequest: (...a: unknown[]) => apiJsonRequest(...a),
}));

import { uploadAttachmentFile } from "./quotations";

describe("uploadAttachmentFile", () => {
  beforeEach(() => {
    putObjectToS3.mockReset().mockResolvedValue(undefined);
    apiJsonRequest.mockReset().mockResolvedValue({ attachment: { id: "a1" } });
  });

  it("presign qua s3 với storageKey có lineNumber rồi confirm kèm lineNumber", async () => {
    const file = new File(["abc"], "my file.PDF", { type: "application/pdf" });
    const att = await uploadAttachmentFile("QUO-261201-963-01", file, "rnd", 2);
    const key = "quotations/QUO-261201-963-01/2/rnd/my-file.pdf";
    expect(putObjectToS3).toHaveBeenCalledWith(key, file, "application/pdf");
    expect(apiJsonRequest).toHaveBeenCalledTimes(1);
    const [path, init] = apiJsonRequest.mock.calls[0];
    expect(String(path)).toContain("/attachments/confirm");
    expect(String(path)).not.toContain("presign");
    expect(JSON.parse(init.body)).toEqual({
      lineNumber: 2,
      fileName: "my-file.pdf",
      mimeType: "application/pdf",
      section: "rnd",
      size: 3,
      storageKey: key,
    });
    expect(att).toEqual({ id: "a1" });
  });

  it("tên tệp không hợp lệ → lỗi, không upload", async () => {
    const file = new File(["x"], ".env", { type: "text/plain" });
    await expect(uploadAttachmentFile("QUO-1", file, "qa", 1)).rejects.toThrow();
    expect(putObjectToS3).not.toHaveBeenCalled();
  });
});
