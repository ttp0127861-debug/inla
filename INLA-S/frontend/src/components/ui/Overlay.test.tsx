import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it } from "vitest";
import { Drawer, Modal } from "./Modal";
import { Overlay } from "./Overlay";

/** Khung giống thật: nội dung trang nằm trong stacking context `z-0` (AppShell, QuotationLayout). */
const inPage = (node: React.ReactNode) =>
  render(
    <MemoryRouter>
      <div className="relative z-0 isolate" data-testid="page">
        {node}
      </div>
    </MemoryRouter>,
  );

describe("Overlay", () => {
  afterEach(cleanup);

  it.each([
    ["Overlay", <Overlay key="o">nội dung hộp</Overlay>],
    ["Modal", <Modal key="m" title="T" closeTo="/">nội dung hộp</Modal>],
    ["Drawer", <Drawer key="d" title="T" closeTo="/">nội dung hộp</Drawer>],
  ])("%s vẽ ra ngoài khung trang, ngay dưới body", (_, node) => {
    inPage(node);
    const content = screen.getByText("nội dung hộp");
    expect(screen.getByTestId("page").contains(content)).toBe(false);
    const overlay = content.closest(".fixed");
    expect(overlay?.parentElement).toBe(document.body);
    expect(overlay?.className).toContain("z-[1200]");
  });

  it("gỡ khỏi body khi đóng", () => {
    const view = inPage(<Overlay testId="ov">x</Overlay>);
    expect(screen.getByTestId("ov")).toBeTruthy();
    view.unmount();
    expect(screen.queryByTestId("ov")).toBeNull();
  });
});
