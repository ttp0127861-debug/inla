import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

type FieldSalesInfoButtonProps = {
  fieldLabel: string;
  salesValue: string;
  /** Gắn thêm đơn vị vào giá trị Sales trong popover (vd. Bục/Nén). */
  valueUnitSuffix?: string;
  className?: string;
  /** `data-testid` của nút ⓘ (SIT). */
  testId?: string;
  /** Dữ liệu Sales của dòng đang tải: nút vẫn hiện nhưng chưa bấm được. */
  disabled?: boolean;
};

function customerRequestLine(fieldLabel: string, salesValue: string, valueUnitSuffix?: string): string {
  const raw = salesValue.trim();
  const value = raw ? (valueUnitSuffix ? `${raw} ${valueUnitSuffix}` : raw) : "NA";
  return `${fieldLabel} - Yêu cầu từ khách: ${value}`;
}

export function FieldSalesInfoButton({
  fieldLabel,
  salesValue,
  valueUnitSuffix,
  className = "",
  testId,
  disabled = false,
}: FieldSalesInfoButtonProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLSpanElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const [panelPos, setPanelPos] = useState<{ top: number; left: number; maxWidth: number } | null>(null);

  useLayoutEffect(() => {
    if (!open || !buttonRef.current) {
      setPanelPos(null);
      return;
    }
    const rect = buttonRef.current.getBoundingClientRect();
    const margin = 8;
    const maxWidth = Math.min(280, window.innerWidth - margin * 2);
    const left = Math.min(Math.max(margin, rect.left), window.innerWidth - maxWidth - margin);
    setPanelPos({ top: rect.bottom + 6, left, maxWidth });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      const root = rootRef.current;
      if (!root?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    const onReposition = () => {
      if (!buttonRef.current) return;
      const rect = buttonRef.current.getBoundingClientRect();
      const margin = 8;
      const maxWidth = Math.min(280, window.innerWidth - margin * 2);
      const left = Math.min(Math.max(margin, rect.left), window.innerWidth - maxWidth - margin);
      setPanelPos({ top: rect.bottom + 6, left, maxWidth });
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    window.addEventListener("resize", onReposition);
    window.addEventListener("scroll", onReposition, true);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("resize", onReposition);
      window.removeEventListener("scroll", onReposition, true);
    };
  }, [open]);

  const popoverText = customerRequestLine(fieldLabel, salesValue, valueUnitSuffix);

  const panel =
    open && !disabled && panelPos
      ? createPortal(
          <div
            id={panelId}
            role="dialog"
            className="fixed z-[500] rounded border border-[var(--color-border)] bg-white p-2.5 text-left text-xs leading-snug text-[var(--color-text-body)] shadow-lg"
            style={{ top: panelPos.top, left: panelPos.left, maxWidth: panelPos.maxWidth }}
          >
            {popoverText}
          </div>,
          document.body,
        )
      : null;

  return (
    <span ref={rootRef} className={`inline-flex shrink-0 ${className}`}>
      <button
        ref={buttonRef}
        type="button"
        className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded text-base font-bold text-[#16a34a] hover:bg-[#f0fdf4] disabled:cursor-wait disabled:opacity-50 disabled:hover:bg-transparent"
        aria-label={popoverText}
        aria-expanded={open && !disabled}
        aria-controls={open && !disabled ? panelId : undefined}
        data-testid={testId}
        disabled={disabled}
        onClick={() => setOpen((value) => !value)}
      >
        ⓘ
      </button>
      {panel}
    </span>
  );
}

/** Muted one-line Sales hint under editable fields (not view-only). */
export function FieldSalesInlineHint({ salesValue }: { salesValue: string }) {
  const text = salesValue.trim();
  if (!text) return null;
  return (
    <p className="mt-0.5 truncate text-xs text-[var(--color-text-muted)]" title={text}>
      Sales: {text}
    </p>
  );
}
