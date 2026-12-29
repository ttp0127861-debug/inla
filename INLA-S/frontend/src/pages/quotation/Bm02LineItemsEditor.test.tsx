import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState, type ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Bm02LineItemsEditor } from "./Bm02LineItemsEditor";
import { Bm02LineItemsView, InputWithInlineSuffix } from "./Bm02LineItemsView";
import { clearQuotationLineSalesCache } from "../../lib/quotationLineSalesCache";
import type { Bm02LineItemDraft } from "../../lib/bm02LineItems";
import { MOISTURE_RESISTANCE_OPTIONS } from "../../lib/bm02ProductionOptions";
import { TEST_QUOTATION_CODE, mockLineItemSales, summaryReadyBm02Row, validBm02Row } from "../../test/bm02Fixtures";

const { getQuotationLineItemSales } = vi.hoisted(() => ({
  getQuotationLineItemSales: vi.fn(),
}));

vi.mock("../../api/quotations", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../api/quotations")>();
  return {
    ...actual,
    getQuotationLineItemSales,
  };
});

vi.mock("../../lib/quotationLineSalesCache", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../lib/quotationLineSalesCache")>();
  return {
    ...actual,
    fetchQuotationLineSalesCached: (code: string, lineNumber: number) =>
      getQuotationLineItemSales(code, lineNumber),
  };
});

type Surface = "view" | "draft";

function EditorHarness({
  surface,
  initialRows,
  onChangeSpy,
  maxSavedLineNumber,
  children,
}: {
  surface: Surface;
  initialRows?: Bm02LineItemDraft[];
  onChangeSpy?: (rows: Bm02LineItemDraft[]) => void;
  maxSavedLineNumber?: number;
  children?: ReactNode;
}) {
  const [rows, setRows] = useState(() => initialRows ?? [summaryReadyBm02Row(1)]);
  const view = surface === "view";
  return (
    <>
      {view ? (
        <Bm02LineItemsView
          rows={rows}
          quotationCode={TEST_QUOTATION_CODE}
          attachmentCycleId="cycle-test-1"
        />
      ) : (
        <Bm02LineItemsEditor
          rows={rows}
          onChange={(next) => {
            onChangeSpy?.(next);
            setRows(next);
          }}
          quotationCode={null}
          maxSavedLineNumber={maxSavedLineNumber}
          attachmentCycleId="cycle-test-1"
        />
      )}
      {children}
    </>
  );
}

function lineExpandButtons(open: boolean) {
  const label = open ? "Mở rộng dòng" : "Thu gọn dòng";
  return screen.getAllByRole("button", { name: label });
}

async function toggleLineExpand(user: ReturnType<typeof userEvent.setup>, open: boolean) {
  const buttons = lineExpandButtons(open);
  await user.click(buttons[buttons.length - 1]!);
}

