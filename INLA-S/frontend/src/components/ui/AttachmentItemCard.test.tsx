import { cleanup, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { AttachmentItemCard } from "./AttachmentItemCard";
import { formatAttachmentBytes } from "./attachmentFormat";

const UPLOADED_AT = "2026-12-01T07:10:00.000Z";

function uploadedAtLabel(iso: string): string {
  return new Date(iso).toLocaleString("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

describe("AttachmentItemCard view list", () => {
  beforeEach(() => {
    cleanup();
  });

  it("shows file size and upload time in the stacked row and in the aligned columns", () => {
    render(
      <AttachmentItemCard
        fileName="yeu-cau-khach.pdf"
        fileSizeBytes={24 * 1024}
        uploadedAt={UPLOADED_AT}
        state="read-only"
      />,
    );

    const size = formatAttachmentBytes(24 * 1024);
    const time = uploadedAtLabel(UPLOADED_AT);
    expect(time).toMatch(/\d{2}\/\d{2}\/2026/);
    expect(time).toMatch(/\d{2}:\d{2}/);
    expect(screen.getAllByText("yeu-cau-khach.pdf")).toHaveLength(1);
    expect(screen.getAllByText(size)).toHaveLength(2);
    expect(screen.getAllByText(time)).toHaveLength(2);
    expect(screen.getByRole("button", { name: "Tải xuống sẽ khả dụng sau khi có API S3." })).toBeInTheDocument();
  });

  it("shows an em dash when the upload time cannot be read", () => {
    render(
      <AttachmentItemCard
        fileName="yeu-cau-khach.pdf"
        fileSizeBytes={24 * 1024}
        uploadedAt="not-a-date"
        state="read-only"
      />,
    );

    expect(screen.getAllByText("—").length).toBeGreaterThan(0);
    expect(screen.queryByText("not-a-date")).not.toBeInTheDocument();
  });

  it("shows the optional subtitle in both layouts", () => {
    const { rerender } = render(
      <AttachmentItemCard fileName="a.pdf" subtitle="Sales · s@b.vn" uploadedAt={UPLOADED_AT} state="read-only" />,
    );
    expect(screen.getByText("Sales · s@b.vn")).toBeInTheDocument();

    rerender(<AttachmentItemCard fileName="a.pdf" subtitle="Sales · s@b.vn" />);
    expect(screen.getByText("Sales · s@b.vn")).toBeInTheDocument();
  });

  it("locks the download button and shows a spinner while downloading", () => {
    render(<AttachmentItemCard fileName="a.pdf" onDownload={() => undefined} downloading />);

    const button = screen.getByRole("button", { name: "Tải xuống" });
    expect(button).toBeDisabled();
    expect(button.querySelector(".ui-spin")).not.toBeNull();
  });

  it("keeps the edit card to the file name and size", () => {
    render(<AttachmentItemCard fileName="yeu-cau-khach.pdf" fileSizeBytes={24 * 1024} />);

    expect(screen.getByText("yeu-cau-khach.pdf")).toBeInTheDocument();
    expect(screen.getAllByText("24.0 KB")).toHaveLength(1);
    expect(screen.queryByText(uploadedAtLabel(UPLOADED_AT))).not.toBeInTheDocument();
  });
});
