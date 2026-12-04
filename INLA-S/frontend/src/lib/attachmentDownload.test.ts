import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../api/storage", () => ({ presignedDownloadUrl: vi.fn() }));

import { presignedDownloadUrl } from "../api/storage";
import {
  ATTACHMENT_DOWNLOAD_ERROR,
  clearAttachmentUrlCache,
  downloadStoredAttachment,
} from "./attachmentDownload";

describe("downloadStoredAttachment", () => {
  const click = vi.fn();
  beforeEach(() => {
    clearAttachmentUrlCache();
    vi.mocked(presignedDownloadUrl).mockReset().mockResolvedValue("https://s3.test/a");
    click.mockReset();
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(click);
    URL.createObjectURL = vi.fn(() => "blob:x");
    URL.revokeObjectURL = vi.fn();
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, status: 200, blob: async () => new Blob(["x"]) }));
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("presign đúng key, fetch blob, tải bằng object URL", async () => {
    await downloadStoredAttachment("k/1", "a.pdf");
    expect(presignedDownloadUrl).toHaveBeenCalledWith("k/1");
    expect(fetch).toHaveBeenCalledWith("https://s3.test/a");
    expect(URL.createObjectURL).toHaveBeenCalled();
    expect(click).toHaveBeenCalledTimes(1);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:x");
  });

  it.each([403, 404])("fetch trả %i → báo lỗi, không tải", async (status) => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status }));
    await expect(downloadStoredAttachment("k/1", "a.pdf")).rejects.toThrow(ATTACHMENT_DOWNLOAD_ERROR);
    expect(click).not.toHaveBeenCalled();
  });

  it("presign lỗi → báo lỗi", async () => {
    vi.mocked(presignedDownloadUrl).mockRejectedValue(new Error("x"));
    await expect(downloadStoredAttachment("k/1", "a.pdf")).rejects.toThrow(ATTACHMENT_DOWNLOAD_ERROR);
  });

  it("tải hai lần trong hạn → presign một lần", async () => {
    await downloadStoredAttachment("k/1", "a.pdf");
    await downloadStoredAttachment("k/1", "a.pdf");
    expect(presignedDownloadUrl).toHaveBeenCalledTimes(1);
  });
});
