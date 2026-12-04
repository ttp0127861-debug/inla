import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { QuotationAttachment } from "../../api/quotations";
import { deleteAttachment } from "../../api/quotations";
import { presignedDownloadUrl } from "../../api/storage";
import { SalesImageUpload } from "./SalesImageUpload";

vi.mock("../../api/quotations", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../api/quotations")>();
  return {
    ...actual,
    deleteAttachment: vi.fn(),
    uploadAttachmentFile: vi.fn(),
  };
});

vi.mock("../../api/storage", () => ({ presignedDownloadUrl: vi.fn() }));

const UPLOADED_AT = "2026-12-01T07:10:00.000Z";

function salesFile(): QuotationAttachment {
  return {
    id: "file-1",
    quotationId: "q-1",
    cycleId: "cycle-1",
    section: "sales",
    fileName: "yeu-cau-khach.pdf",
    fileExtension: "pdf",
    mimeType: "application/pdf",
    fileSizeBytes: 24 * 1024,
    storageKey: "key",
    uploadedBy: "sales",
    uploadedByRole: "SALES",
    uploadedAt: UPLOADED_AT,
  };
}

function uploadedAtLabel(iso: string): string {
  return new Date(iso).toLocaleString("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

describe("SalesImageUpload attachment list", () => {
  beforeEach(() => {
    cleanup();
    vi.mocked(presignedDownloadUrl).mockReset();
  });

  it("view shows size and upload time", () => {
    render(
      <SalesImageUpload
        quotationCode="QUO-1"
        lineNumber={1}
        canMutate={false}
        attachmentsCache={[salesFile()]}
        embedded
      />,
    );

    expect(screen.getByText("yeu-cau-khach.pdf")).toBeInTheDocument();
    expect(screen.getAllByText("24.0 KB").length).toBeGreaterThan(0);
    expect(screen.getAllByText(uploadedAtLabel(UPLOADED_AT)).length).toBeGreaterThan(0);
  });

  it("edit shows size and hides upload time", () => {
    render(
      <SalesImageUpload
        quotationCode="QUO-1"
        lineNumber={1}
        canMutate
        formValidForUpload
        attachmentsCache={[salesFile()]}
        embedded
      />,
    );

    expect(screen.getByText("yeu-cau-khach.pdf")).toBeInTheDocument();
    expect(screen.getAllByText("24.0 KB")).toHaveLength(1);
    expect(screen.queryByText(uploadedAtLabel(UPLOADED_AT))).not.toBeInTheDocument();
  });

  it("tải xuống file đã lưu presign GET đúng storageKey", async () => {
    vi.mocked(presignedDownloadUrl).mockResolvedValue("https://s3.example/file");
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, blob: async () => new Blob(["x"]) });
    vi.stubGlobal("fetch", fetchMock);
    const createUrl = vi.fn(() => "blob:local/1");
    const revokeUrl = vi.fn();
    Object.assign(URL, { createObjectURL: createUrl, revokeObjectURL: revokeUrl });
    const anchors: string[] = [];
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      anchors.push(this.href);
    });
    render(
      <SalesImageUpload quotationCode="QUO-1" lineNumber={1} canMutate={false} attachmentsCache={[salesFile()]} embedded />,
    );
    await userEvent.setup().click(screen.getAllByRole("button", { name: "Tải xuống" })[0]!);
    await waitFor(() => expect(click).toHaveBeenCalled());
    expect(presignedDownloadUrl).toHaveBeenCalledWith("key");
    expect(fetchMock).toHaveBeenCalledWith("https://s3.example/file");
    expect(anchors).toEqual(["blob:local/1"]);
    click.mockRestore();
    vi.unstubAllGlobals();
  });

  it("S3 trả 403 hiện thông báo lỗi, không điều hướng", async () => {
    vi.mocked(presignedDownloadUrl).mockResolvedValue("https://s3.example/file");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 403 }));
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    render(
      <SalesImageUpload quotationCode="QUO-1" lineNumber={1} canMutate={false} attachmentsCache={[salesFile()]} embedded />,
    );
    await userEvent.setup().click(screen.getAllByRole("button", { name: "Tải xuống" })[0]!);
    expect(
      await screen.findByText("Tệp chưa tải lên xong hoặc bị lỗi. Mở nháp và đính kèm lại."),
    ).toBeInTheDocument();
    expect(click).not.toHaveBeenCalled();
    click.mockRestore();
    vi.unstubAllGlobals();
  });

  it("lỗi presign hiện thông báo", async () => {
    vi.mocked(presignedDownloadUrl).mockRejectedValue(new Error("403"));
    render(
      <SalesImageUpload quotationCode="QUO-1" lineNumber={1} canMutate={false} attachmentsCache={[salesFile()]} embedded />,
    );
    await userEvent.setup().click(screen.getAllByRole("button", { name: "Tải xuống" })[0]!);
    expect(
      await screen.findByText("Tệp chưa tải lên xong hoặc bị lỗi. Mở nháp và đính kèm lại."),
    ).toBeInTheDocument();
  });

  it("chưa có danh sách (GET sales đang tải) hiện đang tải", () => {
    render(<SalesImageUpload quotationCode="QUO-1" lineNumber={1} canMutate embedded />);
    expect(screen.getByText("Đang tải danh sách file…")).toBeInTheDocument();
  });

  it("xóa file đã lưu báo cha danh sách mới", async () => {
    vi.mocked(deleteAttachment).mockResolvedValue(undefined as never);
    const onAttachmentsChange = vi.fn();
    render(
      <SalesImageUpload
        quotationCode="QUO-1"
        lineNumber={2}
        canMutate
        formValidForUpload
        attachmentsCache={[salesFile()]}
        onAttachmentsChange={onAttachmentsChange}
        embedded
      />,
    );
    await userEvent.setup().click(screen.getAllByRole("button", { name: "Xóa" })[0]!);
    await waitFor(() => expect(onAttachmentsChange).toHaveBeenCalledWith(2, []));
  });
});
