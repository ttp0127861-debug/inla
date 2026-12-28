import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { IdleSessionMonitor, LAST_ACTIVITY_KEY } from "./IdleSessionMonitor";
import { IDLE_TIMEOUT_MS, triggerIdleTimeout } from "./sessionPolicy";

vi.mock("./AuthContext", () => ({ useAuth: () => ({ status: "authenticated" }) }));
vi.mock("./sessionPolicy", () => ({ IDLE_TIMEOUT_MS: 5 * 60 * 1000, triggerIdleTimeout: vi.fn() }));

const almost = IDLE_TIMEOUT_MS - 10_000;

describe("IdleSessionMonitor", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.mocked(triggerIdleTimeout).mockClear();
    window.localStorage.clear();
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("đăng xuất khi không có hoạt động", () => {
    render(<IdleSessionMonitor />);
    vi.advanceTimersByTime(IDLE_TIMEOUT_MS - 1);
    expect(triggerIdleTimeout).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(triggerIdleTimeout).toHaveBeenCalledTimes(1);
  });

  it("không đăng xuất khi tab khác còn hoạt động", () => {
    render(<IdleSessionMonitor />);
    vi.advanceTimersByTime(almost);
    window.localStorage.setItem(LAST_ACTIVITY_KEY, String(Date.now()));
    vi.advanceTimersByTime(almost);
    expect(triggerIdleTimeout).not.toHaveBeenCalled();
    vi.advanceTimersByTime(10_000);
    expect(triggerIdleTimeout).toHaveBeenCalledTimes(1);
  });

  it.each(["scroll", "wheel", "pointermove"])("%s trong phần tử con đặt lại bộ đếm và cập nhật mốc chung", (type) => {
    const { container } = render(
      <>
        <IdleSessionMonitor />
        <main />
      </>,
    );
    vi.advanceTimersByTime(almost);
    // scroll của phần tử không nổi bọt.
    container.querySelector("main")!.dispatchEvent(new Event(type, { bubbles: type !== "scroll" }));
    expect(window.localStorage.getItem(LAST_ACTIVITY_KEY)).toBe(String(Date.now()));
    vi.advanceTimersByTime(almost);
    expect(triggerIdleTimeout).not.toHaveBeenCalled();
  });
});
