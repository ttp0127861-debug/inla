import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { QuotationsApiError } from "../../api/quotations";

const mocks = vi.hoisted(() => ({
  printQuotationForm: vi.fn(),
  downloadUrl: vi.fn(),
  showToast: vi.fn(),
}));

vi.mock("../../api/quotations", async (original) => ({
  ...(await original<typeof import("../../api/quotations")>()),
  printQuotationForm: mocks.printQuotationForm,
}));
vi.mock("../../lib/downloadUrl", () => ({ downloadUrl: mocks.downloadUrl }));
vi.mock("../../components/ui/toast", () => ({ showToast: mocks.showToast }));

import { PrintFormButton } from "./PrintFormButton";

const CODE = "QUO-261207-001-01";

describe("PrintFormButton", () => {
  beforeEach(() => {
    mocks.printQuotationForm.mockReset();
    mocks.downloadUrl.mockReset();
    mocks.showToast.mockReset();
  });
  afterEach(() => cleanup());

  it.each([
    ["sales", "In form Sales"],
    ["qa", "In form QA"],
    ["rnd", "In form R&D"],
  ] as const)("form %s: aria-label, testid, gọi API đúng form rồi tải file", async (form, label) => {
    mocks.printQuotationForm.mockResolvedValue({ url: "https://s3.example/f.pdf?sig=1", fileName: "F.pdf" });
    render(<PrintFormButton code={CODE} form={form} />);
    const button = screen.getByTestId(`print-form-${form}`);
    expect(button).toHaveAttribute("aria-label", label);
    expect(screen.getByRole("tooltip")).toHaveTextContent(label);
    await act(async () => {
      fireEvent.click(button);
    });
    expect(mocks.printQuotationForm).toHaveBeenCalledWith(CODE, form);
    expect(mocks.downloadUrl).toHaveBeenCalledWith("https://s3.example/f.pdf?sig=1", "F.pdf");
    expect(mocks.showToast).not.toHaveBeenCalled();
    expect(button).toBeEnabled();
  });

  it("đang gọi: khóa nút + spinner, bấm đúp chỉ gọi API một lần; xong thì mở khóa", async () => {
    let release!: (v: { url: string; fileName: string }) => void;
    mocks.printQuotationForm.mockReturnValue(new Promise((resolve) => (release = resolve)));
    render(<PrintFormButton code={CODE} form="qa" />);
    const button = screen.getByTestId("print-form-qa");
    fireEvent.click(button);
    fireEvent.click(button);
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute("aria-busy", "true");
    expect(screen.getByTestId("print-form-qa-spinner")).toBeInTheDocument();
    expect(mocks.printQuotationForm).toHaveBeenCalledTimes(1);
    await act(async () => release({ url: "https://s3.example/q.pdf", fileName: "q.pdf" }));
    expect(button).toBeEnabled();
    expect(screen.queryByTestId("print-form-qa-spinner")).toBeNull();
    expect(mocks.downloadUrl).toHaveBeenCalledTimes(1);
  });

  it("lỗi API: toast lỗi từ quotationsErrorMessage, không tải file, mở khóa nút", async () => {
    mocks.printQuotationForm.mockRejectedValue(new QuotationsApiError(409, "CONFLICT", "Báo giá chưa đủ điều kiện in."));
    render(<PrintFormButton code={CODE} form="rnd" />);
    fireEvent.click(screen.getByTestId("print-form-rnd"));
    await waitFor(() => expect(mocks.showToast).toHaveBeenCalledWith("Báo giá chưa đủ điều kiện in.", "error"));
    expect(mocks.downloadUrl).not.toHaveBeenCalled();
    expect(screen.getByTestId("print-form-rnd")).toBeEnabled();
  });

  it("403 → thông báo không có quyền; lỗi lạ → thông báo chung", async () => {
    mocks.printQuotationForm.mockRejectedValueOnce(new QuotationsApiError(403, "FORBIDDEN", "x"));
    render(<PrintFormButton code={CODE} form="sales" />);
    fireEvent.click(screen.getByTestId("print-form-sales"));
    await waitFor(() => expect(mocks.showToast).toHaveBeenCalledWith("Bạn không có quyền thực hiện thao tác này.", "error"));
    mocks.printQuotationForm.mockRejectedValueOnce(new Error("boom"));
    fireEvent.click(screen.getByTestId("print-form-sales"));
    await waitFor(() => expect(mocks.showToast).toHaveBeenLastCalledWith("Không thể hoàn tất thao tác. Vui lòng thử lại.", "error"));
  });
});
