import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { QuoteLinePrintMenu } from "./QuoteLinePrintMenu";
import { printMenuPosition } from "./printMenuPosition";

function renderInClippedTable() {
  const onPrintQa = vi.fn();
  const onPrintRnd = vi.fn();
  // Như bảng SKU thật: khung cuộn `overflow` cắt mọi thứ con tràn ra ngoài.
  const view = render(
    <div data-testid="scroll-box" style={{ overflow: "hidden", height: 40 }}>
      <table>
        <tbody>
          <tr>
            <td>
              <QuoteLinePrintMenu lineNumber={2} onPrintQa={onPrintQa} onPrintRnd={onPrintRnd} />
            </td>
          </tr>
        </tbody>
      </table>
    </div>,
  );
  return { ...view, onPrintQa, onPrintRnd };
}

describe("Menu In của dòng SKU không bị bảng che", () => {
  afterEach(cleanup);

  it("menu render ra document.body (ngoài khung cuộn của bảng), position fixed, nổi trên hàng SKU dính", () => {
    renderInClippedTable();
    fireEvent.click(screen.getByRole("button", { name: "In" }));
    const menu = screen.getByRole("menu");
    expect(screen.getByTestId("scroll-box").contains(menu)).toBe(false);
    expect(menu.parentElement).toBe(document.body);
    expect(menu.className).toMatch(/\bfixed\b/);
    expect(menu.className).toMatch(/z-\[500\]/);
  });

  it("bấm mục trong menu gọi in đúng dòng rồi đóng menu (click trong menu không bị coi là click ra ngoài)", () => {
    const { onPrintQa, onPrintRnd } = renderInClippedTable();
    fireEvent.click(screen.getByRole("button", { name: "In" }));
    const item = screen.getByRole("menuitem", { name: "In form R&D" });
    fireEvent.pointerDown(item);
    fireEvent.click(item);
    expect(onPrintRnd).toHaveBeenCalledWith(2);
    expect(onPrintQa).not.toHaveBeenCalled();
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("click ra ngoài hoặc Esc thì đóng menu", () => {
    renderInClippedTable();
    fireEvent.click(screen.getByRole("button", { name: "In" }));
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole("menu")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "In" }));
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("menu")).toBeNull();
  });
});

describe("printMenuPosition", () => {
  const viewport = { width: 1000, height: 800 };

  it("đủ chỗ phía dưới → mở xuống, canh phải theo nút", () => {
    expect(printMenuPosition({ top: 100, bottom: 132, right: 900 }, 88, viewport)).toEqual({ top: 136, right: 100 });
  });

  it("nút sát đáy cửa sổ → mở lên trên nút", () => {
    expect(printMenuPosition({ top: 740, bottom: 772, right: 900 }, 88, viewport)).toEqual({ top: 740 - 4 - 88, right: 100 });
  });

  it("trên và dưới đều không đủ chỗ → vẫn mở xuống; nút sát mép phải → giữ lề 8px", () => {
    expect(printMenuPosition({ top: 20, bottom: 52, right: 1000 }, 900, viewport)).toEqual({ top: 56, right: 8 });
  });
});
