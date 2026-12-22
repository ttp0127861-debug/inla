import { useEffect, useState } from "react";
import { AUTO_DISMISS_MS, subscribeToastDismissals, subscribeToasts, type ToastItem } from "./toast";

function ToastCard({ item, onDismiss }: { item: ToastItem; onDismiss: () => void }) {
  const isError = item.tone === "error";
  const [confirming, setConfirming] = useState(false);
  return (
    <div
      role="status"
      aria-live="polite"
      className={`w-[min(320px,calc(100vw-3rem))] rounded-[var(--radius-md)] px-4 py-3 text-sm text-white shadow-[var(--shadow-lg)] ${
        isError ? "border border-[#fca5a5] bg-[#7f1d1d]" : "bg-[var(--color-text-strong)]"
      }`}
    >
      <p className="leading-snug">{item.message}</p>
      {confirming && item.discard ? (
        <div className="mt-2">
          <p className="text-xs font-semibold leading-snug">{item.discard.confirmMessage}</p>
          <div className="mt-2 flex flex-wrap gap-3">
            <button
              type="button"
              className="cursor-pointer text-xs font-semibold text-[#fecaca] underline"
              onClick={() => {
                item.discard?.onConfirm();
                onDismiss();
              }}
            >
              Bỏ dữ liệu
            </button>
            <button
              type="button"
              className="cursor-pointer text-xs font-semibold text-white underline"
              onClick={() => setConfirming(false)}
            >
              Giữ lại
            </button>
          </div>
        </div>
      ) : (
      <div className="mt-2 flex flex-wrap gap-3">
        {item.actions?.map((action) => (
          <button
            key={action.label}
            type="button"
            className="cursor-pointer text-xs font-semibold text-white underline"
            onClick={() => {
              action.onClick();
              if (!action.keepOpen) onDismiss();
            }}
          >
            {action.label}
          </button>
        ))}
        <button
          type="button"
          className="cursor-pointer text-xs font-semibold text-[#fecaca] hover:underline"
          onClick={() => (item.discard ? setConfirming(true) : onDismiss())}
        >
          Đóng
        </button>
      </div>
      )}
    </div>
  );
}

export function ToastHost() {
  const [items, setItems] = useState<ToastItem[]>([]);

  useEffect(() => subscribeToastDismissals((id) => setItems((prev) => prev.filter((row) => row.id !== id))), []);

  useEffect(() => {
    return subscribeToasts((item) => {
      setItems((prev) => [...prev, item]);
      if (item.actions?.length) return;
      window.setTimeout(() => {
        setItems((prev) => prev.filter((row) => row.id !== item.id));
      }, AUTO_DISMISS_MS);
    });
  }, []);

  if (items.length === 0) return null;

  return (
    <div
      className="pointer-events-none fixed bottom-6 right-6 z-[200] flex flex-col items-end gap-2"
      aria-relevant="additions"
    >
      {items.map((item) => (
        <div key={item.id} className="pointer-events-auto">
          <ToastCard item={item} onDismiss={() => setItems((prev) => prev.filter((row) => row.id !== item.id))} />
        </div>
      ))}
    </div>
  );
}