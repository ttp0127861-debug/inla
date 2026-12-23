import { describe, expect, it } from "vitest";
import type { LineItemFlatView, QuotationDetailLineItem, QuotationDetailResponse } from "../api/quotations";
import { formatLineDimensions as lineContextFormat } from "../pages/quotation/lineContext";
import { mapQuotationLineItemSalesFromApi } from "./quotationMappers";
import {
  formatLineDimensions,
  formatLineOuterDimensions,
  formatLineItemsSummary,
  bm02LineItemFromApi,
  bm02ViewLayerCount,
  emptyBm02LineItemDraft,
  firstInvalidBm02SummaryStep,
  fluteAfterLayerChange,
  fluteOptionsForLayer,
  invalidFieldsForBm02Row,
  lineItemsFromDetail,
  lineItemsToDraftInput,
  bm02InnerDimFormatMessage,
  lineItemsToInput,
  mergeLineSalesDetailIntoRow,
  paperStructureLayersComplete,
  paperStructureLayersFromNote,
  paperStructureNoteFromLayers,
  paperStructureNoteFromSales,
  paperStructureValuesForLayer,
  bm02DraftSaveBlockedMessage,
  validateBm02LineItemDrafts,
} from "./bm02LineItems";
import { mockLineItemSales, validBm02Row } from "../test/bm02Fixtures";
import type { Bm02LineItemDraft } from "./bm02LineItems";

describe("mergeLineSalesDetailIntoRow", () => {
  it("merges lazy GET sales fields into draft row", () => {
    const row = emptyBm02LineItemDraft(1);
    const merged = mergeLineSalesDetailIntoRow(row, mockLineItemSales(1, { boxStyle: "Hộp nắp gài", deliveryLocation: "Hà Nội" }));
    expect(merged.boxStyle).toBe("Hộp nắp gài");
    expect(merged.deliveryLocation).toBe("Hà Nội");
  });

  it("fills draft paper columns from GET sales paperStructure1..N and ignores a note on that payload", () => {
    const row = { ...emptyBm02LineItemDraft(1), layerCount: "2", paperStructureNote: "chuỗi technical spec" };
    const sales = mapQuotationLineItemSalesFromApi({
      lineNumber: 1,
      paperStructure1: "Hộp Duplex 150 g",
      paperStructure2: "  Sóng T 115 g/m²  ",
      paperStructure3: "không hiện vì chỉ 2 lớp",
      paperStructureNote: "không đọc field này",
    });
    const merged = mergeLineSalesDetailIntoRow(row, sales);
    expect(merged.paperStructureNote).toBe("Hộp Duplex 150 g\nSóng T 115 g/m²");
    expect(paperStructureLayersFromNote(merged.paperStructureNote, "2")).toEqual([
      "Hộp Duplex 150 g",
      "Sóng T 115 g/m²",
    ]);
    expect(merged).not.toHaveProperty("paperStructure1");
  });

  it("keeps one empty cell per null or blank sales layer, and leaves the note when the layer count is not 2, 3, 5, or 7", () => {
    const three = mergeLineSalesDetailIntoRow(
      { ...emptyBm02LineItemDraft(1), layerCount: "3", paperStructureNote: "cũ" },
      mockLineItemSales(1, {
        paperStructure1: "L1",
        paperStructure2: "   ",
        paperStructure3: null,
        paperStructure4: "L4",
      }),
    );
    expect(paperStructureLayersFromNote(three.paperStructureNote, "3")).toEqual(["L1", "", ""]);
    expect(paperStructureNoteFromSales(mockLineItemSales(1, {
      paperStructure1: "L1",
      paperStructure2: "L2",
      paperStructure3: "L3",
      paperStructure4: "L4",
      paperStructure5: "L5",
      paperStructure6: "L6",
      paperStructure7: "L7",
    }), "5")).toBe("L1\nL2\nL3\nL4\nL5");
    expect(paperStructureNoteFromSales(mockLineItemSales(1, {
      paperStructure1: "L1",
      paperStructure2: "L2",
      paperStructure3: "L3",
      paperStructure4: "L4",
      paperStructure5: "L5",
      paperStructure6: "L6",
      paperStructure7: "L7",
    }), "7")).toBe("L1\nL2\nL3\nL4\nL5\nL6\nL7");
    const invalid = mergeLineSalesDetailIntoRow(
      { ...emptyBm02LineItemDraft(1), layerCount: "4", paperStructureNote: "giữ nguyên" },
      mockLineItemSales(1, { paperStructure1: "L1" }),
    );
    expect(invalid.paperStructureNote).toBe("giữ nguyên");
    expect(paperStructureNoteFromSales(mockLineItemSales(1), "6")).toBeNull();
  });
});

