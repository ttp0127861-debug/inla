import type { Ref } from "react";
import { Link } from "react-router-dom";
import { useSignOutAction } from "../../auth/AuthContext";
import { roleDisplayLabel } from "../../lib/roleLabels";

type HeaderProps = {
  crumb: string;
  role: string;
  name: string;
  initials: string;
  onMenuClick?: () => void;
  navOpen?: boolean;
  menuButtonRef?: Ref<HTMLButtonElement>;
};

export function Header({ crumb, role, name, initials, onMenuClick, navOpen = false, menuButtonRef }: HeaderProps) {
  const signOut = useSignOutAction();

  return (
    <header className="flex h-[var(--header-height)] items-center justify-between border-b-[0.84px] border-[var(--color-border)] bg-white px-4 md:px-6">
      <button
        ref={menuButtonRef}
        type="button"
        aria-label="Mở menu"
        aria-expanded={navOpen}
        aria-controls="app-nav-drawer"
        onClick={onMenuClick}
        className="mr-2 inline-flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-[var(--radius-md)] text-xl text-[var(--color-brand-primary)] hover:bg-[var(--color-text-button-hover)] focus-visible:shadow-[0_0_0_3px_rgba(99,53,23,0.25)] focus-visible:outline-none md:hidden"
      >
        <span aria-hidden>☰</span>
      </button>
      <p className="min-w-0 flex-1 truncate text-sm leading-5 text-[var(--color-text-muted)]">
        <span className="hidden md:inline">Hệ thống quản lý báo giá thùng carton INLA-S / </span>
        {crumb}
      </p>
      <div className="ml-2 flex shrink-0 items-center gap-2 md:gap-4">
        <span className="hidden h-6 items-center sm:inline-flex rounded-[4px] bg-[#f5ebe6] px-2 text-xs leading-4 font-semibold tracking-[0.36px] text-[var(--color-brand-primary)]">
          {roleDisplayLabel(role)}
        </span>
        <Link to="/profile" className="flex shrink-0 items-center gap-2 rounded-[var(--radius-md)] p-1 hover:bg-[var(--color-text-button-hover)] focus-visible:bg-[var(--color-text-button-focus)] focus-visible:outline-none">
          <span className="grid size-9 place-items-center rounded-full bg-[var(--color-avatar)] text-xs leading-[18px] font-bold text-[var(--color-brand-primary)]">
            {initials}
          </span>
          <span className="text-sm leading-5 font-semibold whitespace-nowrap text-[var(--color-text-strong)] hidden max-w-40 truncate sm:inline">{name}</span>
          <img src="/icons/chevron.svg" alt="" width={18} height={18} />
        </Link>
        <button
          type="button"
          onClick={signOut}
          className="inline-flex h-9 shrink-0 cursor-pointer items-center gap-2 rounded-[8px] border-[0.84px] border-[var(--color-border)] bg-white px-3 text-sm leading-5 font-medium whitespace-nowrap text-[var(--color-brand-primary)] transition-colors hover:bg-[var(--color-secondary-hover)] focus-visible:bg-white focus-visible:shadow-[0px_0px_0px_3px_rgba(99,53,23,0.25)] focus-visible:outline-none active:bg-[var(--color-secondary-hover)] disabled:cursor-not-allowed disabled:bg-white disabled:opacity-50 disabled:shadow-none disabled:hover:bg-white disabled:active:bg-white"
        >
          <img src="/icons/logout.svg" alt="" width={18} height={18} />
          Đăng xuất
        </button>
      </div>
    </header>
  );
}