describe("Bm02LineItemsEditor surfaces", () => {
  beforeEach(() => {
    cleanup();
    getQuotationLineItemSales.mockReset();
    clearQuotationLineSalesCache();
    getQuotationLineItemSales.mockImplementation((_code: string, lineNumber: number) =>
      Promise.resolve(mockLineItemSales(lineNumber)),
    );
  });

  it("draft: dòng chưa tải chi tiết không báo đỏ; dòng đã tải mà thiếu thì có", () => {
    const unloaded = { ...summaryReadyBm02Row(1), salesDetailLoaded: false };
    const loaded = { ...summaryReadyBm02Row(2), salesDetailLoaded: true };
    const { container } = render(<EditorHarness surface="draft" initialRows={[unloaded, loaded]} />);
    const summaries = container.querySelectorAll(".bm02-line-summary");
    expect(summaries).toHaveLength(2);
    expect(summaries[0]).not.toHaveClass("bm02-detail-hint");
    expect(summaries[1]).toHaveClass("bm02-detail-hint");
  });

  it("draft: thêm dòng không thu gọn hết các dòng đang mở", async () => {
    const user = userEvent.setup();
    render(<EditorHarness surface="draft" />);
    await toggleLineExpand(user, true);
    expect(lineExpandButtons(false).length).toBeGreaterThan(0);

    await user.click(screen.getByRole("button", { name: "Thêm dòng SKU" }));
    await waitFor(() => {
      expect(lineExpandButtons(false).length).toBeGreaterThan(0);
    });
  });

  it("draft: xóa dòng giữa giữ lineNumber [1,3], thêm dòng được 4, dòng khác vẫn mở", async () => {
    const onChange = vi.fn();
    const user = userEvent.setup();
    render(
      <EditorHarness
        surface="draft"
        onChangeSpy={onChange}
        initialRows={[summaryReadyBm02Row(1), summaryReadyBm02Row(2), summaryReadyBm02Row(3)]}
      />,
    );
    await user.click(lineExpandButtons(true)[0]!);
    const openBefore = lineExpandButtons(false).length;
    expect(openBefore).toBe(1);

    await user.click(screen.getAllByRole("button", { name: "Xóa SKU" })[1]!);
    await user.click(screen.getByRole("button", { name: "Xóa" }));
    let last = onChange.mock.calls.at(-1)?.[0] as Bm02LineItemDraft[];
    expect(last.map((r) => r.lineNumber)).toEqual([1, 3]);
    expect(lineExpandButtons(false).length).toBe(openBefore);

    await user.click(screen.getByRole("button", { name: "Thêm dòng SKU" }));
    last = onChange.mock.calls.at(-1)?.[0] as Bm02LineItemDraft[];
    expect(last.map((r) => r.lineNumber)).toEqual([1, 3, 4]);
  });

  it("draft: Xóa SKU hỏi xác nhận; Giữ lại không đổi, Xóa mới loại dòng", async () => {
    const onChange = vi.fn();
    const user = userEvent.setup();
    render(
      <EditorHarness
        surface="draft"
        onChangeSpy={onChange}
        initialRows={[summaryReadyBm02Row(1), summaryReadyBm02Row(2)]}
      />,
    );
    await user.click(screen.getAllByRole("button", { name: "Xóa SKU" })[0]!);
    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(onChange).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Giữ lại" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getAllByRole("button", { name: "Xóa SKU" })).toHaveLength(2);

    await user.click(screen.getAllByRole("button", { name: "Xóa SKU" })[0]!);
    await user.click(screen.getByRole("button", { name: "Xóa" }));
    const last = onChange.mock.calls.at(-1)?.[0] as Bm02LineItemDraft[];
    expect(last.map((r) => r.lineNumber)).toEqual([2]);
  });

  it("draft: thêm dòng 3 rồi xóa, thêm lại ra 4 dù maxSavedLineNumber thấp", async () => {
    for (const saved of [0, 2]) {
      const onChange = vi.fn();
      const user = userEvent.setup();
      const { unmount } = render(
        <EditorHarness
          surface="draft"
          onChangeSpy={onChange}
          initialRows={[summaryReadyBm02Row(1), summaryReadyBm02Row(2)]}
          maxSavedLineNumber={saved}
        />,
      );
      await user.click(screen.getByRole("button", { name: "Thêm dòng SKU" }));
      let last = onChange.mock.calls.at(-1)?.[0] as Bm02LineItemDraft[];
      expect(last.map((r) => r.lineNumber)).toEqual([1, 2, 3]);
      // Dòng mới thêm còn trống hoàn toàn nên xóa không cần xác nhận.
      await user.click(screen.getAllByRole("button", { name: "Xóa SKU" })[2]!);
      await user.click(screen.getByRole("button", { name: "Thêm dòng SKU" }));
      last = onChange.mock.calls.at(-1)?.[0] as Bm02LineItemDraft[];
      expect(last.map((r) => r.lineNumber)).toEqual([1, 2, 4]);
      unmount();
    }
  });

  it("draft: maxSavedLineNumber chặn tái dùng số dòng đã lưu", async () => {
    const onChange = vi.fn();
    const user = userEvent.setup();
    render(
      <Bm02LineItemsEditor
        rows={[summaryReadyBm02Row(1), summaryReadyBm02Row(3)]}
        onChange={onChange}
        maxSavedLineNumber={5}
        quotationCode={null}
      />,
    );
    await user.click(screen.getByRole("button", { name: "Thêm dòng SKU" }));
    const last = onChange.mock.calls.at(-1)?.[0] as Bm02LineItemDraft[];
    expect(last.map((r) => r.lineNumber)).toEqual([1, 3, 6]);
  });

  it("draft: ô Trọng lượng chỉ nhận chữ số; TC, Bục, Nén chỉ nhận số và dấu chấm", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(
      <EditorHarness
        surface="draft"
        onChangeSpy={onChange}
        initialRows={[
          {
            ...validBm02Row(1),
            productWeightG: "",
            burstWithDriverNote: "",
            compressionStrengthNote: "",
            moistureResistance: MOISTURE_RESISTANCE_OPTIONS[1],
            moistureResistanceTc: "",
          },
        ]}
      />,
    );
    await toggleLineExpand(user, true);
    const last = () => (onChange.mock.calls.at(-1)![0] as Bm02LineItemDraft[])[0]!;

    const weight = screen.getByRole("textbox", { name: "Trọng lượng" });
    await user.type(weight, "250g");
    expect(weight).toHaveValue("250");
    expect(last().productWeightG).toBe("250");
    await user.clear(weight);
    await user.type(weight, "12,5");
    expect(weight).toHaveValue("125");
    await user.clear(weight);
    await user.type(weight, "abc");
    expect(weight).toHaveValue("");

    for (const [name, key] of [
      ["TC chống thấm", "moistureResistanceTc"],
      ["Bục", "burstWithDriverNote"],
      ["Nén", "compressionStrengthNote"],
    ] as const) {
      const input = screen.getByRole("textbox", { name });
      await user.type(input, "ab1.5s");
      expect(input).toHaveValue("1.5");
      expect(last()[key]).toBe("1.5");
    }
  });

  it("draft/create surface: sửa field gọi onChange", async () => {
    const onChange = vi.fn();
    const user = userEvent.setup();
    render(<EditorHarness surface="draft" onChangeSpy={onChange} />);

    const inputs = screen.getAllByDisplayValue("Thùng carton A");
    const nameInput = inputs[inputs.length - 1]!;
    await user.clear(nameInput);
    await user.type(nameInput, "Z");

    await waitFor(() => {
      expect(onChange).toHaveBeenCalled();
      const last = onChange.mock.calls.at(-1)?.[0] as Bm02LineItemDraft[] | undefined;
      expect(last?.[0]?.itemName).toContain("Z");
    });
  });

  it("view: mở dòng → 1 GET sales, file từ attachments của response, mở lại không GET thêm, không có nút xóa", async () => {
    const user = userEvent.setup();
    const file = {
      id: "f1",
      fileName: "ban-ve.pdf",
      fileExtension: "pdf",
      mimeType: "application/pdf",
      fileSizeBytes: 2048,
      storageKey: "quotations/Q/1/sales/ban-ve.pdf",
      section: "sales",
    };
    getQuotationLineItemSales.mockImplementation((_c: string, n: number) =>
      Promise.resolve(mockLineItemSales(n, { attachments: [file] as never })),
    );
    render(<EditorHarness surface="view" />);

    for (let i = 0; i < 3; i++) {
      await toggleLineExpand(user, true);
      expect(await screen.findByText("ban-ve.pdf")).toBeInTheDocument();
      if (i < 2) await toggleLineExpand(user, false);
    }

    expect(getQuotationLineItemSales).toHaveBeenCalledTimes(1);
    expect(screen.queryByTitle("Xóa")).not.toBeInTheDocument();
  });

  it("frontend không còn hàm listSalesLineAttachments", async () => {
    const api = await vi.importActual<Record<string, unknown>>("../../api/quotations");
    expect("listSalesLineAttachments" in api).toBe(false);
  });

  it("draft: mở dòng → 1 GET sales, file từ attachments của response, mở lại không GET thêm", async () => {
    const user = userEvent.setup();
    const file = {
      id: "f1",
      fileName: "ban-ve.pdf",
      fileExtension: "pdf",
      mimeType: "application/pdf",
      fileSizeBytes: 2048,
      storageKey: "quotations/Q/1/sales/ban-ve.pdf",
      section: "sales",
    };
    getQuotationLineItemSales.mockImplementation((_c: string, n: number) =>
      Promise.resolve(mockLineItemSales(n, { attachments: [file] as never })),
    );
    function DraftWithCode() {
      const [rows, setRows] = useState([{ ...summaryReadyBm02Row(1), salesDetailLoaded: false }]);
      return (
        <Bm02LineItemsEditor rows={rows} onChange={setRows} quotationCode={TEST_QUOTATION_CODE} canUploadImages />
      );
    }
    render(<DraftWithCode />);
    await toggleLineExpand(user, true);
    expect(await screen.findByText("ban-ve.pdf")).toBeInTheDocument();
    await toggleLineExpand(user, false);
    await toggleLineExpand(user, true);
    expect(getQuotationLineItemSales).toHaveBeenCalledTimes(1);
  });

  it("draft: dòng đã có chi tiết thì mở không GET sales, giữ giá trị đã sửa", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    function Restored() {
      const [rows, setRows] = useState([{ ...validBm02Row(1), deliveryLocation: "Địa điểm vừa sửa" }]);
      return (
        <Bm02LineItemsEditor
          rows={rows}
          onChange={(next) => {
            onChange(next);
            setRows(next);
          }}
          quotationCode={TEST_QUOTATION_CODE}
        />
      );
    }
    render(<Restored />);
    await toggleLineExpand(user, true);
    expect(getQuotationLineItemSales).not.toHaveBeenCalled();
    expect(screen.getByDisplayValue("Địa điểm vừa sửa")).toBeInTheDocument();
    expect(onChange).not.toHaveBeenCalled();
  });

  it("draft: dòng mới thêm khi đã có mã báo giá thì mở không gọi API, không báo lỗi", async () => {
    const user = userEvent.setup();
    getQuotationLineItemSales.mockRejectedValue(new Error("404"));
    function DraftWithCode() {
      const [rows, setRows] = useState([summaryReadyBm02Row(1)]);
      return <Bm02LineItemsEditor rows={rows} onChange={setRows} quotationCode={TEST_QUOTATION_CODE} />;
    }
    render(<DraftWithCode />);
    await user.click(screen.getByRole("button", { name: "Thêm dòng SKU" }));
    await toggleLineExpand(user, true);
    expect(getQuotationLineItemSales).not.toHaveBeenCalled();
    expect(screen.queryByText(/Không tải được chi tiết SKU/)).not.toBeInTheDocument();
  });

  it("view: lazy sales hiển thị không gọi onChange", async () => {
    const onChange = vi.fn();
    const user = userEvent.setup();
    const row = { ...summaryReadyBm02Row(1), boxStyle: "" };
    getQuotationLineItemSales.mockResolvedValue(mockLineItemSales(1, { boxStyle: "Kiểu từ API" }));

    render(<EditorHarness surface="view" initialRows={[row]} onChangeSpy={onChange} />);
    await toggleLineExpand(user, true);

    await waitFor(() => {
      expect(getQuotationLineItemSales).toHaveBeenCalled();
    });
    await waitFor(() => {
      expect(screen.getAllByText("Kiểu từ API").length).toBeGreaterThan(0);
    });
    expect(onChange).not.toHaveBeenCalled();
  });

  it("view: Kết cấu giấy gộp đúng số cột theo layerCount", async () => {
    const user = userEvent.setup();
    getQuotationLineItemSales.mockResolvedValue(
      mockLineItemSales(1, {
        paperStructure1: "Kraft mặt",
        paperStructure2: "Sóng giữa",
        paperStructure3: "Không hiện",
      }),
    );
    render(
      <EditorHarness
        surface="view"
        initialRows={[
          {
            ...summaryReadyBm02Row(1),
            layerCount: "2",
            paperStructureNote: "chuỗi một ô",
            burstWithDriverNote: "12.5",
            compressionStrengthNote: "4000",
            productWeightG: "12150",
          },
        ]}
      />,
    );
    await toggleLineExpand(user, true);
    await waitFor(() => {
      expect(screen.getByRole("columnheader", { name: "Kết cấu giấy" })).toHaveAttribute("colspan", "2");
    });
    expect(screen.getByText("Kraft mặt")).toBeInTheDocument();
    expect(screen.getByText("Sóng giữa")).toBeInTheDocument();
    expect(screen.getByText("12.5 (kgf/cm²)")).toBeInTheDocument();
    expect(screen.getByText("4000 (kgf)")).toBeInTheDocument();
    expect(screen.getByText("12150 (g)")).toBeInTheDocument();
    expect(screen.queryByText("Không hiện")).not.toBeInTheDocument();
    expect(screen.queryByText("chuỗi một ô")).not.toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Bục" })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Nén" })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Trọng lượng" })).toBeInTheDocument();
  });

  it("view: layerCount lỗi hiện NA và chỉ giữ header Kết cấu giấy", async () => {
    const user = userEvent.setup();
    render(
      <EditorHarness
        surface="view"
        initialRows={[{ ...summaryReadyBm02Row(1), layerCount: "1" }]}
      />,
    );
    expect(screen.getByText("NA")).toBeInTheDocument();
    await toggleLineExpand(user, true);
    await waitFor(() => {
      expect(screen.queryByRole("columnheader", { name: "Bục" })).not.toBeInTheDocument();
    });
    expect(screen.getByRole("columnheader", { name: "Kết cấu giấy" })).toBeInTheDocument();
    expect(screen.queryByRole("columnheader", { name: "Nén" })).not.toBeInTheDocument();
    expect(screen.queryByRole("columnheader", { name: "Trọng lượng" })).not.toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Kết cấu giấy" })).not.toHaveAttribute("colspan", "2");
  });

  it("draft: Kết cấu giấy gộp đúng số cột theo số lớp và vẫn lưu một chuỗi", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(
      <EditorHarness
        surface="draft"
        onChangeSpy={onChange}
        initialRows={[{ ...validBm02Row(1), layerCount: "2", paperStructureNote: "Kraft\nMedium\nẩn" }]}
      />,
    );
    await toggleLineExpand(user, true);
    const header = screen.getByRole("columnheader", { name: /^Kết cấu giấy/ });
    expect(header).toHaveAttribute("colspan", "2");
    expect(header).toHaveTextContent("Kết cấu giấy");
    expect(screen.getByRole("textbox", { name: "Kết cấu giấy 1" })).toHaveValue("Kraft");
    expect(screen.getByRole("textbox", { name: "Kết cấu giấy 2" })).toHaveValue("Medium");
    expect(screen.queryByRole("textbox", { name: "Kết cấu giấy 3" })).not.toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: /^Bục/ })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: /^Nén/ })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: /^Trọng lượng/ })).toBeInTheDocument();

    await user.clear(screen.getByRole("textbox", { name: "Kết cấu giấy 2" }));
    await user.type(screen.getByRole("textbox", { name: "Kết cấu giấy 2" }), "Sóng");
    await waitFor(() => {
      const last = onChange.mock.calls.at(-1)?.[0] as Bm02LineItemDraft[] | undefined;
      expect(last?.[0]?.paperStructureNote).toBe("Kraft\nSóng");
    });
  });

  it("draft: số lớp 5 gộp 5 cột kết cấu giấy", async () => {
    const user = userEvent.setup();
    render(
      <EditorHarness
        surface="draft"
        initialRows={[{ ...validBm02Row(1), layerCount: "5", fluteType: "BT" }]}
      />,
    );
    await toggleLineExpand(user, true);
    expect(screen.getByRole("columnheader", { name: /^Kết cấu giấy/ })).toHaveAttribute("colspan", "5");
    expect(screen.getByRole("textbox", { name: "Kết cấu giấy 5" })).toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: "Kết cấu giấy 6" })).not.toBeInTheDocument();
  });

  it("draft: expand render paperStructure1..N từ GET sales", async () => {
    const user = userEvent.setup();
    getQuotationLineItemSales.mockResolvedValue(
      mockLineItemSales(1, {
        paperStructure1: "Hộp Duplex 150 g",
        paperStructure2: "Sóng T 115 g/m²",
        paperStructure3: null,
        paperStructure4: null,
        paperStructure5: null,
        paperStructure6: null,
        paperStructure7: null,
      }),
    );
    function DraftWithSales() {
      const [rows, setRows] = useState<Bm02LineItemDraft[]>([
        { ...summaryReadyBm02Row(1), salesDetailLoaded: false, layerCount: "2", paperStructureNote: "" },
      ]);
      return (
        <Bm02LineItemsEditor
          rows={rows}
          onChange={setRows}
          quotationCode={TEST_QUOTATION_CODE}
          attachmentCycleId="cycle-test-1"
        />
      );
    }
    render(<DraftWithSales />);
    await toggleLineExpand(user, true);
    await waitFor(() => {
      expect(screen.getByRole("textbox", { name: "Kết cấu giấy 1" })).toHaveValue("Hộp Duplex 150 g");
    });
    expect(screen.getByRole("textbox", { name: "Kết cấu giấy 2" })).toHaveValue("Sóng T 115 g/m²");
    expect(screen.queryByRole("textbox", { name: "Kết cấu giấy 3" })).not.toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: /^Kết cấu giấy/ })).toHaveAttribute("colspan", "2");
  });

  it("draft: lớp 3 hiện ô trống khi paperStructure3 null và bỏ cột sau N", async () => {
    const user = userEvent.setup();
    getQuotationLineItemSales.mockResolvedValue(
      mockLineItemSales(1, {
        paperStructure1: "Mặt",
        paperStructure2: "   ",
        paperStructure3: null,
        paperStructure4: "không hiện",
      }),
    );
    function DraftThreeLayers() {
      const [rows, setRows] = useState<Bm02LineItemDraft[]>([
        { ...summaryReadyBm02Row(1), salesDetailLoaded: false, layerCount: "3", paperStructureNote: "note cũ" },
      ]);
      return (
        <Bm02LineItemsEditor
          rows={rows}
          onChange={setRows}
          quotationCode={TEST_QUOTATION_CODE}
          attachmentCycleId="cycle-test-1"
        />
      );
    }
    render(<DraftThreeLayers />);
    await toggleLineExpand(user, true);
    await waitFor(() => {
      expect(screen.getByRole("textbox", { name: "Kết cấu giấy 1" })).toHaveValue("Mặt");
    });
    expect(screen.getByRole("textbox", { name: "Kết cấu giấy 2" })).toHaveValue("");
    expect(screen.getByRole("textbox", { name: "Kết cấu giấy 3" })).toHaveValue("");
    expect(screen.queryByDisplayValue("không hiện")).not.toBeInTheDocument();
    expect(screen.queryByDisplayValue("note cũ")).not.toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: /^Kết cấu giấy/ })).toHaveAttribute("colspan", "3");
  });

  it("draft: ô thiếu Sản lượng và TC lớp phủ ngoài có viền nền lỗi, ô đủ thì không", async () => {
    const user = userEvent.setup();
    render(
      <EditorHarness
        surface="draft"
        initialRows={[
          {
            ...validBm02Row(2),
            productionVolume: "",
            outerCoating: "Phủ ngoài L2",
            outerCoatingTc: "",
          },
        ]}
      />,
    );

    const volume = screen.getByRole("textbox", { name: "Sản lượng" });
    expect(volume).toHaveAttribute("aria-invalid", "true");
    expect(volume.parentElement?.className ?? "").toContain("border-[#ef4444]");
    expect(volume.parentElement?.className ?? "").toContain("bg-[#fef2f2]");

    const quantity = screen.getByRole("textbox", { name: "Số lượng" });
    expect(quantity).not.toHaveAttribute("aria-invalid");
    expect(quantity.parentElement?.className ?? "").not.toContain("border-[#ef4444]");

    await toggleLineExpand(user, true);
    const coatingTc = screen.getByRole("textbox", { name: "TC lớp phủ ngoài" });
    expect(coatingTc).toHaveAttribute("aria-invalid", "true");
    expect(coatingTc.className).toContain("border-[#ef4444]");
    expect(coatingTc.className).toContain("bg-[#fef2f2]");
    const coating = screen.getByRole("textbox", { name: "Lớp phủ ngoài" });
    expect(coating).not.toHaveAttribute("aria-invalid");
    expect(coating.className).not.toContain("border-[#ef4444]");
  });

  it("view: bảng tóm tắt rộng tối thiểu 64rem để cột Sóng không bị cắt ở 1440px (350)", () => {
    const { container } = render(<EditorHarness surface="view" />);
    const tables = container.querySelectorAll<HTMLTableElement>(
      ".bm02-summary-head-table, .bm02-summary-body-table",
    );
    expect(tables).toHaveLength(2);
    for (const table of tables) {
      expect(table.style.minWidth).toBe("64rem");
    }
  });

  it("view: không phát sinh Maximum update depth khi render", async () => {
    const depthErrors: string[] = [];
    const errorSpy = vi.spyOn(console, "error").mockImplementation((...args) => {
      const msg = args.map(String).join(" ");
      if (/maximum update depth/i.test(msg)) depthErrors.push(msg);
    });

    render(
      <EditorHarness
        surface="view"
        initialRows={[summaryReadyBm02Row(1), summaryReadyBm02Row(2)]}
      />,
    );

    await waitFor(() => {
      expect(screen.getAllByRole("button", { name: "Mở rộng dòng" }).length).toBeGreaterThan(0);
    });

    expect(depthErrors).toHaveLength(0);
    errorSpy.mockRestore();
  });
});
describe("Bm02 bảng SKU: không còn FGCODE (062)", () => {
  beforeEach(() => {
    cleanup();
    clearQuotationLineSalesCache();
    getQuotationLineItemSales.mockReset();
  });

  it.each(["view", "draft"] as const)("%s: không có cột «Mã thùng»; sau # là Tên sản phẩm", (surface) => {
    render(<EditorHarness surface={surface} />);
    const firstRow = screen.getAllByRole("row")[0]!;
    const headers = Array.from(firstRow.querySelectorAll("th")).map((th) => th.textContent?.trim() ?? "");
    expect(headers).not.toContain("Mã thùng");
    const num = headers.indexOf("#");
    expect(num).toBeGreaterThanOrEqual(0);
    expect(headers[num + 1]).toMatch(/^Tên sản phẩm/);
    expect(screen.queryByTestId(/fgCode/)).toBeNull();
  });
});

