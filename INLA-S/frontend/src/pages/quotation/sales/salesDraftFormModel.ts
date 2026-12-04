import type { ApiCustomer } from "../../../api/customers";
import type { QuotationDraftSaveBody } from "../../../api/quotations";
import { lineItemsToDraftInput } from "../../../lib/bm02LineItems";
import { attachmentsSignature, lineAttachmentsBody } from "../../../lib/quotationAttachmentUpload";
import { emptyLineItemDraft, type LineItemDraft } from "../../../lib/lineItems";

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

export function salesBodyFromForm(form: SalesFormState): QuotationDraftSaveBody {
  const customerId = form.customerId.trim();
  const contactId = form.contactId.trim();
  if (!customerId || !contactId) {
    throw new Error("Chọn khách hàng và người liên hệ.");
  }
  return {
    customerId,
    contactId,
    lineItems: lineItemsToDraftInput(form.lineItems).map((input, i) => {
      const row = form.lineItems[i]!;
      const attachments = row.salesDetailLoaded ? lineAttachmentsBody(row) : undefined;
      return attachments ? { ...input, attachments } : input;
    }),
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
    lineItems: lineItemsToDraftInput(form.lineItems),
    attachments: attachmentsSignature(form.lineItems),
    printingDescription: form.printingDescription.trim(),
    deliveryLocation: form.deliveryLocation.trim(),
    desiredDeliveryTime: form.desiredDeliveryTime.trim(),
    salesNote: form.salesNote.trim(),
    additionalRequirements: form.additionalRequirements.trim(),
  });
}