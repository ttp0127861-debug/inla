import type { ApiCustomer } from "../../../api/customers";
import type { QuotationDraftSaveBody } from "../../../api/quotations";
import { bm02InnerDimFormatMessage, lineItemsToDraftInput } from "../../../lib/bm02LineItems";
import { attachmentsSignature, lineAttachmentsBody } from "../../../lib/quotationAttachmentUpload";
import { emptyLineItemDraft, type LineItemDraft } from "../../../lib/lineItems";

export type SalesFormState = {
  customerId: string;
  contactId: string;
  lineItems: LineItemDraft[];
  /** Chỉ nháp gửi lại (`re_submit`); không có field = không gửi lên PUT. */
  resubmitReason?: string;
};

export const emptySalesForm: SalesFormState = {
  customerId: "",
  contactId: "",
  lineItems: [emptyLineItemDraft(1)],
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
    ...(form.resubmitReason === undefined ? {} : { resubmitReason: nullIfBlank(form.resubmitReason) }),
    lineItems: lineItemsToDraftInput(form.lineItems).map((input, i) => {
      const row = form.lineItems[i]!;
      const attachments = row.salesDetailLoaded ? lineAttachmentsBody(row) : undefined;
      return attachments ? { ...input, attachments } : input;
    }),
  };
}

/** Chuẩn hóa để so sánh dirty (kể cả khi chưa đủ customer/contact). */
export function salesFormCanonical(form: SalesFormState): string {
  return JSON.stringify({
    customerId: form.customerId.trim(),
    contactId: form.contactId.trim(),
    resubmitReason: form.resubmitReason?.trim(),
    lineItems: lineItemsToDraftInput(form.lineItems),
    // Body đọc «300mm» thành null, «1.200» thành 1.2: thêm chuỗi gốc để form vẫn tính là đã sửa.
    invalidInner: bm02InnerDimFormatMessage(form.lineItems) ?? undefined,
    attachments: attachmentsSignature(form.lineItems),
  });
}