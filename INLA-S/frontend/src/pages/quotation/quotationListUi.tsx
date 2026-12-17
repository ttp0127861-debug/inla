import { useState } from "react";
import { Link } from "react-router-dom";
import type { AuthUser } from "../../auth/cognito";
import {
  cancelQuotation,
  deleteQuotation,
  quotationsErrorMessage,
  type Quotation,
} from "../../api/quotations";
import { canCloneQuotationFromList, canDeleteQuotationDraft, quotationListLinkTo } from "../../lib/quotationAccess";
import { Button } from "../../components/ui/Button";
import { IconAction } from "../../components/ui/IconAction";

const trashIconClass = "h-[18px] w-[18px]";

export function IconCopy() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={trashIconClass} aria-hidden>
      <rect x="9" y="9" width="13" height="13" rx="2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function IconTrash() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={trashIconClass} aria-hidden>
      <path
        d="M3 6h18M8 6V4h8v2M19 6v14a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path d="M10 11v6M14 11v6" strokeLinecap="round" />
    </svg>
  );
}

export function QuotationCodeLink({
  quotation,
  user,
}: {
  quotation: Pick<Quotation, "code" | "workflowStatus" | "salesOwnerUsername">;
  user: AuthUser | null | undefined;
}) {
  const to = quotationListLinkTo(quotation.code, quotation, user);
  return (
    <Link to={to} className="font-semibold text-[var(--color-action-primary)]">
      {quotation.code}
    </Link>
  );
}

export function QuotationCloneCell({
  quotation,
  user,
}: {
  quotation: Pick<Quotation, "code" | "workflowStatus" | "salesOwnerUsername">;
  user: AuthUser | null | undefined;
}) {
  if (!canCloneQuotationFromList(quotation, user)) {
    return null;
  }
  return (
    <IconAction
      label="Sao chép"
      variant="primary"
      icon={<IconCopy />}
      to={`/quotations/clone?source=${encodeURIComponent(quotation.code)}`}
    />
  );
}

export function QuotationDraftDeleteCell({
  quotation,
  user,
  onRequestDelete,
}: {
  quotation: Pick<Quotation, "code" | "workflowStatus" | "salesOwnerUsername">;
  user: AuthUser | null | undefined;
  onRequestDelete: (code: string) => void;
}) {
  if (!canDeleteQuotationDraft(quotation, user)) {
    return null;
  }
  return (
    <IconAction
      label="Xóa nháp"
      variant="danger"
      icon={<IconTrash />}
      onClick={() => onRequestDelete(quotation.code)}
    />
  );
}

export function QuotationDeleteDraftDialog({
  target,
  onClose,
  onDeleted,
}: {
  target: { code: string } | null;
  onClose: () => void;
  onDeleted: (code: string) => void;
}) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Mở hộp thoại cho mã khác thì xóa lỗi và trạng thái chờ cũ, ngay trong render.
  const [resetFor, setResetFor] = useState(target?.code);
  if (target?.code !== resetFor) {
    setResetFor(target?.code);
    if (target) {
      setError(null);
      setPending(false);
    }
  }

  if (!target) return null;

  const confirmDelete = async () => {
    setPending(true);
    setError(null);
    try {
      await deleteQuotation(target.code);
      onDeleted(target.code);
      onClose();
    } catch (deleteError: unknown) {
      setError(quotationsErrorMessage(deleteError));
      setPending(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[1200] grid place-items-center bg-black/40 p-6">
      <section className="w-full max-w-[560px] rounded-[var(--radius-lg)] bg-white shadow-[var(--shadow-lg)]">
        <header className="border-b border-[var(--color-border)] px-6 py-4">
          <h2 className="font-[family-name:var(--font-serif)] text-xl font-bold text-[var(--color-brand-primary)]">
            Xác nhận xóa nháp
          </h2>
        </header>
        <div className="px-6 py-5">
          <p className="text-sm">
            Báo giá <span className="font-semibold">{target.code}</span> sẽ bị xóa hẳn khỏi hệ thống. Thao tác này
            không thể hoàn tác và không khôi phục được.
          </p>
          {error ? <p className="mt-3 text-sm text-[#b91c1c]">{error}</p> : null}
          <div className="mt-6 flex justify-end gap-3">
            <Button variant="text" disabled={pending} onClick={onClose}>
              Hủy
            </Button>
            <Button variant="error" loading={pending} disabled={pending} onClick={() => void confirmDelete()}>
              Xóa
            </Button>
          </div>
        </div>
      </section>
    </div>
  );
}

export function QuotationCancelDialog({
  target,
  onClose,
  onCancelled,
}: {
  target: { code: string } | null;
  onClose: () => void;
  onCancelled: () => void;
}) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Mở hộp thoại cho mã khác thì xóa lỗi và trạng thái chờ cũ, ngay trong render.
  const [resetFor, setResetFor] = useState(target?.code);
  if (target?.code !== resetFor) {
    setResetFor(target?.code);
    if (target) {
      setError(null);
      setPending(false);
    }
  }

  if (!target) return null;

  const confirmCancel = async () => {
    setPending(true);
    setError(null);
    try {
      await cancelQuotation(target.code);
      onCancelled();
      onClose();
    } catch (cancelError: unknown) {
      setError(quotationsErrorMessage(cancelError));
      setPending(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[1200] grid place-items-center bg-black/40 p-6">
      <section className="w-full max-w-[560px] rounded-[var(--radius-lg)] bg-white shadow-[var(--shadow-lg)]">
        <header className="border-b border-[var(--color-border)] px-6 py-4">
          <h2 className="font-[family-name:var(--font-serif)] text-xl font-bold text-[var(--color-brand-primary)]">
            Xác nhận hủy báo giá
          </h2>
        </header>
        <div className="px-6 py-5">
          <p className="text-sm">
            Báo giá <span className="font-semibold">{target.code}</span> sẽ chuyển sang trạng thái Đã hủy. Thao tác
            này không thể hoàn tác và không mở lại được.
          </p>
          {error ? <p className="mt-3 text-sm text-[#b91c1c]">{error}</p> : null}
          <div className="mt-6 flex justify-end gap-3">
            <Button variant="text" disabled={pending} onClick={onClose}>
              Hủy
            </Button>
            <Button variant="error" loading={pending} disabled={pending} onClick={() => void confirmCancel()}>
              Xác nhận hủy
            </Button>
          </div>
        </div>
      </section>
    </div>
  );
}
