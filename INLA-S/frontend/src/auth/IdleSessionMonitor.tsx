import { useEffect } from "react";
import { useAuth } from "./AuthContext";
import { IDLE_TIMEOUT_MS, triggerIdleTimeout } from "./sessionPolicy";

/** Mốc hoạt động cuối, dùng chung giữa các tab (token cũng dùng chung). */
export const LAST_ACTIVITY_KEY = "inla.lastActivityAt";

const ACTIVITY_THROTTLE_MS = 1000;

const activityEvents = ["mousedown", "keydown", "scroll", "wheel", "pointermove", "touchstart", "click"] as const;
/** capture: `scroll` của phần tử con (vd. `<main>`) không nổi bọt lên `window`. */
const listenerOptions = { capture: true, passive: true } as const;

function readSharedActivity(): number {
  try {
    return Number(window.localStorage.getItem(LAST_ACTIVITY_KEY)) || 0;
  } catch {
    return 0;
  }
}

function writeSharedActivity(at: number): void {
  try {
    window.localStorage.setItem(LAST_ACTIVITY_KEY, String(at));
  } catch {
    /* Storage bị chặn: chỉ còn tính hoạt động của tab này */
  }
}

export function IdleSessionMonitor() {
  const { status } = useAuth();

  useEffect(() => {
    if (status !== "authenticated") return;

    let lastActivityAt = Date.now();
    writeSharedActivity(lastActivityAt);

    let timer: number;
    const check = () => {
      const remaining = Math.max(lastActivityAt, readSharedActivity()) + IDLE_TIMEOUT_MS - Date.now();
      if (remaining > 0) {
        timer = window.setTimeout(check, remaining);
        return;
      }
      void triggerIdleTimeout();
    };
    timer = window.setTimeout(check, IDLE_TIMEOUT_MS);

    const bump = () => {
      const now = Date.now();
      if (now - lastActivityAt < ACTIVITY_THROTTLE_MS) return;
      lastActivityAt = now;
      writeSharedActivity(now);
      // Hẹn lại để phiên đã hết hạn một lần vẫn được đếm tiếp khi có hoạt động mới.
      window.clearTimeout(timer);
      timer = window.setTimeout(check, IDLE_TIMEOUT_MS);
    };

    for (const event of activityEvents) {
      window.addEventListener(event, bump, listenerOptions);
    }

    return () => {
      window.clearTimeout(timer);
      for (const event of activityEvents) {
        window.removeEventListener(event, bump, listenerOptions);
      }
    };
  }, [status]);

  return null;
}
