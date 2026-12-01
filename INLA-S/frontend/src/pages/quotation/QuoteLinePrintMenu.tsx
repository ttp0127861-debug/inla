import { useEffect, useId, useRef, useState } from "react";

type QuoteLinePrintMenuProps = {
  lineNumber: number;
  onPrintQa: (lineNumber: number) => void;
  onPrintRnd: (lineNumber: number) => void;
};

export function QuoteLinePrintMenu({ lineNumber, onPrintQa, onPrintRnd }: QuoteLinePrintMenuProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLSpanElement>(null);
  const menuId = useId();

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <span ref={rootRef} className="relative inline-flex print-hide">
      <button
        type="button"
        className="inline-flex h-8 cursor-pointer items-center gap-1 rounded border border-[var(--color-border)] bg-white px-2 text-xs font-semibold text-[var(--color-text-strong)] hover:bg-[#f9fafb]"
        aria-expanded={open}
        aria-haspopup="menu"
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen((value) => !value)}
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" className="h-4 w-4" aria-hidden>
          <path d="M6 9V4h12v5" strokeLinejoin="round" />
          <path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" />
          <path d="M6 14h12v6H6z" />
        </svg>
        In
      </button>
      {open ? (
        <span
          id={menuId}
          role="menu"
          className="absolute right-0 top-full z-[300] mt-1 min-w-[11rem] rounded border border-[var(--color-border)] bg-white py-1 shadow-lg"
        >
          <button
            type="button"
            role="menuitem"
            className="block w-full cursor-pointer px-3 py-2 text-left text-xs font-medium text-[var(--color-text-body)] hover:bg-[#f3f4f6]"
            onClick={() => {
              setOpen(false);
              onPrintQa(lineNumber);
            }}
          >
            In form QA
          </button>
          <button
            type="button"
            role="menuitem"
            className="block w-full cursor-pointer px-3 py-2 text-left text-xs font-medium text-[var(--color-text-body)] hover:bg-[#f3f4f6]"
            onClick={() => {
              setOpen(false);
              onPrintRnd(lineNumber);
            }}
          >
            In form R&D
          </button>
        </span>
      ) : null}
    </span>
  );
}