describe("paper structure columns for the sales view", () => {
  it("maps GET sales paperStructure1..7 and treats blank text as null", () => {
    const sales = mapQuotationLineItemSalesFromApi({
      lineNumber: 1,
      paperStructure1: "  Kraft  ",
      paperStructure2: "   ",
      paperStructure3: null,
      paperStructureNote: "không đọc field này",
    });
    expect(sales.paperStructure1).toBe("Kraft");
    expect(sales.paperStructure2).toBeNull();
    expect(sales.paperStructure3).toBeNull();
    expect(sales).not.toHaveProperty("paperStructureNote");
  });

  it("returns one column per valid layer and null for every other count", () => {
    const sales = mockLineItemSales(1, {
      paperStructure1: "L1",
      paperStructure2: "L2",
      paperStructure3: " ",
      paperStructure4: "L4",
      paperStructure5: "L5",
      paperStructure6: "L6",
      paperStructure7: "L7",
    });
    expect(paperStructureValuesForLayer(sales, "2")).toEqual(["L1", "L2"]);
    expect(paperStructureValuesForLayer(sales, "3")).toEqual(["L1", "L2", "—"]);
    expect(paperStructureValuesForLayer(sales, "5")).toEqual(["L1", "L2", "—", "L4", "L5"]);
    expect(paperStructureValuesForLayer(sales, "7")).toEqual(["L1", "L2", "—", "L4", "L5", "L6", "L7"]);
    expect(bm02ViewLayerCount("3")).toBe(3);
    for (const layerCount of ["", "1", "4", "6", "8", "3.0", "abc", "null"]) {
      expect(paperStructureValuesForLayer(sales, layerCount)).toBeNull();
      expect(bm02ViewLayerCount(layerCount)).toBeNull();
    }
  });
});

describe("draft paper structure and flute", () => {
  it("starts a new row at 3 layers and flute T", () => {
    const row = emptyBm02LineItemDraft(1);
    expect(row.layerCount).toBe("3");
    expect(row.fluteType).toBe("T");
    expect(fluteOptionsForLayer("3")).toEqual(["T", "E", "B", "C", "A"]);
  });

  it("lists flute codes without the word sóng and resets to the first option", () => {
    expect(fluteOptionsForLayer("2")).toEqual(["T", "E", "B", "C", "A"]);
    expect(fluteOptionsForLayer("5")).toEqual(["BT", "BE", "BC", "AB"]);
    expect(fluteOptionsForLayer("7")).toEqual(["CTE", "CBE", "ATE", "ABE"]);
    expect(fluteAfterLayerChange("E", "2")).toBe("E");
    expect(fluteAfterLayerChange("E", "5")).toBe("BT");
    expect(fluteAfterLayerChange("BT", "7")).toBe("CTE");
    expect(fluteAfterLayerChange("CTE", "3")).toBe("T");
  });

  it("splits the technical-spec note into one layer per column and joins it back", () => {
    expect(paperStructureLayersFromNote("Kraft\nMedium\nLót", "3")).toEqual(["Kraft", "Medium", "Lót"]);
    expect(paperStructureLayersFromNote("Kraft", "2")).toEqual(["Kraft", ""]);
    expect(paperStructureLayersFromNote("Kraft\n \nLót", "3")?.[1]).toBe(" ");
    expect(paperStructureLayersComplete("Kraft\n \nLót", "3")).toBe(false);
    expect(paperStructureLayersComplete("Kraft\nMedium\nLót", "3")).toBe(true);
    expect(paperStructureLayersFromNote("Kraft", "4")).toBeNull();
    expect(paperStructureNoteFromLayers(["Kraft", "Medium"])).toBe("Kraft\nMedium");
  });
});

