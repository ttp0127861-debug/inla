import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { QuotationAttachment, QuotationDetailResponse } from "../../api/quotations";

const state = vi.hoisted(() => ({
  groups: ["QA"] as string[],
  list: vi.fn(),
  download: vi.fn(),
}));

vi.mock("../../api/quotations", async (original) => ({
  ...(await original<typeof import("../../api/quotations")>()),
  listAttachments: state.list,
}));
vi.mock("../../lib/attachmentDownload", () => ({ downloadStoredAttachment: state.download }));
vi.mock("../../auth/AuthContext", () => ({
  useAuth: () => ({
    status: "authenticated",
    user: { email: "a@b.vn", username: "a@b.vn", name: "A", initials: "A", groups: state.groups, role: state.groups[0], level: "" },
  }),
}));
const detail = {
  quotation: { code: "QUO-261208-247-054", workflowStatus: "approved", salesOwnerUsername: "s@b.vn" },
  lineItems: [
    { lineNumber: 1, itemName: "Thùng nắp đối khẩu" },
    { lineNumber: 2, itemName: "Thùng L2" },
  ],
  tasks: [],
} as unknown as QuotationDetailResponse;
vi.mock("./quotationContext", async (original) => ({
  ...(await original<typeof import("./quotationContext")>()),
  useQuotationContext: () => ({ code: "QUO-261208-247-054", applyDetail: vi.fn(), reload: async () => undefined }),
  useQuotationDetail: () => detail,
  useQuotationDetailWhenReady: () => detail,
}));

import { QuoteFilesPage } from "./QuotePages";

const file = (lineNumber: number, section: string, fileName: string, size = 2048): QuotationAttachment =>
  ({
    id: `${lineNumber}:${section}:${fileName}`,
    lineNumber,
    section,
    fileName,
    fileSizeBytes: size,
    storageKey: `quotations/QUO-261208-247-054/${lineNumber}/${section}/${fileName}`,
    uploadedBy: `${section}@b.vn`,
    uploadedAt: "2026-12-08T03:00:00Z",
  }) as unknown as QuotationAttachment;

const renderPage = () => render(<MemoryRouter><QuoteFilesPage /></MemoryRouter>);

describe("QUO-11 tab File đính kèm", () => {
  afterEach(cleanup);
  beforeEach(() => {
    state.list.mockReset();
    state.download.mockReset();
    state.list.mockResolvedValue({
      attachments: [
        file(1, "sales", "ban-ve.pdf"),
        file(1, "rnd", "rnd.pdf", 1536000),
        file(2, "executor_consolidation", "gia.pdf", 512),
        file(1, "qa", "qa-cu.pdf"),
        { ...file(2, "sales", "da-xoa.pdf"), deletedAt: "2026-12-08T04:00:00Z" },
      ],
    });
  });

  it.each([["QA"], ["R&D"], ["SALES"], ["EXECUTOR"], ["ADMIN"]])(
    "%s thấy mọi tệp của báo giá theo SKU (Sales, R&D, EXECUTOR), không thấy tệp qa cũ / đã xóa; chỉ xem, không có tải lên / xóa",
    async (group) => {
      state.groups = [group];
      renderPage();
      await waitFor(() => expect(screen.getByTestId("files-count")).toHaveTextContent("3 tệp"));
      expect(state.list).toHaveBeenCalledWith("QUO-261208-247-054");
      const line1 = screen.getByTestId("files-line-1");
      expect(line1).toHaveTextContent("Dòng 1 — Thùng nắp đối khẩu");
      expect(within(line1).getAllByTestId("files-item").map((li) => li.textContent)).toEqual([
        expect.stringContaining("ban-ve.pdfSales · sales@b.vn2.0 KB"),
        expect.stringContaining("rnd.pdfR&D · rnd@b.vn1.5 MB"),
      ]);
      const line2 = screen.getByTestId("files-line-2");
      expect(line2).toHaveTextContent("Dòng 2 — Thùng L2");
      expect(line2).toHaveTextContent("gia.pdfEXECUTOR · executor_consolidation@b.vn512 B");
      expect(screen.queryByText("qa-cu.pdf")).toBeNull();
      expect(screen.queryByText("da-xoa.pdf")).toBeNull();
      expect(screen.queryByText("Xóa")).toBeNull();
      expect(document.querySelector('input[type="file"]')).toBeNull();
    },
  );

  it("mở tab: GET danh sách tệp đúng 1 lần (không GET lại khi render lại)", async () => {
    const { rerender } = renderPage();
    await screen.findByText("Thùng nắp đối khẩu", { exact: false });
    rerender(<MemoryRouter><QuoteFilesPage /></MemoryRouter>);
    await waitFor(() => expect(state.list).toHaveBeenCalledTimes(1));
    expect(state.list).toHaveBeenCalledWith("QUO-261208-247-054");
  });

  it("mỗi tệp dùng thẻ tệp chung: nhãn đuôi tệp và thời gian tải", async () => {
    renderPage();
    const [item] = await screen.findAllByTestId("files-item");
    expect(within(item).getByText("PDF")).toBeInTheDocument();
    expect(within(item).getAllByText(/08\/12\/2026/).length).toBeGreaterThan(0);
  });

  it("Tải xuống gọi presign GET qua storageKey của tệp", async () => {
    state.download.mockResolvedValue(undefined);
    renderPage();
    const button = await screen.findByTestId("files-download-2:executor_consolidation:gia.pdf");
    fireEvent.click(button);
    await waitFor(() =>
      expect(state.download).toHaveBeenCalledWith("quotations/QUO-261208-247-054/2/executor_consolidation/gia.pdf", "gia.pdf"),
    );
  });

  it("nút tải là icon, khóa và hiện spinner trong lúc lấy link, xong thì bấm lại được", async () => {
    let done = () => {};
    state.download.mockReturnValue(new Promise<void>((resolve) => (done = resolve)));
    renderPage();
    const button = (await screen.findByTestId("files-download-1:sales:ban-ve.pdf")) as HTMLButtonElement;
    expect(button).toHaveAccessibleName("Tải xuống");
    expect(button.textContent).toBe("");
    fireEvent.click(button);
    fireEvent.click(button);
    expect(state.download).toHaveBeenCalledTimes(1);
    expect(button.disabled).toBe(true);
    expect(button.querySelector(".ui-spin")).not.toBeNull();
    done();
    await waitFor(() => expect(button.disabled).toBe(false));
  });

  it("lỗi tải xuống hiện thông báo; báo giá chưa có tệp hiện trạng thái trống; lỗi API hiện lỗi", async () => {
    state.download.mockRejectedValue(new Error("Tệp chưa tải lên xong hoặc bị lỗi."));
    renderPage();
    fireEvent.click(await screen.findByTestId("files-download-1:sales:ban-ve.pdf"));
    await waitFor(() => expect(screen.getByTestId("files-error")).toHaveTextContent("Tệp chưa tải lên xong hoặc bị lỗi."));
    cleanup();

    state.list.mockResolvedValue({ attachments: [] });
    renderPage();
    expect(await screen.findByText("Báo giá chưa có tệp đính kèm")).toBeInTheDocument();
    cleanup();

    state.list.mockRejectedValue(new Error("boom"));
    renderPage();
    await waitFor(() => expect(screen.getByTestId("files-error")).toBeInTheDocument());
  });
});
