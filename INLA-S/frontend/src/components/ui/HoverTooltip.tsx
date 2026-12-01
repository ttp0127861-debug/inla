import type { ReactNode } from "react";

type HoverTooltipProps = {
  /** Plain-text fallback for native tooltip */
  title: string;
  /** Tooltip body; use lines for multi-line */
  lines?: string[];
  tone?: "default" | "error";
  /** Mở rộng trigger bọc hết ô cha (vd. ô chevron BM02). */
  fill?: boolean;
  /** Tránh bị header sticky/table cắt — ưu tiên `below` / `right` trong bảng. */
  placement?: "above" | "below" | "right";
  children: ReactNode;
};

export function HoverTooltip({
  title,
  lines,
  tone = "default",
  fill = false,
  placement = "above",
  children,
}: HoverTooltipProps) {
  const body = lines?.filter(Boolean) ?? [title];
  const tooltipShell =
    tone === "error"
      ? "border border-[#fecaca] bg-white text-[var(--color-semantic-error)]"
      : "bg-[#111827] text-white";
  const lineMuted = tone === "error" ? "text-[var(--color-semantic-error)]" : "text-[#e5e7eb]";
  const positionClass =
    placement === "below"
      ? "top-full left-1/2 mt-1.5 -translate-x-1/2"
      : placement === "right"
        ? "left-full top-1/2 ml-2 -translate-y-1/2"
        : "bottom-full left-1/2 mb-1.5 -translate-x-1/2";
  const zClass = tone === "error" ? "z-[250]" : "z-[200]";
  const wrapClass = fill
    ? "group/tooltip relative flex min-h-full w-full min-w-0"
    : "group/tooltip relative inline-flex";

  return (
    <span className={wrapClass}>
      {children}
      <span
        role="tooltip"
        className={`pointer-events-none absolute ${positionClass} ${zClass} max-w-[min(16rem,calc(100vw-2rem))] rounded px-2 py-1 text-left text-xs leading-snug opacity-0 shadow transition-opacity group-hover/tooltip:opacity-100 group-focus-within/tooltip:opacity-100 group-active/tooltip:opacity-100 ${tooltipShell}`}
      >
        {body.map((line, index) => (
          <span
            key={line}
            className={
              index > 0
                ? `mt-0.5 block text-[11px] ${lineMuted}`
                : `block font-medium ${tone === "error" ? "whitespace-normal" : "whitespace-nowrap"}`
            }
          >
            {line}
          </span>
        ))}
      </span>
    </span>
  );
}