describe("bm02 validation", () => {
  it("cân nặng/TC/bục/nén sai kiểu bị đánh dấu lỗi", () => {
    const base = emptyBm02LineItemDraft(1);
    for (const bad of ["0", "12,5", "abc", "250g"]) {
      expect(invalidFieldsForBm02Row({ ...base, productWeightG: bad })).toContain("productWeightG");
    }
    expect(invalidFieldsForBm02Row({ ...base, productWeightG: "250" })).not.toContain("productWeightG");
    expect(invalidFieldsForBm02Row({ ...base, burstWithDriverNote: "abc" })).toContain("burstWithDriverNote");
    expect(invalidFieldsForBm02Row({ ...base, compressionStrengthNote: "1,5" })).toContain("compressionStrengthNote");
    expect(invalidFieldsForBm02Row({ ...base, burstWithDriverNote: "12.5" })).not.toContain("burstWithDriverNote");
    const wet = { ...base, moistureResistance: "x", moistureResistanceTc: "30s" };
    expect(invalidFieldsForBm02Row(wet)).toContain("moistureResistanceTc");
  });

  it("flags missing required summary fields", () => {
    const row = emptyBm02LineItemDraft(1);
    expect(firstInvalidBm02SummaryStep(row)).toBe("itemName");
    expect(invalidFieldsForBm02Row(row)).toContain("itemName");
  });

  it("banner lưu nháp nêu SKU và mọi field thiếu, không chỉ field đầu", () => {
    const row = {
      ...validBm02Row(2),
      productionVolume: "",
      outerCoating: "Phủ ngoài L2",
      outerCoatingTc: "",
    };
    expect(bm02DraftSaveBlockedMessage(validateBm02LineItemDrafts([row]))).toBe(
      "SKU dòng 2: thiếu/sai Sản lượng, TC lớp phủ ngoài.",
    );
    expect(bm02DraftSaveBlockedMessage([{ lineNumber: 2, fields: [] }])).toBe(
      "Sửa lỗi BM02 trước khi lưu nháp.",
    );
  });

  it("validateBm02LineItemDrafts reports only invalid lines", () => {
    const valid = validBm02Row(1);
    const invalid = emptyBm02LineItemDraft(2);
    const errors = validateBm02LineItemDrafts([valid, invalid]);
    expect(errors).toHaveLength(1);
    expect(errors[0]?.lineNumber).toBe(2);
  });

  it("dòng chưa tải chi tiết: chỉ kiểm phần tóm tắt; tải rồi thì kiểm đủ", () => {
    const unloaded = { ...validBm02Row(1), salesDetailLoaded: false, deliveryLocation: "", boxStyle: "" };
    expect(validateBm02LineItemDrafts([unloaded])).toEqual([]);
    expect(validateBm02LineItemDrafts([{ ...unloaded, itemName: "" }])).toEqual([{ lineNumber: 1, fields: ["itemName"] }]);
    const loaded = { ...unloaded, salesDetailLoaded: true };
    expect(validateBm02LineItemDrafts([loaded])[0]?.fields).toEqual(["boxStyle", "deliveryLocation"]);
  });
});

describe("bm02LineItemFromApi", () => {
  it("maps flat line item summary", () => {
    const item: QuotationDetailLineItem = {
      lineNumber: 1,
      itemName: "Thùng X",
      fluteType: "eb",
      quantity: 500,
      quantityUnit: "cai",
      productionVolume: 500,
      productionVolumeUnit: "cai",
      layerCount: 3,
    };
    const draft = bm02LineItemFromApi(item);
    expect(draft.itemName).toBe("Thùng X");
    expect(draft.fluteType).toBe("eb");
    expect(draft.quantity).toBe("500");
  });
});

describe("lineItemsFromDetail", () => {
  it("falls back to legacy salesData single row", () => {
    const detail = {
      lineItems: [],
      salesData: { boxType: "Legacy box", fluteType: "BC", quantityPieces: 10 },
    } as unknown as QuotationDetailResponse;
    const rows = lineItemsFromDetail(detail);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.itemName).toBe("Legacy box");
  });
});

