export type ToastTone = "default" | "error";

export type ToastItem = {
  id: string;
  message: string;
  tone: ToastTone;
};

type ToastListener = (item: ToastItem) => void;

const listeners = new Set<ToastListener>();

const AUTO_DISMISS_MS = 4500;

function nextToastId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `toast-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export function showToast(message: string, tone: ToastTone = "default"): void {
  const item: ToastItem = { id: nextToastId(), message: message.trim(), tone };
  if (!item.message) return;
  listeners.forEach((listener) => listener(item));
}

export function subscribeToasts(listener: ToastListener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export { AUTO_DISMISS_MS };