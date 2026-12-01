export const CUSTOMER_NAME_MAX = 256;
export const CUSTOMER_OPTIONAL_TEXT_MAX = 256;
export const CUSTOMER_LONG_TEXT_MAX = 4000;

const CUSTOMER_PHONE_PATTERN = /^\d{1,16}$/;

export function validateCustomerPhoneField(phone: string): string | undefined {
  if (phone === "") return undefined;
  if (!CUSTOMER_PHONE_PATTERN.test(phone)) return "Số điện thoại gồm 1 đến 16 chữ số.";
  return undefined;
}

export function validateTaxIdField(taxId: string): string | undefined {
  const trimmed = taxId.trim();
  if (!trimmed) return "Nhập mã số thuế.";
  if (!/^\d{10}$|^\d{13}$/.test(trimmed)) return "Mã số thuế gồm 10 hoặc 13 chữ số.";
  return undefined;
}