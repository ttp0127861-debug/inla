import { afterEach, describe, expect, it, vi } from "vitest";
import { downloadUrl } from "./downloadUrl";

describe("downloadUrl", () => {
  afterEach(() => vi.restoreAllMocks());

  it("click một <a> ẩn với href, download, rel đúng rồi gỡ khỏi DOM", () => {
    let attachedAtClick = false;
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      attachedAtClick = document.body.contains(this);
    });
    downloadUrl("https://s3.example/file.pdf?sig=1", "YCBG-001.pdf");
    expect(click).toHaveBeenCalledTimes(1);
    const a = click.mock.contexts[0] as HTMLAnchorElement;
    expect(a.getAttribute("href")).toBe("https://s3.example/file.pdf?sig=1");
    expect(a.download).toBe("YCBG-001.pdf");
    expect(a.rel).toBe("noopener");
    expect(a.style.display).toBe("none");
    expect(attachedAtClick).toBe(true);
    expect(document.body.contains(a)).toBe(false);
  });

  it("không đổi trang hiện tại", () => {
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
    const before = window.location.href;
    downloadUrl("https://s3.example/f.pdf", "f.pdf");
    expect(window.location.href).toBe(before);
  });

  it("vẫn gỡ <a> khi click ném lỗi", () => {
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {
      throw new Error("boom");
    });
    expect(() => downloadUrl("https://s3.example/f.pdf", "f.pdf")).toThrow("boom");
    expect(document.querySelectorAll("a[download]").length).toBe(0);
  });
});
