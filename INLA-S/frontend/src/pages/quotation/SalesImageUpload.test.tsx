import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { QuotationAttachment } from "../../api/quotations";
import * as quotationsApi from "../../api/quotations";
import { showToast } from "../../components/ui/toast";
import { downloadStoredAttachment } from "../../lib/attachmentDownload";
import { SalesImageUpload } from "./SalesImageUpload";

vi.mock("../../api/quotations", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../api/quotations")>();
  return {
    ...actual,
    deleteAttachment: vi.fn(),
    uploadAttachmentFile: vi.fn(),
  };
});

vi.mock("../../components/ui/toast", () => ({ showToast: vi.fn() }));

vi.mock("../../lib/attachmentDownload", () => ({ downloadStoredAttachment: vi.fn() }));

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
  });

  it("view shows size and upload time", () => {
    render(
      <SalesImageUpload
        canMutate={false}
        existing={[salesFile()]}
        staged={[]}
        removedStorageKeys={[]}
        onStage={vi.fn()}
        onUnstage={vi.fn()}
        onRemoveExisting={vi.fn()}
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
        canMutate
        existing={[salesFile()]}
        staged={[]}
        removedStorageKeys={[]}
        onStage={vi.fn()}
        onUnstage={vi.fn()}
        onRemoveExisting={vi.fn()}
        embedded
      />,
    );

    expect(screen.getByText("yeu-cau-khach.pdf")).toBeInTheDocument();
    expect(screen.getAllByText("24.0 KB")).toHaveLength(1);
    expect(screen.queryByText(uploadedAtLabel(UPLOADED_AT))).not.toBeInTheDocument();
  });

  it("tải file đã lưu bằng presign theo storageKey", async () => {
    vi.mocked(downloadStoredAttachment).mockResolvedValue(undefined);
    render(
      <SalesImageUpload canMutate={false} existing={[salesFile()]} staged={[]} removedStorageKeys={[]} onStage={vi.fn()} onUnstage={vi.fn()} onRemoveExisting={vi.fn()} embedded />,
    );
    fireEvent.click(screen.getByTitle("Tải xuống"));
    await waitFor(() => expect(downloadStoredAttachment).toHaveBeenCalledWith("key", "yeu-cau-khach.pdf"));
  });

  it("tải lỗi → hiện thông báo", async () => {
    vi.mocked(downloadStoredAttachment).mockRejectedValue(new Error("Tệp chưa tải lên xong hoặc bị lỗi. Mở nháp và đính kèm lại."));
    render(
      <SalesImageUpload canMutate={false} existing={[salesFile()]} staged={[]} removedStorageKeys={[]} onStage={vi.fn()} onUnstage={vi.fn()} onRemoveExisting={vi.fn()} embedded />,
    );
    fireEvent.click(screen.getByTitle("Tải xuống"));
    expect(await screen.findByText(/Tệp chưa tải lên xong/)).toBeInTheDocument();
  });

  it("file chờ (chưa lưu) bấm tải → không presign, tải bằng bản xem trước cục bộ", async () => {
    vi.mocked(downloadStoredAttachment).mockReset();
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    const staged = [
      {
        key: "s1",
        file: new File(["x"], "anh.png", { type: "image/png" }),
        fileName: "anh.png",
        mimeType: "image/png",
        size: 1,
        previewUrl: "data:image/png;base64,eA==",
      },
    ];
    render(
      <SalesImageUpload
        canMutate
        existing={[]}
        staged={staged}
        removedStorageKeys={[]}
        onStage={vi.fn()}
        onUnstage={vi.fn()}
        onRemoveExisting={vi.fn()}
        embedded
      />,
    );
    fireEvent.click(await screen.findByTitle("Tải xuống"));
    expect(downloadStoredAttachment).not.toHaveBeenCalled();
    expect(click).toHaveBeenCalledTimes(1);
    click.mockRestore();
  });
});


