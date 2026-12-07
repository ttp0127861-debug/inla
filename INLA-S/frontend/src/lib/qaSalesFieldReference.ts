import type { LineItem, QuotationLineItemSales } from "../api/quotations";
import { paperStructureValuesForLayer } from "./bm02LineItems";

export type QaSalesFieldKey =
  | "runBurstStandard"
  | "runCompressionStandard"
  | "runWeightLimitStandard"
  | "runEdgeCrushStandard"
  | "runMoistureResistance"
  | "runQaNote";

const FIELD_LABELS: Record<QaSalesFieldKey, string> = {
  runBurstStandard: "Bục",
  runCompressionStandard: "Nén",
  runWeightLimitStandard: "Trọng lượng",
  runEdgeCrushStandard: "Nén cạnh (kgf/10cm)",
  runMoistureResistance: "Chống thấm",
  runQaNote: "Ghi chú",
};

function burstFromSales(sales: QuotationLineItemSales | null | undefined, line: LineItem | null | undefined): string {
  const withDriver = sales?.burstWithDriverNote?.trim() ?? line?.burstWithDriverNote?.trim() ?? "";
  const withoutDriver = line?.burstWithoutDriverNote?.trim() ?? "";
  const parts = [withDriver, withoutDriver].filter(Boolean);
  return parts.join(" / ");
}

function textOrEmpty(value: string | number | null | undefined): string {
  if (value == null) return "";
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return String(value).trim();
}

/** Sales BM02 «Sóng» trên dòng — từ summary line (GET sales detail không map riêng). */
export function salesReferenceForFluteKind(
  _sales: QuotationLineItemSales | null | undefined,
  line: LineItem | null | undefined,
): string {
  return textOrEmpty(line?.fluteType);
}

/** Sales reference text for QA field popover / inline hint. */
export function salesReferenceForQaField(
  fieldKey: QaSalesFieldKey,
  sales: QuotationLineItemSales | null | undefined,
  line: LineItem | null | undefined,
): string {
  switch (fieldKey) {
    case "runBurstStandard":
      return burstFromSales(sales, line);
    case "runCompressionStandard":
      return textOrEmpty(sales?.compressionStrengthNote ?? line?.compressionStrengthNote);
    case "runQaNote":
      return textOrEmpty(line?.paperStructureNote ?? sales?.salesLineNote);
    case "runWeightLimitStandard":
      return textOrEmpty(sales?.productWeightG ?? line?.productWeightG);
    case "runMoistureResistance": {
      // Dùng chung cho Chống thấm và TC chống thấm: «Chống thấm 2 mặt — 140».
      const moisture = textOrEmpty(sales?.moistureResistance ?? line?.moistureResistance);
      const tc = sales ? sales.moistureResistanceTc : line?.moistureResistanceTc;
      return [moisture, textOrEmpty(tc)].filter(Boolean).join(" — ");
    }
    default:
      return "";
  }
}

export function qaSalesFieldLabel(fieldKey: QaSalesFieldKey): string {
  return FIELD_LABELS[fieldKey];
}

/**
 * ⓘ cạnh mỗi «Kết cấu giấy {n}»: kết cấu khách yêu cầu `paperStructure1..N` của Sales, kèm nhãn lớp.
 * Mọi kết cấu cùng nội dung.
 */
export function salesReferenceForPaperStructures(
  sales: QuotationLineItemSales | null | undefined,
  layerCount: number | null | undefined,
): string {
  const values = paperStructureValuesForLayer(sales, layerCount == null ? "" : String(layerCount));
  if (!values || !sales) return "";
  return values.map((value, index) => `Lớp ${index + 1}: ${value}`).join(" · ");
}
