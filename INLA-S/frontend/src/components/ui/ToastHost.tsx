import { useEffect, useState } from "react";
import { AUTO_DISMISS_MS, subscribeToasts, type ToastItem } from "./toast";

function ToastCard({ item, onDismiss }: { item: ToastItem; onDismiss: () => void }) {
  const isError = item.tone === "error";
  return (
    <div
      role="status"
      aria-live="polite"
      className={`w-[min(320px,calc(100vw-3rem))] rounded-[var(--radius-md)] px-4 py-3 text-sm text-white shadow-[var(--shadow-lg)] ${
        isError ? "border border-[#fca5a5] bg-[#7f1d1d]" : "bg-[var(--color-text-strong)]"
      }`}
    >
      <p className="leading-snug">{item.message}</p>
      <div className="mt-2 flex flex-wrap gap-3">
        {item.actions?.map((action) => (
          <button
            key={action.label}
            type="button"
            className="cursor-pointer text-xs font-semibold text-white underline"
            onClick={() => {
              action.onClick();
              onDismiss();
            }}
          >
            {action.label}
          </button>
        ))}
        <button
          type="button"
          className="cursor-pointer text-xs font-semibold text-[#fecaca] hover:underline"
          onClick={onDismiss}
        >
          Đóng
        </button>
      </div>
    </div>
  );
}

export function ToastHost() {
  const [items, setItems] = useState<ToastItem[]>([]);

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