describe("lineItemsToInput", () => {
  it("maps valid draft to API input shape", () => {
    const row = validBm02Row(1);
    const inputs = lineItemsToInput([row]);
    expect(inputs).toHaveLength(1);
    expect(inputs[0]?.itemName).toBe("Thùng carton A");
    expect(inputs[0]?.quantity).toBe(1000);
    expect(inputs[0]?.paperStructureNote).toBe("Kraft\nMedium\nLót");
  });
});
describe("lineItemsToInput lọt lòng/phủ bì một phần", () => {
  it("giữ từng chiều lọt lòng khi chỉ nhập 1–2 ô", () => {
    const row = { ...validBm02Row(1), innerLengthMm: "100", innerWidthMm: "", innerHeightMm: "" };
    const [out] = lineItemsToInput([row]);
    expect(out?.innerLengthMm).toBe(100);
    expect(out?.innerWidthMm).toBeUndefined();
    const [two] = lineItemsToInput([{ ...row, innerWidthMm: "50" }]);
    expect(two?.innerLengthMm).toBe(100);
    expect(two?.innerWidthMm).toBe(50);
    expect(two?.innerHeightMm).toBeUndefined();
  });
});
describe("hiển thị lọt lòng/phủ bì một phần", () => {
  const base = { lineNumber: 1 } as LineItemFlatView;
  it("formatLineDimensions in 1 và 2 chiều", () => {
    expect(formatLineDimensions({ ...base, innerLengthMm: 100 })).toBe("100×—×—");
    expect(formatLineDimensions({ ...base, innerLengthMm: 100, innerHeightMm: 30 })).toBe("100×—×30");
    expect(formatLineDimensions({ ...base, outerWidthMm: 5 })).toBe("phủ —×5×—");
  });
  it("lọt lòng một phần + phủ bì đủ không trộn chiều", () => {
    const item = {
      ...base,
      lengthMm: 10,
      widthMm: 20,
      heightMm: 30,
      innerLengthMm: 100,
      outerLengthMm: 10,
      outerWidthMm: 20,
      outerHeightMm: 30,
    };
    expect(formatLineDimensions(item)).toBe("100×—×— · phủ 10×20×30");
    expect(formatLineItemsSummary([item])).toContain("lọt 100×—×— · phủ 10×20×30");
  });
  it("lineContext.formatLineDimensions in 1–2 chiều", () => {
    expect(lineContextFormat({ innerLengthMm: 100 } as never)).toBe("100×—×— mm");
    expect(lineContextFormat({ innerLengthMm: 100, innerWidthMm: 50 } as never)).toBe("100×50×— mm");
  });
  it("lineItemsToInput chọn D/R/C theo cả bộ", () => {
    const row = {
      ...validBm02Row(1),
      innerLengthMm: "100",
      innerWidthMm: "",
      innerHeightMm: "",
      outerLengthMm: "10",
      outerWidthMm: "20",
      outerHeightMm: "30",
    };
    const [out] = lineItemsToInput([row]);
    expect(out?.widthMm).toBe(20);
    expect(out?.innerWidthMm).toBeUndefined();
  });
});
describe("productionVolumeUnit /đơn hàng", () => {
  it("giữ /đơn hàng khi map từ API và khi dựng input lưu nháp", () => {
    const draft = bm02LineItemFromApi({
      lineNumber: 1,
      productionVolume: 1000,
      productionVolumeUnit: "/đơn hàng",
    } as QuotationDetailLineItem);
    expect(draft.productionVolumeUnit).toBe("/đơn hàng");
    const [out] = lineItemsToDraftInput([draft]);
    expect(out!.productionVolumeUnit).toBe("/đơn hàng");
  });
});

