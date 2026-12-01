import { NavLink } from "react-router-dom";
import { canAccessPath, mapPermittedURLs } from "../../auth/routeAccess";

export function TabRow({ tabs }: { tabs: { to: string; label: string; end?: boolean }[] }) {
  return (
    <div className="flex gap-1 overflow-x-auto border-b border-[var(--color-border)]">
      {tabs.map((tab) => (
        <NavLink
          key={tab.to}
          to={tab.to}
          end={tab.end}
          className={({ isActive }) =>
            [
              "border-b-2 px-4 py-3 text-sm whitespace-nowrap transition-colors",
              "focus-visible:outline-none focus-visible:text-[var(--color-action-primary)]",
              isActive
                ? "border-[var(--color-action-primary)] font-semibold text-[var(--color-action-primary)]"
                : "border-transparent text-[var(--color-text-muted)] hover:text-[var(--color-text-strong)]",
            ].join(" ")
          }
        >
          {tab.label}
        </NavLink>
      ))}
    </div>
  );
}

export function quoteTabs(code: string, groups: readonly string[]): { to: string; label: string; end?: boolean }[] {
  const base = `/quotations/${encodeURIComponent(code)}`;
  const permitted = mapPermittedURLs([...groups]);
  const tabs: { to: string; label: string; end?: boolean }[] = [
    { to: base, label: "Yêu cầu Sales", end: true },
    { to: `${base}/qa`, label: "Kỹ thuật (QA - R&D)" },
    { to: `${base}/consolidation`, label: "Tổng hợp" },
    { to: `${base}/accounting`, label: "Kế toán" },
    { to: `${base}/approval`, label: "Phê duyệt" },
    { to: `${base}/files`, label: "Tệp đính kèm" },
    { to: `${base}/history`, label: "Lịch sử" },
  ];
  return tabs.filter((tab) => canAccessPath(permitted, tab.to));
}

export function customerTabs(code: string): { to: string; label: string; end?: boolean }[] {
  const base = `/customers/${encodeURIComponent(code)}`;
  return [
    { to: base, label: "Thông tin", end: true },
    { to: `${base}/contacts`, label: "Người liên hệ" },
    { to: `${base}/sales`, label: "Sales liên quan" },
    { to: `${base}/quotes`, label: "Báo giá" },
    { to: `${base}/history`, label: "Lịch sử thay đổi" },
  ];
}
