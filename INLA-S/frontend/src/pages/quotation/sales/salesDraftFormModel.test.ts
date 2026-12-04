import { describe, expect, it } from "vitest";
import { stageSalesAttachments } from "../../../lib/quotationAttachmentUpload";
import { summaryReadyBm02Row } from "../../../test/bm02Fixtures";
import {
  customerComboboxLabel,
  emptySalesForm,
  nullIfBlank,
  salesBodyFromForm,
  salesFormCanonical,
  type SalesFormState,
} from "./salesDraftFormModel";

function formWithIds(overrides: Partial<SalesFormState> = {}): SalesFormState {
  return {
    ...emptySalesForm,
    customerId: "cust-1",
    contactId: "contact-1",
    lineItems: [summaryReadyBm02Row(1)],
    ...overrides,
  };
}

describe("salesDraftFormModel", () => {
  it("nullIfBlank returns null for whitespace-only and trims the rest", () => {
    expect(nullIfBlank("  ")).toBeNull();
    expect(nullIfBlank("")).toBeNull();
    expect(nullIfBlank("  note  ")).toBe("note");
  });

  it("customerComboboxLabel is name then code", () => {
    expect(customerComboboxLabel({ name: "HEINEKEN", code: "KH-000053" } as never)).toBe(
      "HEINEKEN (KH-000053)",
    );
  });

  it("salesFormCanonical is stable for the same logical form", () => {
    const a = formWithIds();
    const b = formWithIds();
    expect(salesFormCanonical(a)).toBe(salesFormCanonical(b));
  });

  it("salesFormCanonical treats surrounding spaces as the same value", () => {
    const a = formWithIds({ salesNote: "alpha", customerId: " cust-1 " });
    const b = formWithIds({ salesNote: "  alpha  ", customerId: "cust-1" });
    expect(salesFormCanonical(a)).toBe(salesFormCanonical(b));
  });

  it("salesFormCanonical changes when trimmed fields differ", () => {
    const a = formWithIds({ salesNote: "alpha" });
    const b = formWithIds({ salesNote: "beta" });
    expect(salesFormCanonical(a)).not.toBe(salesFormCanonical(b));
  });

  it("salesBodyFromForm maps blank optional strings to null", () => {
    const body = salesBodyFromForm(formWithIds({ salesNote: "  ", printingDescription: "Mô tả" }));
    expect(body.customerId).toBe("cust-1");
    expect(body.contactId).toBe("contact-1");
    expect(Object.keys(body).sort()).toEqual([
      "additionalRequirements",
      "contactId",
      "customerId",
      "deliveryLocation",
      "desiredDeliveryTime",
      "lineItems",
      "printingDescription",
      "salesNote",
    ]);
    expect(body.salesNote).toBeNull();
    expect(body.printingDescription).toBe("Mô tả");
    expect(body.lineItems.length).toBe(1);
    const trimmed = salesBodyFromForm(formWithIds({ customerId: "  cust-1  ", contactId: "  contact-1 " }));
    expect(trimmed.customerId).toBe("cust-1");
    expect(trimmed.contactId).toBe("contact-1");
  });

  it("salesBodyFromForm throws when customer or contact missing", () => {
    expect(() => salesBodyFromForm(formWithIds({ customerId: "" }))).toThrow(/khách hàng/);
    expect(() => salesBodyFromForm(formWithIds({ contactId: " " }))).toThrow(/khách hàng/);
  });

  it("salesFormCanonical: nạp existing không đổi chữ ký; staged/removed thì đổi", () => {
    const base = formWithIds();
    const row = base.lineItems[0]!;
    const loaded = formWithIds({
      lineItems: [{ ...row, attachments: { ...row.attachments, existing: [{ fileName: "a.png" } as never] } }],
    });
    expect(salesFormCanonical(loaded)).toBe(salesFormCanonical(base));
    const file = new File(["x"], "b.png", { type: "image/png" });
    const staged = stageSalesAttachments(row.attachments, [file]).attachments;
    expect(salesFormCanonical(formWithIds({ lineItems: [{ ...row, attachments: staged }] }))).not.toBe(
      salesFormCanonical(base),
    );
    const removed = { ...row.attachments, removedStorageKeys: ["k"] };
    expect(salesFormCanonical(formWithIds({ lineItems: [{ ...row, attachments: removed }] }))).not.toBe(
      salesFormCanonical(base),
    );
  });

  it("salesBodyFromForm gắn attachments của dòng đã nạp sales; dòng chưa nạp thì không", () => {
    const row = formWithIds().lineItems[0]!;
    const file = new File(["x"], "b.png", { type: "image/png" });
    const staged = stageSalesAttachments(row.attachments, [file]).attachments;
    const loaded = salesBodyFromForm(formWithIds({ lineItems: [{ ...row, attachments: staged }] }));
    expect(loaded.lineItems[0]!.attachments).toEqual([{ fileName: "b.png", mimeType: "image/png", size: 1 }]);
    const notLoaded = salesBodyFromForm(
      formWithIds({ lineItems: [{ ...row, salesDetailLoaded: false, attachments: staged }] }),
    );
    expect(notLoaded.lineItems[0]).not.toHaveProperty("attachments");
  });
});