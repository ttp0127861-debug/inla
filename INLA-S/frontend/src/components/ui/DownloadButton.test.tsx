import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DownloadButton } from "./DownloadButton";

describe("DownloadButton", () => {
  afterEach(cleanup);

  it("chỉ có icon, tên truy cập «Tải xuống», bấm gọi onClick", () => {
    const onClick = vi.fn();
    render(<DownloadButton onClick={onClick} />);
    const button = screen.getByRole("button", { name: "Tải xuống" });
    expect(button.textContent).toBe("");
    expect(button.querySelector("svg")).not.toBeNull();
    fireEvent.click(button);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["đang tải", { onClick: () => {}, busy: true }],
    ["bị khóa", { onClick: () => {}, disabled: true }],
    ["không có onClick", {}],
  ])("%s: nút khóa", (_, props) => {
    render(<DownloadButton {...props} />);
    expect((screen.getByRole("button") as HTMLButtonElement).disabled).toBe(true);
  });

  it("đang tải: spinner thay icon", () => {
    render(<DownloadButton onClick={() => {}} busy />);
    expect(screen.getByRole("button").getAttribute("aria-busy")).toBe("true");
    expect(screen.getByRole("button").querySelector(".ui-spin")).not.toBeNull();
  });
});
