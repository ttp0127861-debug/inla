import { useRef, useState, type ReactNode } from "react";
import { printQuotationForm, quotationsErrorMessage, type QuotationPrintForm } from "../../api/quotations";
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
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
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
export function PrintFormButton({ code, form, compact = false }: { code: string; form: QuotationPrintForm; compact?: boolean }) {
  const [pending, setPending] = useState(false);
  // Ref chặn click thứ hai trong cùng tick, trước khi state kịp render.
  const inFlight = useRef(false);
  const label = FORM_LABEL[form];

  const onClick = async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    setPending(true);
    try {
      const { url, fileName } = await printQuotationForm(code, form);
      downloadUrl(url, fileName);
    } catch (error: unknown) {
      showToast(quotationsErrorMessage(error), "error");
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  };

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
          <span className="ui-spin" aria-hidden="true" data-testid={`print-form-${form}-spinner`}>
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
    <div className={`flex items-center gap-3 ${hideTitle ? "justify-end" : "justify-between"}`}>
      <h2 className={`text-base font-semibold text-[var(--color-text-strong)]${hideTitle ? " sr-only" : ""}`} data-testid={titleTestId}>
        {title}
      </h2>
      {children}
    </div>
  );
}
