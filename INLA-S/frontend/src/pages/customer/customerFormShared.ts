import type { CustomerInput } from "../../api/customers";
import { normalizePhoneInput } from "../../lib/phoneVN";
import {
  validateEmailField,
  validatePhoneField,
  validateProvinceField,
  validateTaxIdField,
  validateWebsiteField,
} from "./customerValidation";
import { phoneForForm, type ContactFormFieldKey } from "./customerContactForm";
import type { ApiContact } from "../../api/customers";

export type CustomerFormState = CustomerInput;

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
    phone: phoneForForm(contact.phone),
    email: contact.email,
    notes: contact.notes ?? "",
    isPrimary: contact.isPrimary,
  };
}

export function contactPayloadFromRow(row: InlineContactRow) {
  return {
    fullName: row.fullName.trim(),
    jobTitle: row.jobTitle.trim() || undefined,
    department: row.department.trim() || undefined,
    notes: row.notes.trim() || undefined,
    email: row.email.trim(),
    phone: normalizePhoneInput(row.phone.trim()),
    isPrimary: row.isPrimary,
  };
}

export function formFromCustomer(customer: {
  customerType: CustomerInput["customerType"];
  name: string;
  taxId: string;
  phone: string;
  email: string;
  addressLine: string;
  province: string;
  shortName?: string | null;
  website?: string | null;
  notes?: string | null;
}): CustomerFormState {
  return {
    customerType: customer.customerType,
    name: customer.name,
    taxId: customer.taxId,
    phone: phoneForForm(customer.phone),
    email: customer.email,
    addressLine: customer.addressLine,
    province: customer.province,
    shortName: customer.shortName ?? "",
    website: customer.website ?? "",
    notes: customer.notes ?? "",
  };
}

export function validateCustomerForm(form: CustomerFormState): Partial<Record<keyof CustomerFormState, string>> {
  const errors: Partial<Record<keyof CustomerFormState, string>> = {};
  if (!form.name.trim()) errors.name = "Nhập tên khách hàng.";
  const taxErr = validateTaxIdField(form.taxId);
  if (taxErr) errors.taxId = taxErr;
  const phoneErr = validatePhoneField(form.phone);
  if (phoneErr) errors.phone = phoneErr;
  if (form.email.trim()) {
    const emailErr = validateEmailField(form.email);
    if (emailErr) errors.email = emailErr;
  }
  const provinceErr = validateProvinceField(form.province);
  if (provinceErr) errors.province = provinceErr;
  if (!form.addressLine.trim()) errors.addressLine = "Nhập địa chỉ.";
  const websiteErr = validateWebsiteField(form.website);
  if (websiteErr) errors.website = websiteErr;
  return errors;
}

export function buildCustomerPayload(form: CustomerFormState): CustomerInput {
  const shortName = form.shortName?.trim();
  const website = form.website?.trim();
  return {
    customerType: form.customerType,
    name: form.name.trim(),
    taxId: form.taxId.trim(),
    phone: normalizePhoneInput(form.phone.trim()),
    email: form.email.trim(),
    addressLine: form.addressLine.trim(),
    province: form.province.trim(),
    notes: form.notes?.trim() || undefined,
    shortName: shortName || undefined,
    website: website || undefined,
  };
}

export type { ContactFormFieldKey };
