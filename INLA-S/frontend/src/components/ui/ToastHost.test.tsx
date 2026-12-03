import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ToastHost } from "./ToastHost";
import { AUTO_DISMISS_MS, showToast } from "./toast";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("ToastHost", () => {
  it("toast thường tự tắt", () => {
    vi.useFakeTimers();
    render(<ToastHost />);
    act(() => showToast("xin chào"));
    expect(screen.getByText("xin chào")).toBeTruthy();
    act(() => void vi.advanceTimersByTime(AUTO_DISMISS_MS + 10));
    expect(screen.queryByText("xin chào")).toBeNull();
  });

  it("toast có action hiện nút, bấm gọi onClick, không tự tắt", () => {
    vi.useFakeTimers();
    const onClick = vi.fn();
    render(<ToastHost />);
    act(() => showToast("lỗi", "error", { label: "Thử lại", onClick }));
    act(() => void vi.advanceTimersByTime(AUTO_DISMISS_MS * 3));
    expect(screen.getByText("lỗi")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Thử lại" }));
    expect(onClick).toHaveBeenCalledTimes(1);
  });
});
