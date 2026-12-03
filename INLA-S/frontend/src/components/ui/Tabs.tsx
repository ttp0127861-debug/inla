import { NavLink } from "react-router-dom";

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

