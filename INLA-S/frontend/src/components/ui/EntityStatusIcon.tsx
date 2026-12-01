import type { ContactEntityStatus, CustomerEntityStatus } from "../../api/customers";
import { HoverTooltip } from "./HoverTooltip";

type CustomerOrContactStatus = CustomerEntityStatus | ContactEntityStatus;
type SalesStyleStatus = "active" | "inactive";

function isActiveStatus(status: CustomerOrContactStatus | SalesStyleStatus): boolean {
  if (typeof status === "number") return status === 1;
  return status === "active";
}

function labelFor(status: CustomerOrContactStatus | SalesStyleStatus, variant: "customer" | "contact"): string {
  const active = isActiveStatus(status);
  if (variant === "contact") return active ? "đang dùng" : "ngưng dùng";
  return active ? "Hoạt động" : "Ngừng hoạt động";
}

function Glyph({ active }: { active: boolean }) {
  const className = `h-5 w-5 ${active ? "text-[#047857]" : "text-[#b91c1c]"}`;
  if (active) {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className} aria-hidden>
        <circle cx="12" cy="12" r="9" />
        <path d="M8.5 12.5 11 15l4.5-5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className} aria-hidden>
      <rect x="5" y="11" width="14" height="10" rx="2" />
      <path d="M8 11V8a4 4 0 0 1 8 0v3" strokeLinecap="round" />
    </svg>
  );
}

export function EntityStatusIcon({
  status,
  variant = "customer",
}: {
  status: CustomerOrContactStatus | SalesStyleStatus;
  variant?: "customer" | "contact";
}) {
  const label = labelFor(status, variant);
  const active = isActiveStatus(status);

  return (
    <HoverTooltip title={label} lines={[label]}>
      <span
        tabIndex={0}
        role="img"
        aria-label={label}
        title={label}
        className="inline-flex h-8 w-8 items-center justify-center rounded-[4px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-action-primary)] focus-visible:ring-offset-1"
      >
        <Glyph active={active} />
      </span>
    </HoverTooltip>
  );
}