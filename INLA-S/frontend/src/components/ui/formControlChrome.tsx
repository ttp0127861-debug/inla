import type { ReactNode } from "react";

const hoverLabelTooltipBaseClass =
  "pointer-events-none absolute left-0 z-[200] whitespace-nowrap rounded bg-[#111827] px-2 py-1 text-xs font-medium text-white opacity-0 shadow transition-opacity group-hover/field:opacity-100 group-focus-within/field:opacity-100";

export function HoverLabelTooltip({
  label,
  placement = "above",
}: {
  label: string;
  placement?: "above" | "below";
}) {
  const positionClass =
    placement === "below" ? "top-full mt-1" : "bottom-full mb-1";
  return (
    <span role="tooltip" className={`${hoverLabelTooltipBaseClass} ${positionClass}`}>
      {label}
    </span>
  );
}

export function ControlWithHoverLabel({
  label,
  children,
  className = "",
  stretch = false,
  labelPlacement = "above",
}: {
  label: string;
  children: ReactNode;
  className?: string;
  stretch?: boolean;
  /** Dùng `below` trong vùng bị cắt overflow (vd. BM02 detail sát summary). */
  labelPlacement?: "above" | "below";
}) {
  return (
    <span
      className={`group/field relative min-w-0 flex-1 ${stretch ? "flex h-full min-h-0" : "block"} ${className}`}
    >
      <HoverLabelTooltip label={label} placement={labelPlacement} />
      {children}
    </span>
  );
}

export function PrintOnlyFieldLabel({ label }: { label: string }) {
  return <span className="print-only text-xs leading-4 font-semibold text-[var(--color-text-body)]">{label}</span>;
}
