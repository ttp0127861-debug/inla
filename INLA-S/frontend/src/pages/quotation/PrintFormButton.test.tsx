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

import { PrintFormButton, PrintTechFormsMenu } from "./PrintFormButton";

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
    mocks.printQuotationForm.mockRejectedValue(new QuotationsApiError(409, "CONFLICT", "Quotation status does not allow printing this form."));
    render(<PrintFormButton code={CODE} form="rnd" />);
    fireEvent.click(screen.getByTestId("print-form-rnd"));
    await waitFor(() => expect(mocks.showToast).toHaveBeenCalledWith("Trạng thái báo giá hiện tại không cho in biểu mẫu này.", "error"));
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

describe("PrintTechFormsMenu", () => {
  beforeEach(() => {
    mocks.printQuotationForm.mockReset();
    mocks.downloadUrl.mockReset();
    mocks.showToast.mockReset();
  });
  afterEach(() => cleanup());

  it("đóng sẵn; bấm nút mở menu hai mục đúng tên", () => {
    render(<PrintTechFormsMenu code={CODE} forms={["qa", "rnd"]} />);
    expect(screen.queryByRole("menu")).toBeNull();
    const trigger = screen.getByTestId("print-form-menu");
    expect(trigger).toHaveAttribute("aria-haspopup", "menu");
    fireEvent.click(trigger);
    expect(trigger).toHaveAttribute("aria-expanded", "true");
    expect(screen.getAllByRole("menuitem").map((i) => i.textContent)).toEqual([
      "Quy định tiêu chuẩn kỹ thuật",
      "Quy định phương án sản xuất chuẩn",
    ]);
  });

  it.each([
    ["print-form-qa", "qa"],
    ["print-form-rnd", "rnd"],
  ] as const)("chọn mục %s → in đúng form %s, tải file, đóng menu", async (testId, form) => {
    mocks.printQuotationForm.mockResolvedValue({ url: "https://s3.example/f.pdf", fileName: "F.pdf" });
    render(<PrintTechFormsMenu code={CODE} forms={["qa", "rnd"]} />);
    fireEvent.click(screen.getByTestId("print-form-menu"));
    await act(async () => {
      fireEvent.click(screen.getByTestId(testId));
    });
    expect(mocks.printQuotationForm).toHaveBeenCalledTimes(1);
    expect(mocks.printQuotationForm).toHaveBeenCalledWith(CODE, form);
    expect(mocks.downloadUrl).toHaveBeenCalledWith("https://s3.example/f.pdf", "F.pdf");
    expect(screen.queryByRole("menu")).toBeNull();
    expect(screen.getByTestId("print-form-menu")).toBeEnabled();
  });

  it("Escape và bấm ra ngoài đều đóng menu", () => {
    render(<div><span data-testid="outside">x</span><PrintTechFormsMenu code={CODE} forms={["qa", "rnd"]} /></div>);
    fireEvent.click(screen.getByTestId("print-form-menu"));
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("menu")).toBeNull();
    fireEvent.click(screen.getByTestId("print-form-menu"));
    fireEvent.mouseDown(screen.getByTestId("outside"));
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("đang in: khóa nút + spinner, không in hai lần; xong mở khóa", async () => {
    let release!: (v: { url: string; fileName: string }) => void;
    mocks.printQuotationForm.mockReturnValue(new Promise((resolve) => (release = resolve)));
    render(<PrintTechFormsMenu code={CODE} forms={["qa", "rnd"]} />);
    fireEvent.click(screen.getByTestId("print-form-menu"));
    fireEvent.click(screen.getByTestId("print-form-qa"));
    const trigger = screen.getByTestId("print-form-menu");
    expect(trigger).toBeDisabled();
    expect(screen.getByTestId("print-form-menu-spinner")).toBeInTheDocument();
    expect(mocks.printQuotationForm).toHaveBeenCalledTimes(1);
    await act(async () => release({ url: "https://s3.example/q.pdf", fileName: "q.pdf" }));
    expect(trigger).toBeEnabled();
  });

  it("lỗi API: toast lỗi, không tải file", async () => {
    mocks.printQuotationForm.mockRejectedValue(new QuotationsApiError(409, "CONFLICT", "Quotation status does not allow printing this form."));
    render(<PrintTechFormsMenu code={CODE} forms={["qa", "rnd"]} />);
    fireEvent.click(screen.getByTestId("print-form-menu"));
    fireEvent.click(screen.getByTestId("print-form-rnd"));
    await waitFor(() => expect(mocks.showToast).toHaveBeenCalledWith("Trạng thái báo giá hiện tại không cho in biểu mẫu này.", "error"));
    expect(mocks.downloadUrl).not.toHaveBeenCalled();
  });

  it("forms rỗng → không hiện gì; chỉ một form được phép → chỉ một mục", () => {
    const { container, rerender } = render(<PrintTechFormsMenu code={CODE} forms={[]} />);
    expect(container).toBeEmptyDOMElement();
    rerender(<PrintTechFormsMenu code={CODE} forms={["rnd"]} />);
    fireEvent.click(screen.getByTestId("print-form-menu"));
    expect(screen.getAllByRole("menuitem")).toHaveLength(1);
    expect(screen.getByTestId("print-form-rnd")).toBeInTheDocument();
  });
});
