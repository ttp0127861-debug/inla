import { Field } from "../../components/ui/Field";
import { customerFormIcons } from "./customerFormIcons";

export type ContactFormValues = {
  fullName: string;
  jobTitle: string;
  department: string;
  phone: string;
  email: string;
  notes: string;
};

export type ContactFormFieldKey = keyof ContactFormValues;

const CONTACT_TEXT_MAX = 256;
const CONTACT_PHONE_PATTERN = /^\d{1,16}$/;

function validateContactPhoneField(phone: string): string | undefined {
  const trimmed = phone.trim();
  if (!trimmed) return "Nhập số điện thoại.";
  if (!CONTACT_PHONE_PATTERN.test(trimmed)) return "Số điện thoại gồm 1 đến 16 chữ số.";
  return undefined;
}

export function contactFormTouched(values: ContactFormValues): boolean {
  return [values.fullName, values.jobTitle, values.department, values.phone, values.email, values.notes].some(
    (value) => value.trim().length > 0,
  );
}

export function validateContactForm(
  values: ContactFormValues,
  options?: { requireAll?: boolean },
): Partial<Record<ContactFormFieldKey, string>> {
  if (!options?.requireAll && !contactFormTouched(values)) return {};
  const errors: Partial<Record<ContactFormFieldKey, string>> = {};
  if (!values.fullName.trim()) errors.fullName = "Nhập họ và tên.";
  else if (values.fullName.length > CONTACT_TEXT_MAX) errors.fullName = "Tối đa 256 ký tự.";
  if (values.jobTitle.length > CONTACT_TEXT_MAX) errors.jobTitle = "Tối đa 256 ký tự.";
  if (values.department.length > CONTACT_TEXT_MAX) errors.department = "Tối đa 256 ký tự.";
  const phoneErr = validateContactPhoneField(values.phone);
  if (phoneErr) errors.phone = phoneErr;
  return errors;
}

type ContactFormFieldsProps = {
  values: ContactFormValues;
  errors: Partial<Record<ContactFormFieldKey, string>>;
  onChange: (key: ContactFormFieldKey, value: string) => void;
  required?: boolean;
  primaryMode: "checkbox" | "select";
  isPrimary: boolean | string;
  onPrimaryChange: (value: boolean | string) => void;
  layout?: "grid" | "stack";
};

export function ContactFormFields({
  values,
  errors,
  onChange,
  required = true,
  primaryMode,
  isPrimary,
  onPrimaryChange,
  layout = "grid",
}: ContactFormFieldsProps) {
  const wrapClass = layout === "grid" ? "form-grid form-grid--2" : "form-grid";

  return (
    <>
      <div className={wrapClass}>
        <Field
          label="Họ và tên"
          labelOnHover
          required={required}
          requiredInside={required}
          icon={customerFormIcons.person}
          value={values.fullName}
          error={errors.fullName}
          placeholder="Nhập họ và tên"
          onChange={(value) => onChange("fullName", value.slice(0, CONTACT_TEXT_MAX))}
        />
        <Field
          label="Chức vụ"
          labelOnHover
          icon={customerFormIcons.jobTitle}
          value={values.jobTitle}
          error={errors.jobTitle}
          placeholder="Trưởng phòng Thu mua"
          onChange={(value) => onChange("jobTitle", value.slice(0, CONTACT_TEXT_MAX))}
        />
        <Field
          label="Phòng ban"
          labelOnHover
          icon={customerFormIcons.department}
          value={values.department}
          error={errors.department}
          placeholder="Phòng ban"
          onChange={(value) => onChange("department", value.slice(0, CONTACT_TEXT_MAX))}
        />
        <Field
          label="Số điện thoại"
          labelOnHover
          required={required}
          requiredInside={required}
          icon={customerFormIcons.phone}
          value={values.phone}
          error={errors.phone}
          placeholder="Nhập số điện thoại"
          onChange={(value) => onChange("phone", value.replace(/\D/g, "").slice(0, 16))}
        />
        <Field
          label="Email"
          labelOnHover
          icon={customerFormIcons.email}
          value={values.email}
          error={errors.email}
          placeholder="Nhập địa chỉ email"
          onChange={(value) => onChange("email", value)}
        />
        <Field
          label="Ghi chú"
          labelOnHover
          icon={customerFormIcons.notes}
          as="textarea"
          rows={1}
          value={values.notes}
          placeholder="Ghi chú về người liên hệ"
          onChange={(value) => onChange("notes", value)}
        />
      </div>
      {primaryMode === "select" ? (
        <Field
          label="Vai trò liên hệ"
          labelOnHover
          icon={customerFormIcons.role}
          as="select"
          options={[
            { value: "true", label: "Liên hệ chính" },
            { value: "false", label: "Liên hệ phụ" },
          ]}
          value={typeof isPrimary === "string" ? isPrimary : isPrimary ? "true" : "false"}
          onChange={(value) => onPrimaryChange(value)}
        />
      ) : (
        <label className="mt-4 flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={Boolean(isPrimary)}
            onChange={(e) => onPrimaryChange(e.target.checked)}
          />
          Liên hệ chính
        </label>
      )}
    </>
  );
}