import type { ContactInput, CreateCustomerInput, CustomerInput, CustomerType } from "../../api/customers";
import {
  CUSTOMER_LONG_TEXT_MAX,
  CUSTOMER_NAME_MAX,
  CUSTOMER_OPTIONAL_TEXT_MAX,
  validateCustomerPhoneField,
  validateTaxIdField,
} from "./customerValidation";
import type { ContactFormFieldKey } from "./customerContactForm";
import type { ApiContact } from "../../api/customers";
import type { ApiUser } from "../../api/users";
import { PROVINCE_OPTIONS } from "../../lib/vietnamProvinces";

/** `role` chỉ là nhóm đầu; tài khoản nhiều vai trò phải xét cả `roles`. */
export function isActiveSalesUser(account: ApiUser): boolean {
  return account.enabled && (account.roles ?? [account.role]).includes("SALES");
}

function customerOptionalEmptyToNull(value: string): string | null {
  return value === "" ? null : value;
}

export type CustomerFormState = {
  customerType: CustomerType;
  name: string;
  taxId: string;
  phone: string;
  email: string;
  addressLine: string;
  province: string;
  shortName: string;
  website: string;
  notes: string;
};

export const emptyCustomerForm: CustomerFormState = {
  customerType: "business",
  name: "",
  taxId: "",
  phone: "",
  email: "",
  addressLine: "",
  province: "",
  shortName: "",
  website: "",
  notes: "",
};

export type InlineContactFormState = {
  fullName: string;
  jobTitle: string;
  department: string;
  phone: string;
  email: string;
  notes: string;
  isPrimary: boolean;
};

export type InlineContactRow = InlineContactFormState & { id: string; contactId?: string };

const emptyInlineContact: InlineContactFormState = {
  fullName: "",
  jobTitle: "",
  department: "",
  phone: "",
  email: "",
  notes: "",
  isPrimary: true,
};

export function newInlineContactRow(isPrimary: boolean): InlineContactRow {
  return { ...emptyInlineContact, isPrimary, id: crypto.randomUUID() };
}

export function contactRowFromApi(contact: ApiContact): InlineContactRow {
  return {
    id: contact.id,
    contactId: contact.id,
    fullName: contact.fullName,
    jobTitle: contact.jobTitle ?? "",
    department: contact.department ?? "",
    phone: contact.phone,
    email: contact.email ?? "",
    notes: contact.notes ?? "",
    isPrimary: contact.isPrimary,
  };
}

export function contactPayloadFromRow(row: InlineContactRow): ContactInput {
  return {
    fullName: row.fullName.trim(),
    jobTitle: customerOptionalEmptyToNull(row.jobTitle),
    department: customerOptionalEmptyToNull(row.department),
    notes: customerOptionalEmptyToNull(row.notes),
    email: customerOptionalEmptyToNull(row.email.trim()),
    phone: row.phone.trim(),
    isPrimary: row.isPrimary,
  };
}

export function formFromCustomer(customer: {
  customerType: CustomerType;
  name: string;
  taxId: string;
  phone: string | null;
  email: string | null;
  addressLine: string | null;
  province: string;
  shortName?: string | null;
  website?: string | null;
  notes?: string | null;
}): CustomerFormState {
  return {
    customerType: customer.customerType,
    name: customer.name,
    taxId: customer.taxId,
    phone: customer.phone ?? "",
    email: customer.email ?? "",
    addressLine: customer.addressLine ?? "",
    province: customer.province,
    shortName: customer.shortName ?? "",
    website: customer.website ?? "",
    notes: customer.notes ?? "",
  };
}

function isValidWebsiteUrl(text: string): boolean {
  if (!text || /\s/.test(text)) return false;
  try {
    const url = new URL(text);
    return (url.protocol === "http:" || url.protocol === "https:") && url.hostname !== "";
  } catch {
    return false;
  }
}

const CUSTOMER_EMAIL_MAX = 254;

export function validateCustomerForm(form: CustomerFormState): Partial<Record<keyof CustomerFormState, string>> {
  const errors: Partial<Record<keyof CustomerFormState, string>> = {};
  const name = form.name.trim();
  if (!name) errors.name = "Nhập tên khách hàng.";
  else if (form.name.length > CUSTOMER_NAME_MAX) errors.name = "Tối đa 256 ký tự.";
  const taxErr = validateTaxIdField(form.taxId);
  if (taxErr) errors.taxId = taxErr;
  const phoneErr = validateCustomerPhoneField(form.phone);
  if (phoneErr) errors.phone = phoneErr;
  if (!form.province.trim()) errors.province = "Nhập Tỉnh/Thành phố.";
  else if (!(PROVINCE_OPTIONS as readonly string[]).includes(form.province.trim())) {
    errors.province = "Chọn Tỉnh/Thành phố trong danh sách.";
  }
  if (form.shortName.length > CUSTOMER_OPTIONAL_TEXT_MAX) errors.shortName = "Tối đa 256 ký tự.";
  const email = form.email.trim();
  if (email.length > CUSTOMER_EMAIL_MAX) errors.email = "Tối đa 254 ký tự.";
  else if (email !== "" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.email = "Email không hợp lệ.";
  if (form.website.length > CUSTOMER_OPTIONAL_TEXT_MAX) errors.website = "Tối đa 256 ký tự.";
  else if (form.website !== "" && !isValidWebsiteUrl(form.website.trim())) {
    errors.website = "Website phải là URL http:// hoặc https:// hợp lệ.";
  }
  if (form.addressLine.length > CUSTOMER_LONG_TEXT_MAX) errors.addressLine = "Tối đa 4000 ký tự.";
  if (form.notes.length > CUSTOMER_LONG_TEXT_MAX) errors.notes = "Tối đa 4000 ký tự.";
  return errors;
}

export function buildCustomerPayload(form: CustomerFormState): CustomerInput {
  return {
    customerType: form.customerType,
    name: form.name.trim(),
    taxId: form.taxId.trim(),
    province: form.province.trim(),
    phone: customerOptionalEmptyToNull(form.phone),
    email: customerOptionalEmptyToNull(form.email.trim()),
    addressLine: customerOptionalEmptyToNull(form.addressLine),
    shortName: customerOptionalEmptyToNull(form.shortName),
    website: customerOptionalEmptyToNull(form.website.trim()),
    notes: customerOptionalEmptyToNull(form.notes),
  };
}

export function buildCreateCustomerPayload(form: CustomerFormState, contacts?: ContactInput[]): CreateCustomerInput {
  return {
    ...buildCustomerPayload(form),
    contacts,
  };
}

export type { ContactFormFieldKey };