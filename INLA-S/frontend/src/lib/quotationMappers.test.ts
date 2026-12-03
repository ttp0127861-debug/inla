import { describe, expect, it } from "vitest";
import { mapQuotationLineItemSalesFromApi } from "./quotationMappers";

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
