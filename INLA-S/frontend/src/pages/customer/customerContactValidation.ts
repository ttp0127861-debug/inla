import type { ContactFormValues, ContactFormFieldKey } from "./customerContactForm";

export const CONTACT_TEXT_MAX = 256;

const CONTACT_PHONE_PATTERN = /^\d{1,16}$/;
// Cùng giới hạn và regex với backend customer (services/validation.js).
const CONTACT_EMAIL_MAX = 254;
const CONTACT_EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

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
  const email = values.email.trim();
  if (email.length > CONTACT_EMAIL_MAX) errors.email = "Tối đa 254 ký tự.";
  else if (email !== "" && !CONTACT_EMAIL_PATTERN.test(email)) errors.email = "Email không hợp lệ.";
  return errors;
}
