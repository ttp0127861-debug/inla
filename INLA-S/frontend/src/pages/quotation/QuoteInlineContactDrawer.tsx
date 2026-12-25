import { createPortal } from "react-dom";
import { useEffect, useState } from "react";
import { createContact, customersErrorMessage, type ApiContact } from "../../api/customers";
import { useDrawerCloseGuard, type DrawerFormState } from "../../lib/useDrawerCloseGuard";
import { OVERLAY_BACKDROP_CLASS, OVERLAY_PANEL_CLASS } from "../../lib/overlayStacking";
import { Button } from "../../components/ui/Button";
import { ContactFormFields, type ContactFormFieldKey } from "../customer/customerContactForm";
import { contactFormTouched, validateContactForm } from "../customer/customerContactValidation";
import { contactPayloadFromRow, newInlineContactRow, type InlineContactRow } from "../customer/customerFormShared";

export function QuoteInlineContactDrawer({
  open,
  onClose,
  customerCode,
  customerName,
  existingContacts,
  existingContactCount,
  formKey,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  customerCode: string;
  customerName?: string;
  existingContacts: ApiContact[];
  existingContactCount: number;
  formKey: number;
  onCreated: (contact: ApiContact) => void;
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
        aria-label="Thêm người liên hệ"
      >
        <header className="flex shrink-0 items-center justify-between border-b border-[var(--color-border)] px-5 py-4">
          <div className="min-w-0">
            <h2 className="font-[family-name:var(--font-serif)] text-lg font-bold text-[var(--color-text-strong)]">
              Thêm người liên hệ
            </h2>
            {customerName ? (
              <p className="mt-0.5 truncate text-sm text-[var(--color-text-muted)]">{customerName}</p>
            ) : null}
          </div>
          <button
            type="button"
            className="grid h-10 w-10 place-items-center rounded-[var(--radius-sm)] text-xl text-[var(--color-text-muted)] hover:bg-[#f3f4f6]"
            aria-label="Đóng"
            onClick={requestClose}
          >
            ×
          </button>
        </header>
        <QuoteInlineContactDrawerBody
          key={formKey}
          customerCode={customerCode}
          existingContacts={existingContacts}
          existingContactCount={existingContactCount}
          onCancel={requestClose}
          onFormStateChange={onFormStateChange}
          onCreated={(contact) => {
            onCreated(contact);
            onClose();
          }}
        />
      </aside>
    </div>,
    document.body,
  );
}

function QuoteInlineContactDrawerBody({
  customerCode,
  existingContacts,
  existingContactCount,
  onCancel,
  onCreated,
  onFormStateChange,
}: {
  customerCode: string;
  existingContacts: ApiContact[];
  existingContactCount: number;
  onCancel: () => void;
  onCreated: (contact: ApiContact) => void;
  onFormStateChange: (state: DrawerFormState) => void;
}) {
  const [row, setRow] = useState<InlineContactRow>(() =>
    newInlineContactRow(existingContactCount === 0),
  );
  const [errors, setErrors] = useState<Partial<Record<ContactFormFieldKey, string>>>({});
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  // `isPrimary` mặc định theo số liên hệ sẵn có; đổi ô này cũng là dữ liệu đã nhập.
  const dirty = contactFormTouched(row) || row.isPrimary !== (existingContactCount === 0);

  useEffect(() => {
    onFormStateChange({ dirty, saving: pending });
    return () => onFormStateChange({ dirty: false, saving: false });
  }, [dirty, pending, onFormStateChange]);

  const save = async () => {
    const nextErrors = validateContactForm(
      {
        fullName: row.fullName,
        jobTitle: row.jobTitle,
        department: row.department,
        phone: row.phone,
        email: row.email,
        notes: row.notes,
      },
      { requireAll: true },
    );
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setPending(true);
    setNotice(null);
    try {
      const { contact } = await createContact(customerCode, contactPayloadFromRow(row));
      onCreated(contact);
    } catch (saveError: unknown) {
      setNotice(customersErrorMessage(saveError));
      setPending(false);
    }
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 overflow-auto px-5 py-5">
        {notice ? <p className="mb-3 text-sm text-[var(--color-semantic-error)]">{notice}</p> : null}
        <ExistingContactsPanel contacts={existingContacts} />
        <h3 className="mb-3 text-sm font-semibold text-[var(--color-text-strong)]">Thông tin liên hệ mới</h3>
        <ContactFormFields
          layout="stack"
          required
          values={{
            fullName: row.fullName,
            jobTitle: row.jobTitle,
            department: row.department,
            phone: row.phone,
            email: row.email,
            notes: row.notes,
          }}
          errors={errors}
          primaryMode="checkbox"
          isPrimary={row.isPrimary}
          onPrimaryChange={(value) =>
            setRow((prev) => ({ ...prev, isPrimary: typeof value === "boolean" ? value : value === "true" }))
          }
          onChange={(key, value) => {
            setRow((prev) => ({ ...prev, [key]: value }));
            setErrors((prev) => ({ ...prev, [key]: undefined }));
          }}
        />
      </div>
      <footer className="flex shrink-0 justify-end gap-3 border-t border-[var(--color-border)] px-5 py-4">
        <Button variant="secondary" onClick={onCancel} disabled={pending}>
          Hủy
        </Button>
        <Button onClick={() => void save()} disabled={pending} loading={pending}>
          Lưu
        </Button>
      </footer>
    </div>
  );
}

function ExistingContactsPanel({ contacts }: { contacts: ApiContact[] }) {
  if (contacts.length === 0) {
    return (
      <p className="mb-5 rounded border border-dashed border-[var(--color-border)] bg-[#faf7f4] px-3 py-3 text-sm text-[var(--color-text-muted)]">
        Chưa có người liên hệ nào cho khách hàng này.
      </p>
    );
  }

  return (
    <section className="mb-5" aria-labelledby="quote-existing-contacts-heading">
      <h3
        id="quote-existing-contacts-heading"
        className="text-sm font-semibold text-[var(--color-text-strong)]"
      >
        Liên hệ hiện có ({contacts.length})
      </h3>
      <ul className="mt-2 flex max-h-48 flex-col gap-2 overflow-y-auto pr-0.5">
        {contacts.map((contact) => (
          <li
            key={contact.id}
            className="rounded border border-[var(--color-border)] bg-[#faf7f4] px-3 py-2.5 text-sm"
          >
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span className="font-semibold text-[var(--color-text-body)]">{contact.fullName}</span>
              {contact.isPrimary ? (
                <span className="rounded bg-[var(--color-action-soft)] px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[var(--color-action-primary)]">
                  Liên hệ chính
                </span>
              ) : null}
            </div>
            <p className="mt-1 text-xs leading-snug text-[var(--color-text-muted)]">
              {[contact.jobTitle, contact.department].filter(Boolean).join(" · ") || "—"}
            </p>
            <p className="mt-0.5 text-xs text-[var(--color-text-body)]">
              {contact.phone}
              {contact.email ? (
                <>
                  <span className="text-[var(--color-text-muted)]"> · </span>
                  {contact.email}
                </>
              ) : null}
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}