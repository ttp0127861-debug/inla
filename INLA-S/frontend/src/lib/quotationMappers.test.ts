import { describe, expect, it } from "vitest";
import { mapQuotationDetailResponse, mapQuotationLineItemSalesFromApi } from "./quotationMappers";
import { lineItemsFromDetail, validateBm02DraftFormat } from "./bm02LineItems";

describe("mapQuotationLineItemSalesFromApi attachments", () => {
  it("maps attachments array", () => {
    const sales = mapQuotationLineItemSalesFromApi({
      lineNumber: 2,
      attachments: [{ id: "a1", fileName: "x.png", storageKey: "k", fileSizeBytes: 5, section: "sales" }, null],
    });
    expect(sales.attachments).toHaveLength(1);
    expect(sales.attachments[0]).toMatchObject({ id: "a1", fileName: "x.png", fileSizeBytes: 5 });
  });

  it("defaults to [] when missing or not an array", () => {
    expect(mapQuotationLineItemSalesFromApi({ lineNumber: 1 }).attachments).toEqual([]);
    expect(mapQuotationLineItemSalesFromApi({ lineNumber: 1, attachments: "x" }).attachments).toEqual([]);
  });
});

describe("mapQuotationDetailResponse: nháp để trống SL", () => {
  const landing = (quantity: unknown) => ({
    quotation: { code: "QUO-261204-123-01", workflowStatus: "draft" },
    lineItems: [{ lineNumber: 1, itemName: "A", fluteType: "", quantity, quantityUnit: "/đơn hàng" }],
  });

  it("quantity null giữ null, không đổi thành 0", () => {
    expect(mapQuotationDetailResponse(landing(null)).lineItems?.[0]).toMatchObject({ quantity: null });
  });

  it("màn sửa: ô SL trống và Lưu nháp không bị chặn vì sai định dạng SL", () => {
    const rows = lineItemsFromDetail(mapQuotationDetailResponse(landing(null)));
    expect(rows[0]!.quantity).toBe("");
    expect(validateBm02DraftFormat(rows)).toEqual([]);
  });

  it("quantity có giá trị vẫn đọc đúng", () => {
    expect(lineItemsFromDetail(mapQuotationDetailResponse(landing(12)))[0]!.quantity).toBe("12");
  });
});
