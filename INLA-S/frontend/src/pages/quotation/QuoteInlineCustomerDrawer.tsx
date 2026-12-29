import { createPortal } from "react-dom";
import type { ApiCustomer } from "../../api/customers";
import { showToast } from "../../components/ui/toast";
import { useDrawerCloseGuard } from "../../lib/useDrawerCloseGuard";
import { OVERLAY_BACKDROP_CLASS, OVERLAY_PANEL_CLASS } from "../../lib/overlayStacking";
import { CustomerCreateForm } from "../customer/CustomerCreateForm";

export function QuoteInlineCustomerDrawer({
  open,
  onClose,
  onCreated,
  formKey,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: (customer: ApiCustomer, primaryContactId?: string) => void;
  formKey: number;
}) {
  const { requestClose, onFormStateChange } = useDrawerCloseGuard(onClose);

  if (!open) return null;

  // Vẽ vào body (như `Overlay`) để thanh tab và header không đè lên; chừa sidebar, bấm nền thì đóng (hỏi nếu đã nhập).
  return createPortal(
    <div
      className={`fixed top-0 right-0 bottom-0 left-[var(--sidebar-width)] ${OVERLAY_BACKDROP_CLASS} bg-black/40`}
      role="presentation"
      onClick={requestClose}
    >
      <aside
        className={`absolute top-0 right-0 flex h-full w-[min(100%,40rem)] flex-col bg-white shadow-[var(--shadow-lg)] ${OVERLAY_PANEL_CLASS}`}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Tạo khách hàng mới"
      >
        <header className="flex shrink-0 items-center justify-between border-b border-[var(--color-border)] px-5 py-4">
          <h2 className="font-[family-name:var(--font-serif)] text-lg font-bold text-[var(--color-text-strong)]">
            Tạo khách hàng mới
          </h2>
          <button
            type="button"
            className="grid h-10 w-10 place-items-center rounded-[var(--radius-sm)] text-xl text-[var(--color-text-muted)] hover:bg-[#f3f4f6]"
            aria-label="Đóng"
            onClick={requestClose}
          >
            ×
          </button>
        </header>
        <div className="min-h-0 flex-1 overflow-auto px-5 py-5">
          <CustomerCreateForm
            key={formKey}
            embedded
            onCancel={requestClose}
            onFormStateChange={onFormStateChange}
            onSuccess={(customer, primaryContactId, options) => {
              if (options?.notice) showToast(options.notice, "error");
              onCreated(customer, primaryContactId);
              onClose();
            }}
          />
        </div>
      </aside>
    </div>,
    document.body,
  );
}