describe("lineItemsToDraftInput", () => {
  it("giữ lineNumber, SL trống là null", () => {
    const rows = [1, 3, 7].map((n) => emptyBm02LineItemDraft(n));
    const out = lineItemsToDraftInput(rows);
    expect(out.map((r) => r.lineNumber)).toEqual([1, 3, 7]);
    expect(out[0]!.quantity).toBeNull();
    expect(out[0]!.layerCount).toBe(3);
  });

  it("phủ bì 2 ô gửi đúng 2 ô", () => {
    const [out] = lineItemsToDraftInput([
      { ...emptyBm02LineItemDraft(1), outerLengthMm: "100", outerWidthMm: "50,5" },
    ]);
    expect(out!.outerLengthMm).toBe(100);
    expect(out!.outerWidthMm).toBe(50.5);
    expect(out!.outerHeightMm).toBeNull();
  });

  it("gửi outerCoatingSpec, palletColumnStrap và includesSalesDetail", () => {
    const [out] = lineItemsToDraftInput([
      { ...emptyBm02LineItemDraft(1), outerCoating: "UV", outerCoatingTc: "30", palletColumnStrap: true },
    ]);
    expect(out!.outerCoatingSpec).toBe("30");
    expect(out!.palletColumnStrap).toBe(true);
    expect(out!.includesSalesDetail).toBe(true);
    expect(out!.boxCategory).toBe("Khác");
  });

  it("tách kết cấu giấy theo dòng, phần rỗng thành null", () => {
    const [out] = lineItemsToDraftInput([{ ...emptyBm02LineItemDraft(1), paperStructureNote: "A\nB\n\n" }]);
    expect([out!.paperStructure1, out!.paperStructure2, out!.paperStructure3, out!.paperStructure7]).toEqual([
      "A",
      "B",
      null,
      null,
    ]);
  });

  it("dòng chưa nạp sales không có key sales", () => {
    const [out] = lineItemsToDraftInput([
      { ...emptyBm02LineItemDraft(2), salesDetailLoaded: false, boxStyle: "rác", quantity: "5" },
    ]);
    expect(out!.includesSalesDetail).toBe(false);
    expect(out!.quantity).toBe(5);
    expect(Object.keys(out!)).not.toContain("boxStyle");
    expect(Object.keys(out!)).not.toContain("paperStructure1");
    expect(Object.keys(out!)).not.toContain("palletColumnStrap");
  });

  it("không gửi field đã bỏ và 'Không chống thấm / cán màng' thành null", () => {
    const [out] = lineItemsToDraftInput([{ ...emptyBm02LineItemDraft(1), moistureResistanceTc: "5", laminationTc: "x" }]);
    expect(out!.moistureResistanceTc).toBeNull();
    expect(out!.laminationSpec).toBeNull();
    expect(Object.keys(out!)).not.toContain("itemCode");
    expect(Object.keys(out!)).not.toContain("lineRemark");
  });

  it("dòng từ landing có salesDetailLoaded=false, sau merge sales là true", () => {
    const row = bm02LineItemFromApi({ lineNumber: 1, itemName: "x", quantity: 1 } as never);
    expect(row.salesDetailLoaded).toBe(false);
    expect(mergeLineSalesDetailIntoRow(row, mockLineItemSales(1)).salesDetailLoaded).toBe(true);
  });

  it("Lưu nháp gửi nguyên giá trị ngoài khoảng/độ dài, không đổi thành null", () => {
    const [out] = lineItemsToDraftInput([
      {
        ...emptyBm02LineItemDraft(1),
        quantity: "0",
        productionVolume: "0",
        productionVolumeUnit: "/tháng",
        layerCount: "4",
        innerLengthMm: "0",
        outerHeightMm: "0,0",
        itemName: "a".repeat(600),
        printColorCount: "8",
        unitsPerBundle: "0",
        bundlesPerPallet: "0",
        productWeightG: "0",
        moistureResistance: "Có",
        moistureResistanceTc: "0",
        salesLineNote: "c".repeat(5000),
        palletStackStrapped: true,
        palletStackUnstrapped: true,
        shrinkWrap: true,
        noShrinkWrap: true,
      },
    ]);
    expect(out).toMatchObject({
      quantity: 0,
      productionVolume: 0,
      productionVolumeUnit: "/tháng",
      layerCount: 4,
      innerLengthMm: 0,
      outerHeightMm: 0,
      itemName: "a".repeat(600),
      printColorCount: 8,
      unitsPerBundle: 0,
      bundlesPerPallet: 0,
      productWeightG: 0,
      moistureResistanceTc: 0,
      salesLineNote: "c".repeat(5000),
      palletStackStrapped: true,
      palletStackUnstrapped: true,
      shrinkWrap: true,
      noShrinkWrap: true,
    });
  });

  it("dòng landing null itemName/fluteType/quantity: body gửi null", () => {
    const row = bm02LineItemFromApi({ lineNumber: 1, itemName: null, fluteType: null, quantity: null } as never);
    const [out] = lineItemsToDraftInput([row]);
    expect(out!.quantity).toBeNull();
    expect(out!.itemName).toBeNull();
  });
});

