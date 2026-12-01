import { cleanup, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { QuotationAttachment } from "../../api/quotations";
import { SalesImageUpload } from "./SalesImageUpload";

vi.mock("../../api/quotations", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../api/quotations")>();
  return {
    ...actual,
    listSalesLineAttachments: vi.fn(),
    deleteAttachment: vi.fn(),
    uploadAttachmentFile: vi.fn(),
  };
});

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
});
