import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { MENU_HEIGHT_GUESS, printMenuPosition, type MenuPos } from "./printMenuPosition";

type QuoteLinePrintMenuProps = {
  lineNumber: number;
  onPrintQa: (lineNumber: number) => void;
  onPrintRnd: (lineNumber: number) => void;
};

export function QuoteLinePrintMenu({ lineNumber, onPrintQa, onPrintRnd }: QuoteLinePrintMenuProps) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<MenuPos | null>(null);
  const rootRef = useRef<HTMLSpanElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuId = useId();

  const place = useCallback(() => {
    const button = buttonRef.current;
    if (!button) return;
    const height = menuRef.current?.offsetHeight || MENU_HEIGHT_GUESS;
    setPos(printMenuPosition(button.getBoundingClientRect(), height, { width: window.innerWidth, height: window.innerHeight }));
  }, []);

  useLayoutEffect(() => {
    if (!open) {
      setPos(null);
      return;
    }
    place();
  }, [open, place]);

  // Đo lại khi menu đã có chiều cao thật (lần đầu dùng chiều cao ước lượng).
  useLayoutEffect(() => {
    if (open && pos && menuRef.current && menuRef.current.offsetHeight !== MENU_HEIGHT_GUESS) place();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, pos === null]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (rootRef.current?.contains(target) || menuRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [open, place]);

  const itemClass =
    "block w-full cursor-pointer px-3 py-2 text-left text-xs font-medium text-[var(--color-text-body)] hover:bg-[#f3f4f6]";

  const menu =
    open && pos
      ? createPortal(
          <div
            ref={menuRef}
            id={menuId}
            role="menu"
            data-testid={`qa-print-menu-${lineNumber}`}
            className="print-hide fixed z-[500] min-w-[11rem] rounded border border-[var(--color-border)] bg-white py-1 shadow-lg"
            style={{ top: pos.top, right: pos.right }}
          >
            <button
              type="button"
              role="menuitem"
              className={itemClass}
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
              className={itemClass}
              onClick={() => {
                setOpen(false);
                onPrintRnd(lineNumber);
              }}
            >
              In form R&D
            </button>
          </div>,
          document.body,
        )
      : null;

  return (
    <span ref={rootRef} className="relative inline-flex print-hide">
      <button
        ref={buttonRef}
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
      {menu}
    </span>
  );
}
