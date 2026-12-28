import { useEffect, useMemo, useState } from "react";
import {
  addSalesRelation,
  createCustomer,
  CustomersApiError,
  customersErrorMessage,
  listContacts,
  listCustomers,
  type ApiCustomer,
} from "../../api/customers";
import { listAllUsers, type ApiUser } from "../../api/users";
import { useAuth } from "../../auth/AuthContext";
import { Button } from "../../components/ui/Button";
import { Combobox } from "../../components/ui/Combobox";
import { Field } from "../../components/ui/Field";
import type { DrawerFormState } from "../../lib/useDrawerCloseGuard";
import { provinceComboboxOptions, useDistinctProvinces } from "../../lib/useDistinctProvinces";
import { PROVINCE_OPTIONS } from "../../lib/vietnamProvinces";
import { CUSTOMER_LONG_TEXT_MAX, CUSTOMER_NAME_MAX, CUSTOMER_OPTIONAL_TEXT_MAX } from "./customerValidation";
import { ContactFormFields, type ContactFormFieldKey } from "./customerContactForm";
import { contactFormTouched, validateContactForm } from "./customerContactValidation";
import { customerFormIcons } from "./customerFormIcons";
import { CircleIconButton, CollapsibleSection } from "../../components/ui/CollapsibleSection";
import {
  buildCreateCustomerPayload,
  emptyCustomerForm,
  newInlineContactRow,
  contactPayloadFromRow,
  validateCustomerForm,
  type CustomerFormState,
  type InlineContactFormState,
  type InlineContactRow,
} from "./customerFormShared";

function Notice({ tone, children }: { tone: "error" | "info"; children: string }) {
  const toneClass =
    tone === "error" ? "bg-[#fef2f2] text-[#b91c1c]" : "bg-[var(--color-action-soft)] text-[var(--color-text-body)]";
  return <p className={`mb-4 rounded-[var(--radius-sm)] p-3 text-sm ${toneClass}`}>{children}</p>;
}

export type CustomerCreateSuccessOptions = { notice?: string };

export type CustomerCreateFormProps = {
  embedded?: boolean;
  onSuccess: (customer: ApiCustomer, primaryContactId?: string, options?: CustomerCreateSuccessOptions) => void;
  onCancel: () => void;
  /** Cho khung chứa (drawer) biết form đã nhập / đang lưu để chặn đóng nhầm. */
  onFormStateChange?: (state: DrawerFormState) => void;
};

