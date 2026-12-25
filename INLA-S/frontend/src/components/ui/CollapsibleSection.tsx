import type { ReactNode } from "react";

export function CollapseChevron({ open }: { open: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      className={`h-4 w-4 transition-transform ${open ? "rotate-180" : ""}`}
      aria-hidden
    >
      <path d="M6 9l6 6 6-6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function CollapsibleSection({
  title,
  open,
  onToggle,
  children,
  trailing,
}: {
  title: string;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
  trailing?: ReactNode;
}) {
  return (
    <fieldset
      className={`min-w-0 max-w-full [min-inline-size:0] rounded-[var(--radius-md)] border border-[var(--color-border)] px-3 ${open ? "pb-[var(--form-fieldset-padding-y)] pt-1" : "pb-1 pt-1"}`}
    >
      <legend className="flex w-full items-center justify-between gap-2 px-1 text-sm font-semibold text-[var(--color-text-strong)]">
        <button type="button" className="inline-flex cursor-pointer items-center gap-1.5" onClick={onToggle} aria-expanded={open}>
          {title}
          <CollapseChevron open={open} />
        </button>
        {trailing}
      </legend>
      {open ? (
        <div className="mt-[var(--form-stack-gap)] min-w-0 max-w-full">{children}</div>
      ) : null}
    </fieldset>
  );
}

export function CircleIconButton({
  label,
  variant,
  onClick,
  disabled,
  size = "default",
  testId,
}: {
  label: string;
  testId?: string;
  variant: "add" | "remove";
  onClick: () => void;
  disabled?: boolean;
  size?: "default" | "inField";
}) {
  const tone =
    variant === "add"
      ? "text-[var(--color-action-primary)] hover:bg-[var(--color-action-soft)] focus-visible:bg-[var(--color-action-soft)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-action-primary)]/35"
      : "text-[var(--color-semantic-error)] hover:bg-[#fef2f2] focus-visible:bg-[#fef2f2] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-semantic-error)]/35";
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      data-testid={testId}
      disabled={disabled}
      onClick={onClick}
      className={`grid shrink-0 place-items-center rounded-[var(--radius-sm)] font-semibold leading-none transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
        size === "inField" ? "h-8 w-8 text-base" : "h-9 w-9 text-lg"
      } ${tone}`}
    >
      {variant === "add" ? "+" : "−"}
    </button>
  );
}
