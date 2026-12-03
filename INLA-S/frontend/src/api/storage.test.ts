import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const triggerForbidden = vi.fn();
vi.mock("../auth/cognito", () => ({ accessToken: vi.fn().mockResolvedValue("tok") }));
vi.mock("../auth/sessionPolicy", () => ({ triggerForbidden: () => triggerForbidden(), triggerUnauthorized: vi.fn() }));

import { attachmentsBucket, deleteObjectFromS3, presignStorage, putObjectToS3, StorageError } from "./storage";

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });

describe("storage api", () => {
  const fetchMock = vi.fn();
  beforeEach(() => {
    vi.stubEnv("VITE_ATTACHMENTS_BUCKET", "bkt");
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockReset();
    triggerForbidden.mockReset();
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("put: presign rồi PUT tới url với Content-Type", async () => {
    fetchMock
      .mockResolvedValueOnce(json(200, { url: "https://s3/x", expiresInSeconds: 300 }))
      .mockResolvedValueOnce(new Response("", { status: 200 }));
    const file = new File(["abc"], "a.png", { type: "image/png" });
    await putObjectToS3("quotations/k/a.png", file, "image/png");
    const presignBody = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(presignBody).toEqual({ action: "put", bucket: "bkt", objectKey: "quotations/k/a.png", contentType: "image/png", contentLength: 3 });
    const [url, init] = fetchMock.mock.calls[1];
    expect(url).toBe("https://s3/x");
    expect(init.method).toBe("PUT");
    expect(init.headers["Content-Type"]).toBe("image/png");
    expect(init.headers.authorization).toBeUndefined();
  });

  it("put: S3 trả 403 → StorageError", async () => {
    fetchMock
      .mockResolvedValueOnce(json(200, { url: "https://s3/x", expiresInSeconds: 300 }))
      .mockResolvedValueOnce(new Response("", { status: 403 }));
    await expect(putObjectToS3("k", new File(["a"], "a.png"), "image/png")).rejects.toBeInstanceOf(StorageError);
  });

  it("delete: S3 trả 404 coi như thành công", async () => {
    fetchMock
      .mockResolvedValueOnce(json(200, { url: "https://s3/x", expiresInSeconds: 300 }))
      .mockResolvedValueOnce(new Response("", { status: 404 }));
    await expect(deleteObjectFromS3("k")).resolves.toBeUndefined();
  });

  it("thiếu env bucket → lỗi rõ ràng", async () => {
    vi.stubEnv("VITE_ATTACHMENTS_BUCKET", "");
    expect(() => attachmentsBucket()).toThrow("Chưa cấu hình VITE_ATTACHMENTS_BUCKET.");
    await expect(presignStorage({ action: "get", objectKey: "k" })).rejects.toThrow("VITE_ATTACHMENTS_BUCKET");
  });

  it("presign 403 không gọi triggerForbidden", async () => {
    fetchMock.mockResolvedValueOnce(json(403, { error: { code: "FORBIDDEN", message: "no" } }));
    await expect(presignStorage({ action: "get", objectKey: "k" })).rejects.toMatchObject({ status: 403 });
    expect(triggerForbidden).not.toHaveBeenCalled();
  });
});
