import { useEffect } from "react";

const LEAVE_MESSAGE = "Có thay đổi chưa lưu. Rời trang sẽ mất dữ liệu đã nhập. Bạn vẫn muốn rời trang?";

/**
 * Cảnh báo mất dữ liệu khi `dirty`: đóng / tải lại tab (`beforeunload`) và bấm link trong app (tab, sidebar, header).
 * App dùng `BrowserRouter` (không có `useBlocker`) nên chặn ở click; `navigate()` sau Lưu / Hoàn thành không bị hỏi.
 */
export function useUnsavedChangesGuard(dirty: boolean) {
  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    const onClick = (event: MouseEvent) => {
      // Mở ở tab / cửa sổ khác thì trang hiện tại còn nguyên.
      if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>("a[href]") : null;
      if (!link || link.hasAttribute("download") || (link.target && link.target !== "_self")) return;
      const url = new URL(link.href, window.location.href);
      // Link ngoài origin đã có `beforeunload`; link tới chính trang này không làm mất state.
      if (url.origin !== window.location.origin || url.pathname === window.location.pathname) return;
      if (window.confirm(LEAVE_MESSAGE)) return;
      event.preventDefault();
      event.stopPropagation();
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    // Capture trên document: chạy trước handler click của React Router.
    document.addEventListener("click", onClick, true);
    return () => {
      window.removeEventListener("beforeunload", onBeforeUnload);
      document.removeEventListener("click", onClick, true);
    };
  }, [dirty]);
}
