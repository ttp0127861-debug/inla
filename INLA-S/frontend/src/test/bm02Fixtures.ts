import type { QuotationLineItemSales } from "../api/quotations";
import { emptyBm02LineItemDraft, type Bm02LineItemDraft } from "../lib/bm02LineItems";

export const TEST_QUOTATION_CODE = "QUO-260101-963-01";

/** Hàng tối thiểu để expand và sửa field trên summary (draft). */
/** Đủ field để `invalidFieldsForBm02Row` trống (tab validation). */
export function validBm02Row(lineNumber = 1): Bm02LineItemDraft {
  return {
    ...summaryReadyBm02Row(lineNumber),
    innerLengthMm: "100",
    innerWidthMm: "100",
    innerHeightMm: "100",
    boxStyle: "Hộp đáy bật",
    paperStructureNote: "Kraft\nMedium\nLót",
    productWeightG: "120",
    burstWithDriverNote: "ok",
    compressionStrengthNote: "ok",
    unitsPerBundle: "10",
    deliveryLocation: "TP.HCM",
    outerCoating: "Không phủ",
    outerCoatingTc: "—",
  };
}

export function summaryReadyBm02Row(lineNumber = 1): Bm02LineItemDraft {
  return {
    ...emptyBm02LineItemDraft(lineNumber),
    itemName: "Thùng carton A",
    fluteType: "B",
    quantity: "1000",
    productionVolume: "1000",
    outerLengthMm: "300",
    outerWidthMm: "200",
    outerHeightMm: "150",
  };
}

export function mockLineItemSales(lineNumber: number, overrides: Partial<QuotationLineItemSales> = {}): QuotationLineItemSales {
  return {
    lineNumber,
    boxCategory: "Khác",
    boxStyle: "Kiểu từ API",
    paperStructure1: "Kraft",
    paperStructure2: "Medium",
    paperStructure3: "Lót",
    ...overrides,
  };
}