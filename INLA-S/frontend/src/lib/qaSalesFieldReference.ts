import type { LineItem, QuotationLineItemSales } from "../api/quotations";
import type { QaLinePayload } from "./qaRndLineData";

export type QaSalesFieldKey =
  | "qualityAssessmentResult"
  | "qaNote"
  | "burstStandard"
  | "compressionStandard"
  | "weightLimitStandard"
  | "kcgStandard"
  | "edgeCrushStandard"
  | "slipAngleStandard"
  | "waterproofStandard"
  | "kcgQaSxProposal1"
  | "runBurstStandard"
  | "runCompressionStandard"
  | "runWeightLimitStandard"
  | "runEdgeCrushStandard"
  | "runKcgStandard";

const FIELD_LABELS: Record<QaSalesFieldKey, string> = {
  qualityAssessmentResult: "Kết quả đánh giá chất lượng",
  qaNote: "Ghi chú QA",
  burstStandard: "Tiêu chuẩn — Bục",
  compressionStandard: "Tiêu chuẩn — Nén",
  weightLimitStandard: "Tiêu chuẩn — TL",
  kcgStandard: "Tiêu chuẩn — KCG",
  edgeCrushStandard: "Nén cạnh (kgf/10cm)",
  slipAngleStandard: "Góc trượt (độ)",
  waterproofStandard: "Chống thấm (s)",
  kcgQaSxProposal1: "KCG QA+SX đề xuất",
  runBurstStandard: "Bục (chạy thực tế)",
  runCompressionStandard: "Nén (chạy thực tế)",
  runWeightLimitStandard: "TL (chạy thực tế)",
  runEdgeCrushStandard: "Nén cạnh (kgf/10cm)",
  runKcgStandard: "KCG (chạy thực tế)",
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
    case "burstStandard":
    case "runBurstStandard":
      return burstFromSales(sales, line);
    case "compressionStandard":
    case "runCompressionStandard":
      return textOrEmpty(sales?.compressionStrengthNote ?? line?.compressionStrengthNote);
    case "qaNote":
      return textOrEmpty(line?.paperStructureNote ?? sales?.salesLineNote);
    case "weightLimitStandard":
    case "runWeightLimitStandard":
      return textOrEmpty(sales?.productWeightG ?? line?.productWeightG);
    case "waterproofStandard":
      return textOrEmpty(
        sales?.moistureResistance != null
          ? [sales.moistureResistance, sales.moistureResistanceTc].filter((v) => v != null).join(" — ")
          : line?.moistureResistance,
      );
    case "qualityAssessmentResult":
      return textOrEmpty(sales?.salesLineNote ?? line?.lineRemark);
    default:
      return "";
  }
}

export function qaSalesFieldLabel(fieldKey: QaSalesFieldKey): string {
  return FIELD_LABELS[fieldKey];
}

export type QaPaperLayerSalesKey = {
  typeKey: keyof QaLinePayload;
  weightKey: keyof QaLinePayload;
};

/** Paper-layer hint stays on the technical-spec note. GET sales no longer returns `paperStructureNote`. */
export function salesReferenceForPaperLayer(
  _sales: QuotationLineItemSales | null | undefined,
  line: LineItem | null | undefined,
): string {
  return textOrEmpty(line?.paperStructureNote);
}