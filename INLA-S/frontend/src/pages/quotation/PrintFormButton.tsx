import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import {
  printQuotationForm,
  quotationsErrorMessage,
  type QuotationPrintForm,
} from "../../api/quotations";
import { HoverTooltip } from "../../components/ui/HoverTooltip";
import { showToast } from "../../components/ui/toast";
import { downloadUrl } from "../../lib/downloadUrl";

const FORM_LABEL: Record<QuotationPrintForm, string> = {
  sales: "In form Sales",
  qa: "In form QA",
  rnd: "In form R&D",
};

function PrinterIcon({ size = 20 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M6 9V3h12v6" />
      <path d="M6 18H4a1 1 0 0 1-1-1v-6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v6a1 1 0 0 1-1 1h-2" />
      <rect x="6" y="14" width="12" height="7" rx="1" />
    </svg>
  );
}

/**
 * Nút in ở đầu mỗi form: gọi backend sinh PDF (S3) rồi tải file về. Đang gọi thì khóa nút (chặn bấm đúp).
 * Việc ẩn/hiện theo trạng thái báo giá do nơi dùng quyết (`canPrintForm`).
 */
function usePrintForm(code: string) {
  const [pendingForm, setPendingForm] = useState<QuotationPrintForm | null>(
    null,
  );
  // Ref chặn click thứ hai trong cùng tick, trước khi state kịp render.
  const inFlight = useRef(false);

  const print = async (form: QuotationPrintForm) => {
    if (inFlight.current) return;
    inFlight.current = true;
    setPendingForm(form);
    try {
      const { url, fileName } = await printQuotationForm(code, form);
      downloadUrl(url, fileName);
    } catch (error: unknown) {
      showToast(quotationsErrorMessage(error), "error");
    } finally {
      inFlight.current = false;
      setPendingForm(null);
    }
  };
  return { pendingForm, print };
}

export function PrintFormButton({
  code,
  form,
  compact = false,
}: {
  code: string;
  form: QuotationPrintForm;
  compact?: boolean;
}) {
  const { pendingForm, print } = usePrintForm(code);
  const pending = pendingForm === form;
  const label = FORM_LABEL[form];
  const onClick = () => print(form);

  return (
    <HoverTooltip title={label} lines={[label]} placement="below">
      <button
        type="button"
        onClick={() => void onClick()}
        disabled={pending}
        aria-label={label}
        aria-busy={pending || undefined}
        data-testid={`print-form-${form}`}
        className={`inline-flex ${compact ? "h-7 w-7" : "h-9 w-9"} cursor-pointer items-center justify-center rounded-[var(--radius-sm)] text-[var(--color-action-primary)] transition-colors hover:bg-[var(--color-secondary-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-action-primary)] disabled:cursor-wait disabled:opacity-60`}
      >
        {pending ? (
          <span
            className="ui-spin"
            aria-hidden="true"
            data-testid={`print-form-${form}-spinner`}
          >
            <img src="/icons/button-spinner-secondary.svg" alt="" />
          </span>
        ) : (
          <PrinterIcon size={compact ? 16 : 20} />
        )}
      </button>
    </HoverTooltip>
  );
}

/** Hàng tiêu đề của một form: tiêu đề bên trái, nút in (nếu có) canh phải ngang hàng. */
export function FormHeaderRow({
  title,
  titleTestId,
  hideTitle,
  children,
}: {
  title: string;
  titleTestId?: string;
  /** Ẩn tiêu đề khỏi giao diện (vẫn giữ cho trình đọc màn hình), nút in vẫn canh phải. */
  hideTitle?: boolean;
  children?: ReactNode;
}) {
  return (
    <div
      className={`flex items-center gap-3 ${hideTitle ? "justify-end" : "justify-between"}`}
    >
      <h2
        className={`text-base font-semibold text-[var(--color-text-strong)]${hideTitle ? " sr-only" : ""}`}
        data-testid={titleTestId}
      >
        {title}
      </h2>
      {children}
    </div>
  );
}

const MENU_ITEMS: { form: QuotationPrintForm; label: string }[] = [
  { form: "qa", label: "Quy định tiêu chuẩn kỹ thuật" },
  { form: "rnd", label: "Quy định phương án sản xuất chuẩn" },
];

/**
 * Nút in chung của tab Kỹ thuật (QA + R&D): bấm mở menu hai mục, mỗi mục in đúng form tương ứng.
 * `forms` = các form được phép in (do nơi dùng quyết bằng `canPrintForm`); rỗng thì không hiện gì.
 */
export function PrintTechFormsMenu({
  code,
  forms,
  compact = false,
}: {
  code: string;
  forms: QuotationPrintForm[];
  compact?: boolean;
}) {
  const { pendingForm, print } = usePrintForm(code);
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (
        !rootRef.current?.contains(target) &&
        !menuRef.current?.contains(target)
      )
        setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    const close = () => setOpen(false);
    document.addEventListener("keydown", onKeyDown);
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => {
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const items = MENU_ITEMS.filter((item) => forms.includes(item.form));
  if (items.length === 0) return null;
  const busy = pendingForm !== null;

  return (
    <div ref={rootRef} className="relative inline-flex">
      <button
        type="button"
        onClick={() => {
          const rect = rootRef.current?.getBoundingClientRect();
          if (rect) setPos({ top: rect.bottom + 4, left: rect.left });
          setOpen((was) => !was);
        }}
        disabled={busy}
        aria-label="In form"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-busy={busy || undefined}
        data-testid="print-form-menu"
        className={`inline-flex ${compact ? "h-7 w-7" : "h-9 w-9"} cursor-pointer items-center justify-center rounded-[var(--radius-sm)] text-[var(--color-action-primary)] transition-colors hover:bg-[var(--color-secondary-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-action-primary)] disabled:cursor-wait disabled:opacity-60`}
      >
        {busy ? (
          <span
            className="ui-spin"
            aria-hidden="true"
            data-testid="print-form-menu-spinner"
          >
            <img src="/icons/button-spinner-secondary.svg" alt="" />
          </span>
        ) : (
          <PrinterIcon size={compact ? 16 : 20} />
        )}
      </button>
      {open && pos
        ? createPortal(
            <div
              ref={menuRef}
              style={{ position: "fixed", top: pos.top, left: pos.left }}
              role="menu"
              aria-label="In form"
              className="z-50 w-max min-w-[16rem] overflow-hidden rounded-[var(--radius-sm)] border border-[var(--color-border)] bg-white py-1 text-left shadow-[var(--shadow-card)]"
            >
              {items.map((item) => (
                <button
                  key={item.form}
                  type="button"
                  role="menuitem"
                  data-testid={`print-form-${item.form}`}
                  className="block w-full cursor-pointer px-3 py-2 text-left text-sm font-normal text-[var(--color-text-body)] hover:bg-[#f9fafb] focus-visible:bg-[#f9fafb] focus-visible:outline-none"
                  onClick={() => {
                    setOpen(false);
                    void print(item.form);
                  }}
                >
                  {item.label}
                </button>
              ))}
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}