describe("SalesImageUpload surface nháp (điều khiển, không gọi API)", () => {
  beforeEach(() => {
    cleanup();
    vi.mocked(showToast).mockReset();
    vi.mocked(quotationsApi.deleteAttachment).mockReset();
    vi.mocked(quotationsApi.uploadAttachmentFile).mockReset();
  });

  function renderDraft(props: Partial<React.ComponentProps<typeof SalesImageUpload>> = {}) {
    const handlers = {
      onStage: vi.fn(),
      onUnstage: vi.fn(),
      onRemoveExisting: vi.fn(),
    };
    const view = render(
      <SalesImageUpload
        embedded
        canMutate
        existing={[salesFile()]}
        staged={[]}
        removedStorageKeys={[]}
        {...handlers}
        {...(props as object)}
      />,
    );
    const input = view.container.querySelector('input[type="file"]') as HTMLInputElement;
    return { ...handlers, input };
  }

  function expectNoApiCall() {
    expect(quotationsApi.deleteAttachment).not.toHaveBeenCalled();
    expect(quotationsApi.uploadAttachmentFile).not.toHaveBeenCalled();
  }

  it("hiện file đã lưu từ prop existing, chỉ có dung lượng, không gọi API", () => {
    renderDraft();
    expect(screen.getByText("yeu-cau-khach.pdf")).toBeInTheDocument();
    expect(screen.queryByText(uploadedAtLabel(UPLOADED_AT))).not.toBeInTheDocument();
    expectNoApiCall();
  });

  it("existing null → Đang tải danh sách file…", () => {
    renderDraft({ existing: null });
    expect(screen.getByText("Đang tải danh sách file…")).toBeInTheDocument();
  });

  it("chọn file → onStage với tên đã chuẩn hóa, không gọi API", async () => {
    const { input, onStage } = renderDraft({ existing: [] });
    fireEvent.change(input, { target: { files: [new File(["x"], "Ảnh mẫu 01.png", { type: "image/png" })] } });
    await waitFor(() => expect(onStage).toHaveBeenCalledTimes(1));
    expect(onStage.mock.calls[0]![0].map((s: { fileName: string }) => s.fileName)).toEqual(["Ảnh-mẫu-01.png"]);
    expectNoApiCall();
  });

  it("ảnh 51 MB → toast lỗi, không stage", async () => {
    const { input, onStage } = renderDraft({ existing: [] });
    const big = new File(["x"], "to.png", { type: "image/png" });
    Object.defineProperty(big, "size", { value: 51 * 1024 * 1024 });
    fireEvent.change(input, { target: { files: [big] } });
    await waitFor(() => expect(showToast).toHaveBeenCalled());
    expect(vi.mocked(showToast).mock.calls[0]![0]).toMatch(/vượt quá 50 MB/);
    expect(onStage.mock.calls.every((c) => c[0].length === 0)).toBe(true);
    expectNoApiCall();
  });

  it("chọn 6 file → chỉ nhận đủ 5", async () => {
    const { input, onStage } = renderDraft({ existing: [] });
    const files = [1, 2, 3, 4, 5, 6].map((n) => new File(["x"], `a${n}.png`, { type: "image/png" }));
    fireEvent.change(input, { target: { files } });
    await waitFor(() => expect(onStage).toHaveBeenCalledTimes(1));
    expect(onStage.mock.calls[0]![0]).toHaveLength(5);
  });

  it("đã đủ 5 file đã lưu → vẫn chọn được file trùng tên để thay thế (replacesSaved)", async () => {
    const saved = [1, 2, 3, 4, 5].map((n) => ({
      ...salesFile(),
      id: `f${n}`,
      fileName: `a${n}.png`,
      fileExtension: "png",
      mimeType: "image/png",
      storageKey: `key${n}`,
    }));
    const { input, onStage } = renderDraft({ existing: saved });
    expect(input).toBeTruthy();
    fireEvent.change(input, { target: { files: [new File(["x"], "a3.png", { type: "image/png" })] } });
    await waitFor(() => expect(onStage).toHaveBeenCalledTimes(1));
    const staged = onStage.mock.calls[0]![0] as { fileName: string; replacesSaved?: boolean }[];
    expect(staged).toHaveLength(1);
    expect(staged[0]!.replacesSaved).toBe(true);
    expectNoApiCall();
  });

  it("xóa file đã lưu → onRemoveExisting(storageKey), không gọi API", () => {
    const { onRemoveExisting } = renderDraft();
    fireEvent.click(screen.getByTitle("Xóa"));
    expect(onRemoveExisting).toHaveBeenCalledWith("key");
    expectNoApiCall();
  });

  it("file đã lưu bị đánh dấu xóa thì ẩn khỏi danh sách", () => {
    renderDraft({ removedStorageKeys: ["key"] });
    expect(screen.queryByText("yeu-cau-khach.pdf")).not.toBeInTheDocument();
  });
});
