import type { ApiCustomer } from "../../../api/customers";
import type { QuotationSalesDraftBody } from "../../../api/quotations";
import { emptyLineItemDraft, lineItemsToInput, type LineItemDraft } from "../../../lib/lineItems";

export type SalesFormState = {
  customerId: string;
  contactId: string;
  lineItems: LineItemDraft[];
  printingDescription: string;
  deliveryLocation: string;
  desiredDeliveryTime: string;
  salesNote: string;
  additionalRequirements: string;
};

export const emptySalesForm: SalesFormState = {
  customerId: "",
  contactId: "",
  lineItems: [emptyLineItemDraft(1)],
  printingDescription: "",
  deliveryLocation: "",
  desiredDeliveryTime: "",
  salesNote: "",
  additionalRequirements: "",
};

export function customerComboboxLabel(customer: ApiCustomer): string {
  return `${customer.name} (${customer.code})`;
}

export function nullIfBlank(value: string): string | null {
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}

export function salesBodyFromForm(form: SalesFormState): QuotationSalesDraftBody {
  const customerId = form.customerId.trim();
  const contactId = form.contactId.trim();
  if (!customerId || !contactId) {
    throw new Error("Chọn khách hàng và người liên hệ.");
  }
  return {
    customerId,
    contactId,
    lineItems: lineItemsToInput(form.lineItems),
    printingDescription: nullIfBlank(form.printingDescription),
    deliveryLocation: nullIfBlank(form.deliveryLocation),
    desiredDeliveryTime: nullIfBlank(form.desiredDeliveryTime),
    salesNote: nullIfBlank(form.salesNote),
    additionalRequirements: nullIfBlank(form.additionalRequirements),
  };
}

/** Chuẩn hóa để so sánh dirty (kể cả khi chưa đủ customer/contact). */
export function salesFormCanonical(form: SalesFormState): string {
  return JSON.stringify({
    customerId: form.customerId.trim(),
    contactId: form.contactId.trim(),
    lineItems: lineItemsToInput(form.lineItems),
    printingDescription: form.printingDescription.trim(),
    deliveryLocation: form.deliveryLocation.trim(),
    desiredDeliveryTime: form.desiredDeliveryTime.trim(),
    salesNote: form.salesNote.trim(),
    additionalRequirements: form.additionalRequirements.trim(),
  });
}