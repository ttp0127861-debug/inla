import { useEffect, useRef, useState } from "react";
import { Outlet, useLocation } from "react-router-dom";
import { useAuth } from "../../auth/AuthContext";
import { Header } from "./Header";
import { Sidebar } from "./Sidebar";

function crumbFor(path: string): string {
  if (path.startsWith("/admin")) return "Quản trị";
  if (path.startsWith("/reports")) return "Báo cáo";
  if (path.startsWith("/customers")) return "Khách hàng";
  if (path.startsWith("/tasks")) return "Công việc";
  if (path.startsWith("/quotations")) return "Báo giá";
  return "Tổng quan";
}

export function AppShell() {
  const { pathname } = useLocation();
  const { user } = useAuth();
  const role = user?.role || "";
  const [navOpen, setNavOpen] = useState(false);
  const [pathBefore, setPathBefore] = useState(pathname);
  const menuRef = useRef<HTMLButtonElement>(null);
  const drawerRef = useRef<HTMLDivElement>(null);

  // Đổi route → đóng drawer.
  if (pathBefore !== pathname) {
    setPathBefore(pathname);
    setNavOpen(false);
  }

  useEffect(() => {
    if (!navOpen) return;
    const btn = menuRef.current;
    drawerRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setNavOpen(false);
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      btn?.focus();
    };
  }, [navOpen]);

  return (
    <div className="flex h-screen min-h-0 overflow-hidden bg-[var(--color-surface-background)]">
      <div className="print-hide relative z-20 hidden shrink-0 md:block">
        <Sidebar />
      </div>
      {navOpen ? (
        <div className="print-hide fixed inset-0 z-[1200] md:hidden">
          <div
            data-testid="nav-scrim"
            className="absolute inset-0 bg-[var(--color-scrim-drawer)]"
            onClick={() => setNavOpen(false)}
          />
          <div
            id="app-nav-drawer"
            ref={drawerRef}
            role="dialog"
            aria-modal="true"
            aria-label="Menu"
            tabIndex={-1}
            className="absolute inset-y-0 left-0 outline-none"
          >
            <Sidebar onNavigate={() => setNavOpen(false)} />
          </div>
        </div>
      ) : null}
      <div className="relative z-0 flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
        <div className="print-hide relative z-[220] shrink-0 bg-white">
          <Header onMenuClick={() => setNavOpen(true)} navOpen={navOpen} menuButtonRef={menuRef} crumb={crumbFor(pathname)} role={role} name={user?.name ?? ""} initials={user?.initials ?? ""} />
        </div>
        <main className="relative min-h-0 min-w-0 flex-1 overflow-x-clip overflow-y-auto px-4 py-6 pb-6 md:px-8 md:py-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}