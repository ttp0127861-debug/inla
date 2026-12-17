import { describe, expect, it } from "vitest";
import { mapQuotationDetailResponse, mapQuotationLineItemSalesFromApi } from "./quotationMappers";
import { lineItemsFromDetail, lineItemsToDraftInput } from "./bm02LineItems";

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

  it("màn sửa: ô SL trống, Lưu nháp lại gửi SL null", () => {
    const rows = lineItemsFromDetail(mapQuotationDetailResponse(landing(null)));
    expect(rows[0]!.quantity).toBe("");
    expect(lineItemsToDraftInput(rows)[0]!.quantity).toBeNull();
  });

  it("nháp đã lưu SL = 0: đọc lại thành \"0\" và Lưu nháp gửi lại 0", () => {
    const rows = lineItemsFromDetail(mapQuotationDetailResponse(landing(0)));
    expect(rows[0]!.quantity).toBe("0");
    expect(lineItemsToDraftInput(rows)[0]!.quantity).toBe(0);
  });

  it("quantity có giá trị vẫn đọc đúng", () => {
    expect(lineItemsFromDetail(mapQuotationDetailResponse(landing(12)))[0]!.quantity).toBe("12");
  });
});

describe("mapQuotationDetailResponse: chi phí R&D trên dòng tóm tắt (QUO-08)", () => {
  const landing = (extra: Record<string, unknown>) => ({
    quotation: { code: "QUO-261204-123-01", workflowStatus: "executor_consolidation" },
    lineItems: [{ lineNumber: 1, itemName: "A", fluteType: "B", quantity: 10, ...extra }],
  });

  it("giữ printingPlateCost / dieCost từ API", () => {
    expect(mapQuotationDetailResponse(landing({ printingPlateCost: 1500001, dieCost: 250001 })).lineItems?.[0]).toMatchObject({
      printingPlateCost: 1500001,
      dieCost: 250001,
    });
  });

  it("R&D chưa nhập → null", () => {
    expect(mapQuotationDetailResponse(landing({ printingPlateCost: null, dieCost: null })).lineItems?.[0]).toMatchObject({
      printingPlateCost: null,
      dieCost: null,
    });
  });
});

describe("mapQuotationDetailResponse: clonedFromCode", () => {
  const wrap = (q: Record<string, unknown>) => ({ quotation: { code: "QUO-261217-111-002", workflowStatus: "draft", ...q }, lineItems: [] });

  it("giữ mã nguồn (camelCase hoặc snake_case)", () => {
    expect(mapQuotationDetailResponse(wrap({ clonedFromCode: "QUO-261201-963-001" })).quotation.clonedFromCode).toBe("QUO-261201-963-001");
    expect(mapQuotationDetailResponse(wrap({ cloned_from_code: "QUO-261201-963-001" })).quotation.clonedFromCode).toBe("QUO-261201-963-001");
  });

  it("không có thì null", () => {
    expect(mapQuotationDetailResponse(wrap({})).quotation.clonedFromCode).toBeNull();
  });
});