export function CustomerCreateForm({ embedded, onSuccess, onCancel, onFormStateChange }: CustomerCreateFormProps) {
  const { user } = useAuth();
  const isAdmin = Boolean(user?.groups.includes("ADMIN"));
  const isSales = Boolean(user?.role === "SALES" || user?.groups.includes("SALES"));
  const [form, setForm] = useState<CustomerFormState>(emptyCustomerForm);
  const [inlineContacts, setInlineContacts] = useState<InlineContactRow[]>([newInlineContactRow(true)]);
  const [inlineContactErrors, setInlineContactErrors] = useState<
    Record<string, Partial<Record<ContactFormFieldKey, string>>>
  >({});
  const [customerInfoOpen, setCustomerInfoOpen] = useState(true);
  const [contactsSectionOpen, setContactsSectionOpen] = useState(true);
  const [errors, setErrors] = useState<Partial<Record<keyof CustomerFormState, string>>>({});
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [salesUsers, setSalesUsers] = useState<ApiUser[]>([]);
  const [selectedSales, setSelectedSales] = useState<Set<string>>(new Set());
  const [formProvinceSeed, setFormProvinceSeed] = useState<ApiCustomer[] | null>(null);
  const formDistinctProvinces = useDistinctProvinces(formProvinceSeed);
  const formProvinceOptions = useMemo(
    () => provinceComboboxOptions(formDistinctProvinces, form.province, PROVINCE_OPTIONS, true),
    [formDistinctProvinces, form.province],
  );

  useEffect(() => {
    let active = true;
    listCustomers({ pageSize: 100, page: 1 })
      .then((result) => {
        if (!active) return;
        setFormProvinceSeed(result.customers);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!isAdmin) return;
    let active = true;
    listAllUsers()
      .then((result) => {
        if (!active) return;
        setSalesUsers(result.users.filter((account) => account.role === "SALES" && account.enabled));
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [isAdmin]);

  const dirty =
    (Object.keys(emptyCustomerForm) as (keyof CustomerFormState)[]).some(
      (key) => key !== "customerType" && (form[key] ?? "") !== emptyCustomerForm[key],
    ) ||
    inlineContacts.length > 1 ||
    inlineContacts.some(contactFormTouched) ||
    selectedSales.size > 0;

  useEffect(() => {
    onFormStateChange?.({ dirty, saving });
    return () => onFormStateChange?.({ dirty: false, saving: false });
  }, [dirty, saving, onFormStateChange]);

  const setField = (key: keyof CustomerFormState, value: string) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    setErrors((prev) => ({ ...prev, [key]: undefined }));
  };

  const setContactField = (id: string, key: keyof InlineContactFormState | ContactFormFieldKey, value: string | boolean) => {
    setInlineContacts((prev) =>
      prev.map((row) => {
        if (row.id !== id) {
          if (key === "isPrimary" && value === true) return { ...row, isPrimary: false };
          return row;
        }
        return { ...row, [key]: value };
      }),
    );
    setInlineContactErrors((prev) => ({ ...prev, [id]: { ...prev[id], [key]: undefined } }));
  };

  const addInlineContact = () => {
    setInlineContacts((prev) => [...prev, newInlineContactRow(prev.length === 0)]);
  };

  const removeInlineContact = (id: string) => {
    setInlineContacts((prev) => {
      if (prev.length <= 1) return prev;
      const next = prev.filter((row) => row.id !== id);
      if (!next.some((row) => row.isPrimary) && next[0]) {
        next[0] = { ...next[0], isPrimary: true };
      }
      return next;
    });
    setInlineContactErrors((prev) => {
      const { [id]: _, ...rest } = prev;
      return rest;
    });
  };

  const toggleSales = (email: string) => {
    const key = email.trim().toLowerCase();
    setSelectedSales((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const save = async () => {
    const nextErrors = validateCustomerForm(form);
    setErrors(nextErrors);
    const contactErrorsById: Record<string, Partial<Record<ContactFormFieldKey, string>>> = {};
    if (form.customerType === "business") {
      for (const row of inlineContacts) {
        const rowErrors = validateContactForm(row);
        if (Object.keys(rowErrors).length > 0) contactErrorsById[row.id] = rowErrors;
      }
      setInlineContactErrors(contactErrorsById);
    }
    if (Object.keys(nextErrors).length > 0 || Object.keys(contactErrorsById).length > 0) return;

    setSaving(true);
    setNotice(null);
    const contactsToCreate =
      form.customerType === "business"
        ? inlineContacts.filter((row) => contactFormTouched(row)).map((row) => contactPayloadFromRow(row))
        : undefined;
    const payload = buildCreateCustomerPayload(form, contactsToCreate);
    try {
      const { customer } = await createCustomer(payload);
      // KH đã tạo xong: lỗi gán Sales chỉ báo lại, không để form mở cho bấm Lưu tạo trùng.
      let notice: string | undefined;
      if (isAdmin && selectedSales.size > 0) {
        const emails = [...selectedSales];
        const results = await Promise.allSettled(emails.map((email) => addSalesRelation(customer.code, email)));
        const failed = emails
          .filter((_, index) => results[index]!.status === "rejected")
          .map((email) => salesUsers.find((u) => u.email.trim().toLowerCase() === email)?.name ?? email);
        if (failed.length > 0) {
          notice = `Đã tạo khách hàng, nhưng chưa gán được Sales: ${failed.join(", ")}. Hãy gán lại ở tab «Sales liên quan» của khách hàng.`;
        }
      }
      // Chỉ form nhúng (drawer báo giá) cần biết contact primary vừa tạo; lỗi tra cứu không chặn việc tạo KH.
      let primaryContactId: string | undefined;
      if (embedded && contactsToCreate?.length) {
        try {
          const { contacts } = await listContacts(customer.code);
          const active = contacts.filter((c) => c.status === 1);
          primaryContactId = (active.find((c) => c.isPrimary) ?? active[0])?.id;
        } catch {
          primaryContactId = undefined;
        }
      }
      setSaving(false);
      if (notice) onSuccess(customer, primaryContactId, { notice });
      else onSuccess(customer, primaryContactId);
    } catch (saveError: unknown) {
      const message = customersErrorMessage(saveError);
      if (
        saveError instanceof CustomersApiError &&
        (message.includes("Mã số thuế") || saveError.message.includes("tax ID"))
      ) {
        setErrors((prev) => ({ ...prev, taxId: message }));
      } else {
        setNotice(message);
      }
      setSaving(false);
    }
  };

  const formBody = (
    <>
      {notice ? <Notice tone="error">{notice}</Notice> : null}
      <div className="flex gap-4 text-sm">
        <label className="flex items-center gap-2">
          <input
            type="radio"
            name={embedded ? "customer-type-drawer" : "customer-type"}
            checked={form.customerType === "business"}
            onChange={() => setField("customerType", "business")}
          />{" "}
          Doanh nghiệp
        </label>
        <label className="flex items-center gap-2">
          <input
            type="radio"
            name={embedded ? "customer-type-drawer" : "customer-type"}
            checked={form.customerType === "individual"}
            onChange={() => {
              setField("customerType", "individual");
              setInlineContacts([newInlineContactRow(true)]);
              setInlineContactErrors({});
            }}
          />{" "}
          Cá nhân
        </label>
      </div>
      <CollapsibleSection
        title="Thông tin khách hàng"
        open={customerInfoOpen}
        onToggle={() => setCustomerInfoOpen((value) => !value)}
      >
        <div className="form-grid form-grid--2">
          <Field
            label="Tên khách hàng"
            labelOnHover
            required
            requiredInside
            icon={customerFormIcons.name}
            value={form.name}
            error={errors.name}
            placeholder="Nhập tên khách hàng"
            onChange={(value) => setField("name", value.slice(0, CUSTOMER_NAME_MAX))}
          />
          <Field
            label="Tên viết tắt"
            labelOnHover
            icon={customerFormIcons.shortName}
            value={form.shortName ?? ""}
            placeholder="Nhập tên viết tắt"
            onChange={(value) => setField("shortName", value.slice(0, CUSTOMER_OPTIONAL_TEXT_MAX))}
          />
          <Field
            label="Mã số thuế"
            labelOnHover
            required
            requiredInside
            icon={customerFormIcons.taxId}
            value={form.taxId}
            error={errors.taxId}
            placeholder="Nhập mã số thuế"
            onChange={(value) => setField("taxId", value)}
          />
          <Field
            label="Website"
            labelOnHover
            icon={customerFormIcons.website}
            value={form.website ?? ""}
            error={errors.website}
            placeholder="https://"
            onChange={(value) => setField("website", value.slice(0, CUSTOMER_OPTIONAL_TEXT_MAX))}
          />
          <Field
            label="Số điện thoại"
            labelOnHover
            icon={customerFormIcons.phone}
            value={form.phone}
            error={errors.phone}
            placeholder="Nhập số điện thoại"
            onChange={(value) => setField("phone", value.replace(/\D/g, "").slice(0, 16))}
          />
          <Field
            label="Email công ty"
            labelOnHover
            icon={customerFormIcons.email}
            value={form.email}
            error={errors.email}
            placeholder="Nhập địa chỉ email"
            onChange={(value) => setField("email", value.slice(0, CUSTOMER_OPTIONAL_TEXT_MAX))}
          />
          <Combobox
            label="Tỉnh/Thành phố"
            labelOnHover
            required
            requiredInside
            icon={customerFormIcons.province}
            allowCustom
            placeholder="Nhập Tỉnh/Thành phố"
            ariaLabel="Tỉnh/Thành phố"
            value={form.province}
            error={errors.province}
            options={formProvinceOptions}
            onChange={(value) => setField("province", value.slice(0, CUSTOMER_OPTIONAL_TEXT_MAX))}
          />
          <Field
            label="Địa chỉ"
            labelOnHover
            icon={customerFormIcons.address}
            as="textarea"
            rows={1}
            value={form.addressLine}
            error={errors.addressLine}
            placeholder="Nhập số nhà, tên đường, phường/xã"
            onChange={(value) => setField("addressLine", value.slice(0, CUSTOMER_LONG_TEXT_MAX))}
          />
        </div>
        <div className="mt-4">
          <Field
            label="Ghi chú"
            labelOnHover
            icon={customerFormIcons.notes}
            as="textarea"
            rows={2}
            value={form.notes ?? ""}
            placeholder="Nhập ghi chú về khách hàng"
            onChange={(value) => setField("notes", value.slice(0, CUSTOMER_LONG_TEXT_MAX))}
          />
        </div>
        {isSales && user?.name ? (
          <p className="mt-4 text-sm text-[var(--color-text-body)]">
            <span className="font-medium text-[var(--color-text-muted)]">Sales phụ trách:</span> {user.name}
          </p>
        ) : null}
      </CollapsibleSection>
      {form.customerType === "business" ? (
        <CollapsibleSection
          title="Người liên hệ"
          open={contactsSectionOpen}
          onToggle={() => setContactsSectionOpen((value) => !value)}
          trailing={<CircleIconButton label="Thêm người liên hệ" variant="add" onClick={addInlineContact} />}
        >
          <Notice tone="info">
            Báo giá chỉ gửi được khi doanh nghiệp có ít nhất một người liên hệ đang hoạt động. Phải giữ ít nhất một
            người liên hệ trên form.
          </Notice>
          <div className="form-stack mt-[var(--form-stack-gap)]">
            {inlineContacts.map((row, index) => {
              const touched = contactFormTouched(row);
              const rowErrors = inlineContactErrors[row.id] ?? {};
              return (
                <div key={row.id} className="rounded-[var(--radius-sm)] border border-[var(--color-border)] p-4">
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <p className="text-sm font-semibold text-[var(--color-text-strong)]">Người liên hệ {index + 1}</p>
                    <CircleIconButton
                      label="Xóa người liên hệ"
                      variant="remove"
                      disabled={inlineContacts.length <= 1}
                      onClick={() => removeInlineContact(row.id)}
                    />
                  </div>
                  <ContactFormFields
                    values={row}
                    errors={rowErrors}
                    required={touched}
                    layout="grid"
                    primaryMode="checkbox"
                    isPrimary={row.isPrimary}
                    onChange={(key, value) => setContactField(row.id, key, value)}
                    onPrimaryChange={(value) => setContactField(row.id, "isPrimary", Boolean(value))}
                  />
                </div>
              );
            })}
          </div>
        </CollapsibleSection>
      ) : null}
      {form.customerType === "individual" ? (
        <p className="text-sm text-[var(--color-text-muted)]">
          Cá nhân không bắt buộc người liên hệ. Khi không có, hệ thống dùng thông tin khách hàng.
        </p>
      ) : null}
      {isAdmin ? (
        <>
          <p className="mt-6 mb-2 text-sm font-semibold">Nhân viên Sales liên quan</p>
          <div className="flex flex-wrap gap-3 text-sm">
            {salesUsers.length === 0 ? (
              <span className="text-[var(--color-text-muted)]">Chưa có tài khoản Sales hoạt động.</span>
            ) : (
              salesUsers.map((account) => (
                <label key={account.username} className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={selectedSales.has(account.email.trim().toLowerCase())}
                    onChange={() => toggleSales(account.email)}
                  />{" "}
                  {account.name}
                </label>
              ))
            )}
          </div>
        </>
      ) : null}
      <div className={`flex justify-end gap-3 ${embedded ? "mt-4 border-t border-[var(--color-border)] pt-4" : "mt-6"}`}>
        <Button type="button" variant="text" disabled={saving} onClick={onCancel}>
          Hủy
        </Button>
        <Button type="button" loading={saving} onClick={() => void save()}>
          {embedded ? "Lưu khách hàng" : "Lưu"}
        </Button>
      </div>
    </>
  );

  if (embedded) {
    return <div className="form-stack">{formBody}</div>;
  }
  return formBody;
}
