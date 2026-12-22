export type ToastTone = "default" | "error";

export type ToastAction = {
  label: string;
  onClick: () => void;
  /** Bấm xong toast vẫn ở lại. */
  keepOpen?: boolean;
};

/** «Đóng» phải xác nhận vì sẽ bỏ dữ liệu chưa lưu. */
export type ToastDiscard = { confirmMessage: string; onConfirm: () => void };

export type ToastItem = {
  id: string;
  message: string;
  tone: ToastTone;
  /** Toast có action không tự tắt. */
  actions?: ToastAction[];
  discard?: ToastDiscard;
};

type ToastListener = (item: ToastItem) => void;

const listeners = new Set<ToastListener>();
const dismissListeners = new Set<(id: string) => void>();

const AUTO_DISMISS_MS = 4500;

function nextToastId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `toast-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export function showToast(
  message: string,
  tone: ToastTone = "default",
  action?: ToastAction | ToastAction[],
  discard?: ToastDiscard,
): string {
  const actions = action ? (Array.isArray(action) ? action : [action]) : [];
  const item: ToastItem = { id: nextToastId(), message: message.trim(), tone, ...(actions.length ? { actions } : {}), ...(discard ? { discard } : {}) };
  if (!item.message) return item.id;
  listeners.forEach((listener) => listener(item));
  return item.id;
}

export function dismissToast(id: string): void {
  dismissListeners.forEach((listener) => listener(id));
}

export function subscribeToastDismissals(listener: (id: string) => void): () => void {
  dismissListeners.add(listener);
  return () => dismissListeners.delete(listener);
}

export function subscribeToasts(listener: ToastListener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export { AUTO_DISMISS_MS };