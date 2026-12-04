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

  it("không đổi window.location; anchor tải có href blob:, không phải URL S3", async () => {
    const before = window.location.href;
    const hrefs: string[] = [];
    click.mockImplementation(function (this: HTMLAnchorElement) {
      hrefs.push(this.href);
    });
    await downloadStoredAttachment("k/1", "a.pdf");
    expect(window.location.href).toBe(before);
    expect(hrefs).toHaveLength(1);
    expect(hrefs[0].startsWith("blob:")).toBe(true);
    expect(hrefs[0]).not.toContain("s3.test");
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