describe("lineNumber ổn định", () => {
  it("lineItemsToInput giữ lineNumber của dòng", () => {
    const inputs = lineItemsToInput([validBm02Row(1), validBm02Row(3)]);
    expect(inputs.map((i) => i.lineNumber)).toEqual([1, 3]);
  });

  it("banner lưu nháp dùng thứ tự hiển thị", () => {
    const rows = [{ lineNumber: 1 }, { lineNumber: 3 }];
    expect(bm02DraftSaveBlockedMessage([{ lineNumber: 3, fields: ["quantity"] }], rows)).toBe(
      "SKU dòng 2: thiếu/sai SL.",
    );
  });
});

describe("formatLineDimensions", () => {
  const base = { lineNumber: 1 } as unknown as LineItemFlatView;
  it("chỉ có inner", () => {
    expect(formatLineDimensions({ ...base, innerLengthMm: 300, innerWidthMm: 200, innerHeightMm: 150 })).toBe("300×200×150");
  });
  it("có inner và outer", () => {
    expect(
      formatLineDimensions({
        ...base,
        innerLengthMm: 300, innerWidthMm: 200, innerHeightMm: 150,
        outerLengthMm: 310, outerWidthMm: 210, outerHeightMm: 160,
      }),
    ).toBe("300×200×150 · phủ 310×210×160");
  });
  it("legacy lengthMm", () => {
    expect(formatLineDimensions({ ...base, lengthMm: 1, widthMm: 2, heightMm: 3 })).toBe("1×2×3");
  });
  it("thiếu dữ liệu", () => {
    expect(formatLineDimensions(base)).toBe("—");
  });
});

describe("FGCODE đã bỏ (062): không gửi fgCode", () => {
  it("lưu nháp và submit không có key fgCode dù dòng cũ còn giá trị", () => {
    const row = { ...emptyBm02LineItemDraft(1), itemName: "A", fgCode: "FG-1" } as Bm02LineItemDraft;
    const [draft] = lineItemsToDraftInput([row]);
    expect(draft).not.toHaveProperty("fgCode");
    const [submit] = lineItemsToInput([row]);
    expect(submit).not.toHaveProperty("fgCode");
  });
});

describe("formatLineOuterDimensions (tab Tổng hợp)", () => {
  const base = { lineNumber: 1 } as LineItemFlatView;
  it("chỉ phủ bì, bỏ lọt lòng", () => {
    expect(
      formatLineOuterDimensions({ ...base, innerLengthMm: 417, innerWidthMm: 310, innerHeightMm: 277, outerLengthMm: 421, outerWidthMm: 314, outerHeightMm: 281 }),
    ).toBe("421×314×281");
  });
  it("chưa có phủ bì → «—» (dù có lọt lòng)", () => {
    expect(formatLineOuterDimensions({ ...base, innerLengthMm: 417, innerWidthMm: 310, innerHeightMm: 277 })).toBe("—");
  });
});

describe("lọt lòng nhập tự do (#285)", () => {
  it.each(["300mm", "~300", "300±2", "1.200", "1.200.000"])("«%s» bị báo lỗi và chặn lưu", (bad) => {
    for (const key of ["innerLengthMm", "innerWidthMm", "innerHeightMm"] as const) {
      const row = { ...validBm02Row(1), innerLengthMm: "", innerWidthMm: "", innerHeightMm: "", [key]: bad };
      expect(invalidFieldsForBm02Row(row)).toEqual(["innerDimensions", key]);
      expect(firstInvalidBm02SummaryStep(row)).toBe("innerDimensions");
      expect(bm02InnerDimFormatMessage([row])).toContain(`«${bad}»`);
    }
  });

  it.each(["", "  ", "300", "300,5", "300.5", "0.125"])("«%s» hợp lệ", (ok) => {
    const row = { ...validBm02Row(1), innerLengthMm: "", innerWidthMm: "", innerHeightMm: ok };
    expect(invalidFieldsForBm02Row(row)).toEqual([]);
    expect(bm02InnerDimFormatMessage([row])).toBeNull();
  });
});