describe("Bm02 ô số thập phân: dấu phẩy kiểu Việt (273)", () => {
  beforeEach(() => {
    cleanup();
    clearQuotationLineSalesCache();
  });

  it("draft: Bục, Nén, TC chống thấm gõ «12,5» thành «12.5»", async () => {
    const user = userEvent.setup();
    const row = {
      ...validBm02Row(1),
      moistureResistance: MOISTURE_RESISTANCE_OPTIONS[1]!,
      burstWithDriverNote: "",
      compressionStrengthNote: "",
      moistureResistanceTc: "",
    };
    render(<EditorHarness surface="draft" initialRows={[row]} />);
    await toggleLineExpand(user, true);

    for (const name of ["Bục", "Nén", "TC chống thấm"]) {
      const input = screen.getByRole("textbox", { name });
      await user.type(input, "12,5");
      expect(input).toHaveValue("12.5");
    }
  });

  it("ô QA dùng chung (InputWithInlineSuffix) gõ «12,5» thành «12.5»", async () => {
    const user = userEvent.setup();
    function Harness() {
      const [value, setValue] = useState("");
      return <InputWithInlineSuffix ariaLabel="TC chống thấm" suffix="s" value={value} onChange={setValue} />;
    }
    render(<Harness />);
    const input = screen.getByRole("textbox", { name: "TC chống thấm" });
    await user.type(input, "12,5");
    expect(input).toHaveValue("12.5");
  });
});
