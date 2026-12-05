import type {
  DraftLineItemInput,
  LineItemFlatView,
  LineItemSalesInput,
  QuotationDetailLineItem,
  QuotationDetailResponse,
  QuotationLineItem,
  QuotationLineItemSales,
} from "../api/quotations";
import {
  LAMINATION_NONE,
  MOISTURE_RESISTANCE_NONE,
} from "./bm02ProductionOptions";
import {
  DEFAULT_PRODUCTION_VOLUME_UNIT,
  DEFAULT_QUANTITY_UNIT,
  formatProductionVolumeWithUnit,
  formatQuantityWithUnit,
  normalizeProductionVolumeUnit,
  normalizeQuantityUnit,
  type ProductionVolumeUnit,
  type QuantityUnit,
} from "./bm02QuantityUnits";
import { emptyLineAttachments, type LineAttachmentsState } from "./quotationAttachmentUpload";

export type InkCoverageBand = "le_30" | "le_50" | "le_70" | "le_100";

export const LAYER_COUNT_OPTIONS = ["2", "3", "5", "7"] as const;
export type Bm02LayerCount = (typeof LAYER_COUNT_OPTIONS)[number];

const FLUTE_OPTIONS_BY_LAYER: Record<Bm02LayerCount, readonly string[]> = {
  "2": ["T", "E", "B", "C", "A"],
  "3": ["T", "E", "B", "C", "A"],
  "5": ["BT", "BE", "BC", "AB"],
  "7": ["CTE", "CBE", "ATE", "ABE"],
};

const PAPER_STRUCTURE_KEYS = [
  "paperStructure1",
  "paperStructure2",
  "paperStructure3",
  "paperStructure4",
  "paperStructure5",
  "paperStructure6",
  "paperStructure7",
] as const satisfies readonly (keyof QuotationLineItemSales)[];

/** Số lớp hợp lệ của SKU: 2, 3, 5 hoặc 7. Giá trị khác không phải số cột kết cấu giấy. */
export function bm02LayerCount(layerCount: string): Bm02LayerCount | null {
  const trimmed = layerCount.trim();
  return (LAYER_COUNT_OPTIONS as readonly string[]).includes(trimmed) ? (trimmed as Bm02LayerCount) : null;
}

export function bm02ViewLayerCount(layerCount: string): number | null {
  const count = bm02LayerCount(layerCount);
  return count == null ? null : Number(count);
}

export function fluteOptionsForLayer(layerCount: string): readonly string[] {
  const count = bm02LayerCount(layerCount);
  return count == null ? [] : FLUTE_OPTIONS_BY_LAYER[count];
}

/** Giữ sóng nếu còn trong danh sách mới; không còn thì chọn option đầu. */
export function fluteAfterLayerChange(currentFlute: string, nextLayerCount: string): string {
  const options = fluteOptionsForLayer(nextLayerCount);
  if (options.length === 0) return "";
  const current = currentFlute.trim().toUpperCase();
  return (options as readonly string[]).includes(current) ? current : options[0]!;
}

/** Các ô kết cấu giấy trên form nháp. `null` khi số lớp không hợp lệ. */
export function paperStructureLayersFromNote(note: string, layerCount: string): string[] | null {
  const count = bm02ViewLayerCount(layerCount);
  if (count == null) return null;
  const parts = note.split("\n");
  return Array.from({ length: count }, (_, index) => parts[index] ?? "");
}

export function paperStructureNoteFromLayers(layers: string[]): string {
  return layers.map((layer) => layer.replace(/\r?\n/g, " ")).join("\n");
}

/** GET `.../sales` → một chuỗi nháp, đúng N lớp. Cột trắng hoặc null thành ô trống. */
export function paperStructureNoteFromSales(
  detail: Pick<QuotationLineItemSales, (typeof PAPER_STRUCTURE_KEYS)[number]>,
  layerCount: string,
): string | null {
  const count = bm02ViewLayerCount(layerCount);
  if (count == null) return null;
  const layers = PAPER_STRUCTURE_KEYS.slice(0, count).map((key) => detail[key]?.trim() ?? "");
  return paperStructureNoteFromLayers(layers);
}

export function paperStructureLayersComplete(note: string, layerCount: string): boolean {
  const layers = paperStructureLayersFromNote(note, layerCount);
  return layers != null && layers.every((layer) => layer.trim().length > 0);
}

/**
 * Columns under the merged "Kết cấu giấy" header.
 * `null` means the layer count is not 2..7: show no paper columns.
 * Blank sales text is treated as null and rendered as an em dash so the column count stays N.
 */
export function paperStructureValuesForLayer(
  sales: QuotationLineItemSales | null | undefined,
  layerCount: string,
): string[] | null {
  const count = bm02ViewLayerCount(layerCount);
  if (count == null) return null;
  return PAPER_STRUCTURE_KEYS.slice(0, count).map((key) => {
    const text = sales?.[key]?.trim() ?? "";
    return text || "—";
  });
}

export const INK_COVERAGE_OPTIONS: { value: InkCoverageBand; label: string }[] = [
  { value: "le_30", label: "≤30%" },
  { value: "le_50", label: "≤50%" },
  { value: "le_70", label: "≤70%" },
  { value: "le_100", label: "≤100%" },
];

export type Bm02LineItemDraft = {
  lineNumber: number;
  /** `false` khi dòng đến từ landing và chưa nạp GET sales: không được ghi đè phần sales khi lưu nháp. */
  salesDetailLoaded: boolean;
  /** File sales của dòng (nháp): đã lưu, đang chờ upload, đã bỏ. Chưa gửi trong body. */
  attachments: LineAttachmentsState;
  itemCode: string;
  fgCode: string;
  sapCode: string;
  itemName: string;
  innerLengthMm: string;
  innerWidthMm: string;
  innerHeightMm: string;
  outerLengthMm: string;
  outerWidthMm: string;
  outerHeightMm: string;
  layerCount: string;
  fluteType: string;
  burstWithDriverNote: string;
  burstWithoutDriverNote: string;
  compressionStrengthNote: string;
  productWeightG: string;
  printColorCount: string;
  paperStructureNote: string;
  quantity: string;
  quantityUnit: QuantityUnit;
  productionVolume: string;
  productionVolumeUnit: ProductionVolumeUnit | "";
  deliveryLocation: string;
  salesLineNote: string;
  unitsPerBundle: string;
  bundlesPerPallet: string;
  palletStackStrapped: boolean;
  /** Cột đai — BE handoff `pallet_column_strap` (not sent on write until API ships). */
  palletColumnStrap: boolean;
  palletStackUnstrapped: boolean;
  shrinkWrap: boolean;
  noShrinkWrap: boolean;
  inkCoverageBand: InkCoverageBand | "";
  boxCategory: string;
  boxStyle: string;
  lineSalesNote: string;
  moistureResistance: string;
  moistureResistanceTc: string;
  lamination: string;
  laminationTc: string;
  outerCoating: string;
  /** TC lớp phủ ngoài — BE handoff `outerCoatingSpec` (not sent on write until API ships). */
  outerCoatingTc: string;
};

export type LineItemValidation = { lineNumber: number; fields: string[] };

/** Fields validated in the BM02 summary row (visible when collapsed). */
export const BM02_SUMMARY_VALIDATION_FIELDS = new Set([
  "itemName",
  "quantity",
  "productionVolume",
  "productionVolumeUnit",
  "layerCount",
  "fluteType",
  "innerLengthMm",
  "innerWidthMm",
  "innerHeightMm",
  "outerLengthMm",
  "outerWidthMm",
  "outerHeightMm",
  "dimensions",
  "outerDimensions",
]);

export type Bm02SummaryValidationStep =
  | "itemName"
  | "quantity"
  | "productionVolume"
  | "productionVolumeUnit"
  | "innerDimensions"
  | "outerDimensions"
  | "layerCount"
  | "fluteType";

/** ≥2 trong 3 ô D×R×C có giá trị (không rỗng). */
function dimClusterValid(l: string, w: string, h: string): boolean {
  return [l, w, h].filter((v) => v.trim() !== "").length >= 2;
}

/** Lọt lòng optional — không validate ở summary. */
function innerSummaryStepInvalid(_row: Bm02LineItemDraft): boolean {
  return false;
}

function outerSummaryStepInvalid(row: Bm02LineItemDraft): boolean {
  return !dimClusterValid(row.outerLengthMm, row.outerWidthMm, row.outerHeightMm);
}

export type Bm02DetailValidationField =
  | "boxCategory"
  | "boxStyle"
  | "paperStructureNote"
  | "burstWithDriverNote"
  | "compressionStrengthNote"
  | "productWeightG"
  | "printColorCount"
  | "inkCoverageBand"
  | "moistureResistance"
  | "moistureResistanceTc"
  | "lamination"
  | "laminationTc"
  | "outerCoating"
  | "outerCoatingTc"
  | "unitsPerBundle"
  | "bundlesPerPallet"
  | "deliveryLocation";

/** Detail panel — top-to-bottom, left-to-right; first invalid field only (edit / realtime). */
export function firstInvalidBm02DetailField(row: Bm02LineItemDraft): Bm02DetailValidationField | null {
  if (firstInvalidBm02SummaryStep(row) !== null) return null;

  if (!row.boxCategory.trim()) return "boxCategory";
  if (!row.boxStyle.trim()) return "boxStyle";
  if (!paperStructureLayersComplete(row.paperStructureNote, row.layerCount)) return "paperStructureNote";
  if (!isRequiredText(row.burstWithDriverNote)) return "burstWithDriverNote";
  if (!isRequiredText(row.compressionStrengthNote)) return "compressionStrengthNote";
  if (!isRequiredText(row.productWeightG)) return "productWeightG";
  const printColors = row.printColorCount.trim();
  if (!/^[0-7]$/.test(printColors)) return "printColorCount";
  const colorCount = Number.parseInt(printColors, 10);
  if (colorCount > 0 && !row.inkCoverageBand) return "inkCoverageBand";
  if (!row.moistureResistance.trim()) return "moistureResistance";
  if (row.moistureResistance !== MOISTURE_RESISTANCE_NONE && !isRequiredText(row.moistureResistanceTc)) {
    return "moistureResistanceTc";
  }
  if (!row.lamination.trim()) return "lamination";
  if (row.lamination !== LAMINATION_NONE && !row.laminationTc.trim()) return "laminationTc";
  if (!row.outerCoating.trim()) return "outerCoating";
  if (row.outerCoating.trim() && !row.outerCoatingTc.trim()) return "outerCoatingTc";
  if (!intPositive(row.unitsPerBundle)) return "unitsPerBundle";
  if (row.palletStackStrapped && !intPositive(row.bundlesPerPallet)) return "bundlesPerPallet";
  if (!row.deliveryLocation.trim()) return "deliveryLocation";
  return null;
}

/** Left-to-right summary validation — first failing step only (edit / realtime display). */
export function firstInvalidBm02SummaryStep(row: Bm02LineItemDraft): Bm02SummaryValidationStep | null {
  if (!row.itemName.trim()) return "itemName";
  if (!intPositive(row.quantity)) return "quantity";
  if (!intPositive(row.productionVolume)) return "productionVolume";
  if (!row.productionVolumeUnit.trim()) return "productionVolumeUnit";
  if (innerSummaryStepInvalid(row)) return "innerDimensions";
  if (outerSummaryStepInvalid(row)) return "outerDimensions";
  if (!isValidLayerCount(row.layerCount)) return "layerCount";
  if (!fluteOptionsForLayer(row.layerCount).includes(row.fluteType.trim().toUpperCase())) return "fluteType";
  return null;
}

function defaultSkuCode(lineNumber: number): string {
  return `SKU ${String(lineNumber).padStart(2, "0")}`;
}

function strField(value: string | number | null | undefined): string {
  if (value == null) return "";
  return String(value);
}

export function emptyBm02LineItemDraft(lineNumber: number): Bm02LineItemDraft {
  return {
    lineNumber,
    salesDetailLoaded: true,
    attachments: emptyLineAttachments(),
    itemCode: defaultSkuCode(lineNumber),
    fgCode: "",
    sapCode: "",
    itemName: "",
    innerLengthMm: "",
    innerWidthMm: "",
    innerHeightMm: "",
    outerLengthMm: "",
    outerWidthMm: "",
    outerHeightMm: "",
    layerCount: "3",
    fluteType: "T",
    burstWithDriverNote: "",
    burstWithoutDriverNote: "",
    compressionStrengthNote: "",
    productWeightG: "",
    printColorCount: "0",
    paperStructureNote: "",
    quantity: "",
    quantityUnit: DEFAULT_QUANTITY_UNIT,
    productionVolume: "",
    productionVolumeUnit: DEFAULT_PRODUCTION_VOLUME_UNIT,
    deliveryLocation: "",
    salesLineNote: "",
    unitsPerBundle: "",
    bundlesPerPallet: "",
    palletStackStrapped: false,
    palletColumnStrap: false,
    palletStackUnstrapped: false,
    shrinkWrap: false,
    noShrinkWrap: false,
    inkCoverageBand: "",
    boxCategory: "Khác",
    boxStyle: "",
    lineSalesNote: "",
    moistureResistance: MOISTURE_RESISTANCE_NONE,
    moistureResistanceTc: "",
    lamination: LAMINATION_NONE,
    laminationTc: "",
    outerCoating: "",
    outerCoatingTc: "",
  };
}

function numPositive(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const n = Number(trimmed);
  if (!Number.isFinite(n) || n <= 0) return null;
  return n;
}

function intNonNegative(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const n = Number.parseInt(trimmed, 10);
  if (!Number.isFinite(n) || n < 0) return null;
  return n;
}

function intPositive(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const n = Number.parseInt(trimmed, 10);
  if (!Number.isFinite(n) || n < 1) return null;
  return n;
}

export function isValidLayerCount(raw: string): boolean {
  return bm02LayerCount(raw) != null;
}

export function isNestedQuotationLineItem(
  item: QuotationDetailLineItem,
): item is QuotationLineItem {
  return (
    "salesData" in item &&
    item.salesData != null &&
    item.salesData.productSpec != null
  );
}

export function flattenQuotationLineItem(item: QuotationLineItem): LineItemFlatView {
  const product = item.salesData.productSpec;
  const technical = item.salesData.technicalSpec ?? {};
  const manufactural = item.salesData.manufacturalSpec ?? {};
  const packaging = item.salesData.packageSpec ?? {};
  const execution = item.executionData ?? {};

  return {
    id: item.id,
    lineNumber: item.lineNumber,
    itemCode: product.itemCode,
    fgCode: product.fgCode,
    sapCode: product.sapCode,
    itemName: product.itemName,
    fluteType: product.fluteType,
    quantity: product.quantity,
    quantityUnit: product.quantityUnit ?? undefined,
    productionVolume: product.productionVolume ?? undefined,
    productionVolumeUnit: product.productionVolumeUnit ?? undefined,
    lengthMm: product.lengthMm,
    widthMm: product.widthMm,
    heightMm: product.heightMm,
    innerLengthMm: product.innerLengthMm,
    innerWidthMm: product.innerWidthMm,
    innerHeightMm: product.innerHeightMm,
    outerLengthMm: product.outerLengthMm,
    outerWidthMm: product.outerWidthMm,
    outerHeightMm: product.outerHeightMm,
    layerCount: product.layerCount,
    boxCategory: product.boxCategory,
    boxStyle: product.boxStyle,
    deliveryLocation: product.deliveryLocation,
    salesLineNote: product.salesLineNote,
    paperStructureNote: technical.paperStructureNote,
    burstWithDriverNote: technical.burstWithDriverNote,
    burstWithoutDriverNote: technical.burstWithoutDriverNote,
    compressionStrengthNote: technical.compressionStrengthNote,
    productWeightG: technical.productWeightG,
    printColorCount: manufactural.printColorCount,
    inkCoverageBand: manufactural.inkCoverageBand,
    moistureResistance: manufactural.moistureResistance,
    moistureResistanceTc: manufactural.moistureResistanceTc,
    laminationKind: manufactural.laminationKind,
    laminationSpec: manufactural.laminationSpec,
    outerCoating: manufactural.outerCoating,
    outerCoatingSpec: manufactural.outerCoatingSpec,
    unitsPerBundle: packaging.unitsPerBundle,
    bundlesPerPallet: packaging.bundlesPerPallet,
    palletStackStrapped: packaging.palletStackStrapped,
    palletColumnStrap: packaging.palletColumnStrap,
    palletStackUnstrapped: packaging.palletStackUnstrapped,
    shrinkWrap: packaging.shrinkWrap,
    noShrinkWrap: packaging.noShrinkWrap,
    unitPrice: execution.unitPrice,
    lineRemark: execution.lineRemark,
  };
}

function bm02LineItemFromFlat(item: LineItemFlatView): Bm02LineItemDraft {
  const salesNote = item.salesLineNote?.trim() ?? "";
  const salesLineNote = salesNote || (item.lineRemark?.trim() ?? "");

  return {
    lineNumber: item.lineNumber,
    salesDetailLoaded: false,
    attachments: { existing: null, staged: [], removedStorageKeys: [] },
    itemCode: item.itemCode ?? defaultSkuCode(item.lineNumber),
    fgCode: item.fgCode ?? "",
    sapCode: item.sapCode ?? "",
    itemName: item.itemName ?? "",
    innerLengthMm: strField(item.innerLengthMm ?? item.lengthMm),
    innerWidthMm: strField(item.innerWidthMm ?? item.widthMm),
    innerHeightMm: strField(item.innerHeightMm ?? item.heightMm),
    outerLengthMm: strField(item.outerLengthMm),
    outerWidthMm: strField(item.outerWidthMm),
    outerHeightMm: strField(item.outerHeightMm),
    layerCount: strField(item.layerCount),
    fluteType: item.fluteType ?? "",
    burstWithDriverNote: item.burstWithDriverNote ?? "",
    burstWithoutDriverNote: item.burstWithoutDriverNote ?? "",
    compressionStrengthNote: item.compressionStrengthNote ?? "",
    productWeightG: strField(item.productWeightG),
    printColorCount: item.printColorCount != null ? String(item.printColorCount) : "0",
    paperStructureNote: item.paperStructureNote ?? "",
    quantity: item.quantity != null ? String(item.quantity) : "",
    quantityUnit: normalizeQuantityUnit(item.quantityUnit),
    productionVolume: item.productionVolume != null ? String(item.productionVolume) : "",
    productionVolumeUnit:
      normalizeProductionVolumeUnit(item.productionVolumeUnit) || DEFAULT_PRODUCTION_VOLUME_UNIT,
    deliveryLocation: item.deliveryLocation ?? "",
    salesLineNote,
    unitsPerBundle: strField(item.unitsPerBundle),
    bundlesPerPallet: strField(item.bundlesPerPallet),
    palletStackStrapped: Boolean(item.palletStackStrapped),
    palletColumnStrap: Boolean(item.palletColumnStrap),
    palletStackUnstrapped: false,
    shrinkWrap: Boolean(item.shrinkWrap),
    noShrinkWrap: Boolean(item.noShrinkWrap),
    inkCoverageBand: (item.inkCoverageBand as InkCoverageBand | null) ?? "",
    boxCategory: item.boxCategory?.trim() || "Khác",
    boxStyle: item.boxStyle ?? "",
    lineSalesNote: salesNote ?? "",
    moistureResistance: item.moistureResistance?.trim() || MOISTURE_RESISTANCE_NONE,
    moistureResistanceTc:
      item.moistureResistanceTc != null ? String(item.moistureResistanceTc) : "",
    lamination: item.laminationKind?.trim() || LAMINATION_NONE,
    laminationTc: item.laminationSpec ?? "",
    outerCoating: item.outerCoating ?? "",
    outerCoatingTc: item.outerCoatingSpec ?? "",
  };
}

export function bm02LineItemFromApi(item: QuotationDetailLineItem): Bm02LineItemDraft {
  const flat = isNestedQuotationLineItem(item)
    ? flattenQuotationLineItem(item)
    : item;
  return bm02LineItemFromFlat(flat);
}

/** Merge lazy GET `.../line-items/{n}/sales` into draft row for BM02 expand. */
export function mergeLineSalesDetailIntoRow(
  row: Bm02LineItemDraft,
  detail: QuotationLineItemSales,
): Bm02LineItemDraft {
  const ink = detail.inkCoverageBand?.trim();
  const printCount =
    detail.printColorCount != null && Number.isFinite(detail.printColorCount)
      ? String(Math.trunc(detail.printColorCount))
      : row.printColorCount;
  const boxCategory = detail.boxCategory?.trim();
  const moisture = detail.moistureResistance?.trim();
  const lamination = detail.laminationKind?.trim();
  const paperStructureNote = paperStructureNoteFromSales(detail, row.layerCount);
  return {
    ...row,
    salesDetailLoaded: true,
    attachments: { ...row.attachments, existing: detail.attachments ?? row.attachments.existing },
    boxCategory: boxCategory || row.boxCategory || "Khác",
    boxStyle: detail.boxStyle?.trim() ?? row.boxStyle,
    paperStructureNote: paperStructureNote ?? row.paperStructureNote,
    burstWithDriverNote: detail.burstWithDriverNote?.trim() ?? row.burstWithDriverNote,
    compressionStrengthNote: detail.compressionStrengthNote?.trim() ?? row.compressionStrengthNote,
    productWeightG:
      detail.productWeightG != null ? strField(detail.productWeightG) : row.productWeightG,
    printColorCount: printCount,
    inkCoverageBand:
      (ink as InkCoverageBand | "") ||
      (printCount !== "0" && !row.inkCoverageBand ? "le_30" : row.inkCoverageBand),
    moistureResistance: moisture || row.moistureResistance || MOISTURE_RESISTANCE_NONE,
    moistureResistanceTc:
      detail.moistureResistanceTc != null
        ? strField(detail.moistureResistanceTc)
        : row.moistureResistanceTc,
    lamination: lamination || row.lamination || LAMINATION_NONE,
    laminationTc: detail.laminationSpec?.trim() ?? row.laminationTc,
    outerCoating: detail.outerCoating?.trim() ?? row.outerCoating,
    outerCoatingTc: detail.outerCoatingSpec?.trim() ?? row.outerCoatingTc,
    unitsPerBundle:
      detail.unitsPerBundle != null ? strField(detail.unitsPerBundle) : row.unitsPerBundle,
    bundlesPerPallet:
      detail.bundlesPerPallet != null ? strField(detail.bundlesPerPallet) : row.bundlesPerPallet,
    palletStackStrapped: detail.palletStackStrapped ?? row.palletStackStrapped,
    palletStackUnstrapped: detail.palletStackUnstrapped ?? row.palletStackUnstrapped,
    palletColumnStrap: detail.palletColumnStrap ?? row.palletColumnStrap,
    shrinkWrap: detail.shrinkWrap ?? row.shrinkWrap,
    noShrinkWrap: detail.noShrinkWrap ?? row.noShrinkWrap,
    deliveryLocation: detail.deliveryLocation?.trim() ?? row.deliveryLocation,
    salesLineNote: detail.salesLineNote?.trim() ?? row.salesLineNote,
  };
}

function isRequiredText(raw: string): boolean {
  return raw.trim().length > 0;
}

/** Gửi API: ưu tiên số; nếu sales nhập text tự do thì bỏ qua field số. */
function parseOptionalMetricNumber(raw: string): number | undefined {
  const t = raw.trim();
  if (!t) return undefined;
  const direct = Number(t.replace(/,/g, "."));
  if (Number.isFinite(direct)) return direct;
  const match = t.match(/-?\d+(?:[.,]\d+)?/);
  if (!match) return undefined;
  const parsed = Number(match[0]!.replace(/,/g, "."));
  return Number.isFinite(parsed) ? parsed : undefined;
}

export function lineItemsFromDetail(detail: QuotationDetailResponse): Bm02LineItemDraft[] {
  if (detail.lineItems?.length) {
    return [...detail.lineItems].sort((a, b) => a.lineNumber - b.lineNumber).map(bm02LineItemFromApi);
  }
  // MVP BM02: legacy quotations with only cycle-level `salesData` single-row carton.
  const sales = detail.salesData;
  if (sales && (sales.boxType || sales.fluteType || sales.quantityPieces)) {
    const row = emptyBm02LineItemDraft(1);
    row.itemName = sales.boxType ?? "";
    row.fluteType = sales.fluteType ?? "";
    row.innerLengthMm = sales.lengthMm != null ? String(sales.lengthMm) : "";
    row.innerWidthMm = sales.widthMm != null ? String(sales.widthMm) : "";
    row.innerHeightMm = sales.heightMm != null ? String(sales.heightMm) : "";
    row.layerCount = sales.layerCount != null ? String(sales.layerCount) : "";
    row.quantity = sales.quantityPieces != null ? String(sales.quantityPieces) : "";
    row.deliveryLocation = sales.deliveryLocation ?? "";
    return [row];
  }
  return [emptyBm02LineItemDraft(1)];
}

export function invalidFieldsForBm02Row(row: Bm02LineItemDraft): string[] {
  const fields: string[] = [];
  if (!row.itemName.trim()) fields.push("itemName");
  if (!fluteOptionsForLayer(row.layerCount).includes(row.fluteType.trim().toUpperCase())) fields.push("fluteType");
  if (!isValidLayerCount(row.layerCount)) fields.push("layerCount");
  if (!intPositive(row.quantity)) fields.push("quantity");
  if (!intPositive(row.productionVolume)) fields.push("productionVolume");
  if (!row.productionVolumeUnit.trim()) fields.push("productionVolumeUnit");
  if (!dimClusterValid(row.outerLengthMm, row.outerWidthMm, row.outerHeightMm)) {
    fields.push("outerDimensions", "outerLengthMm", "outerWidthMm", "outerHeightMm");
  }
  if (!row.boxCategory.trim()) fields.push("boxCategory");
  if (!row.boxStyle.trim()) fields.push("boxStyle");
  if (!paperStructureLayersComplete(row.paperStructureNote, row.layerCount)) fields.push("paperStructureNote");
  if (!isRequiredText(row.productWeightG)) fields.push("productWeightG");
  if (!isRequiredText(row.burstWithDriverNote)) fields.push("burstWithDriverNote");
  if (!isRequiredText(row.compressionStrengthNote)) fields.push("compressionStrengthNote");
  const printColors = row.printColorCount.trim();
  if (!/^[0-7]$/.test(printColors)) fields.push("printColorCount");
  const colorCount = Number.parseInt(printColors, 10);
  if (colorCount > 0 && !row.inkCoverageBand) fields.push("inkCoverageBand");
  if (!row.moistureResistance.trim()) fields.push("moistureResistance");
  if (row.moistureResistance !== MOISTURE_RESISTANCE_NONE && !isRequiredText(row.moistureResistanceTc)) {
    fields.push("moistureResistanceTc");
  }
  if (!row.lamination.trim()) fields.push("lamination");
  if (row.lamination !== LAMINATION_NONE && !row.laminationTc.trim()) fields.push("laminationTc");
  if (!row.outerCoating.trim()) fields.push("outerCoating");
  if (row.outerCoating.trim() && !row.outerCoatingTc.trim()) fields.push("outerCoatingTc");
  if (!intPositive(row.unitsPerBundle)) fields.push("unitsPerBundle");
  if (row.palletStackStrapped && !intPositive(row.bundlesPerPallet)) fields.push("bundlesPerPallet");
  if (!row.deliveryLocation.trim()) fields.push("deliveryLocation");
  return [...new Set(fields)];
}

export function bm02HasDetailOnlyErrors(row: Bm02LineItemDraft): boolean {
  return firstInvalidBm02DetailField(row) !== null;
}

export function pruneBm02LineValidation(
  validation: LineItemValidation[],
  lineNumber: number,
  row: Bm02LineItemDraft,
): LineItemValidation[] {
  const entry = validation.find((item) => item.lineNumber === lineNumber);
  if (!entry) return validation;
  const invalidNow = new Set(invalidFieldsForBm02Row(row));
  const nextFields = entry.fields.filter((field) => invalidNow.has(field));
  if (nextFields.length === 0) {
    return validation.filter((item) => item.lineNumber !== lineNumber);
  }
  if (nextFields.length === entry.fields.length) return validation;
  return validation.map((item) =>
    item.lineNumber === lineNumber ? { lineNumber, fields: nextFields } : item,
  );
}

export function validateBm02LineItemDrafts(drafts: Bm02LineItemDraft[]): LineItemValidation[] {
  const errors: LineItemValidation[] = [];
  for (const row of drafts) {
    const fields = invalidFieldsForBm02Row(row);
    if (fields.length) errors.push({ lineNumber: row.lineNumber, fields });
  }
  return errors;
}

export function lineItemFieldLabel(field: string): string {
  const map: Record<string, string> = {
    fgCode: "Mã thùng",
    itemName: "Tên SP",
    fluteType: "Sóng",
    layerCount: "Lớp",
    quantity: "SL",
    quantityUnit: "Đơn vị SL",
    productionVolume: "Sản lượng",
    productionVolumeUnit: "Đơn vị sản lượng",
    dimensions: "Quy cách lọt lòng hoặc phủ bì",
    innerLengthMm: "Lọt lòng D",
    innerWidthMm: "Lọt lòng R",
    innerHeightMm: "Lọt lòng C",
    outerLengthMm: "Phủ bì D",
    outerWidthMm: "Phủ bì R",
    outerHeightMm: "Phủ bì C",
    outerDimensions: "Phủ bì (≥2 chiều)",
    boxCategory: "Loại thùng",
    boxStyle: "Kiểu dáng thùng",
    paperStructureNote: "Kết cấu giấy",
    productWeightG: "Trọng lượng",
    burstWithDriverNote: "Bục",
    compressionStrengthNote: "Nén",
    printColorCount: "Số màu mực",
    inkCoverageBand: "Diện tích phủ mực",
    moistureResistance: "Chống thấm",
    moistureResistanceTc: "TC chống thấm",
    lamination: "Cán màng",
    laminationTc: "TC cán màng",
    outerCoating: "Lớp phủ ngoài",
    outerCoatingTc: "TC lớp phủ ngoài",
    deliveryLocation: "Địa điểm giao",
  };
  return map[field] ?? field;
}

/** Nhãn bổ sung cho field chỉ xuất hiện ở lỗi định dạng Lưu nháp (catalog Submit giữ nguyên). */
const DRAFT_EXTRA_LABELS: Record<string, string> = {
  unitsPerBundle: "Số cái/bó",
  bundlesPerPallet: "Số bó/pallet",
  salesLineNote: "Ghi chú dòng",
  palletStackStrapped: "Pallet xếp có đai",
  palletStackUnstrapped: "Pallet xếp không đai",
  shrinkWrap: "Quấn màng co",
  noShrinkWrap: "Không quấn màng co",
};

function draftFieldLabel(field: string): string {
  return DRAFT_EXTRA_LABELS[field] ?? lineItemFieldLabel(field);
}

/** Banner khi lưu nháp bị chặn vì một dòng SKU thiếu hoặc sai. */
export function bm02DraftSaveBlockedMessage(
  errors: LineItemValidation[],
  rows?: Pick<Bm02LineItemDraft, "lineNumber">[],
): string {
  const first = errors[0];
  const fields = first?.fields.map(lineItemFieldLabel).join(", ") ?? "";
  if (!first || !fields) return "Sửa lỗi BM02 trước khi lưu nháp.";
  const pos = rows ? rows.findIndex((r) => r.lineNumber === first.lineNumber) + 1 : 0;
  return `SKU dòng ${pos > 0 ? pos : first.lineNumber}: thiếu/sai ${fields}.`;
}

/** Ghi chú dòng đã trim; rỗng → null. */
function nullIfBlankText(raw: string): string | null {
  const t = raw.trim();
  return t === "" ? null : t;
}

/** Số nguyên không dấu, chặt (`"12abc"` → null). */
function strictInt(raw: string): number | null {
  const t = raw.trim();
  return /^\d+$/.test(t) ? Number(t) : null;
}

/** Số thập phân không dấu, chặt; dấu phẩy thành chấm. */
function strictDecimal(raw: string): number | null {
  const t = raw.trim();
  return /^\d+([.,]\d+)?$/.test(t) ? Number(t.replace(",", ".")) : null;
}

function strictIntMin1(raw: string): number | null {
  const n = strictInt(raw);
  return n != null && n >= 1 ? n : null;
}

function strictPositiveDecimal(raw: string): number | null {
  const n = strictDecimal(raw);
  return n != null && n > 0 ? n : null;
}

const DRAFT_HEADER_INT_FIELDS = ["quantity", "productionVolume", "layerCount"] as const;
const DRAFT_SALES_INT_FIELDS = ["unitsPerBundle", "bundlesPerPallet", "productWeightG"] as const;
const DRAFT_DIMENSION_FIELDS = [
  "innerLengthMm",
  "innerWidthMm",
  "innerHeightMm",
  "outerLengthMm",
  "outerWidthMm",
  "outerHeightMm",
] as const;
const DRAFT_MAX_LENGTH_HEADER: readonly (readonly [keyof Bm02LineItemDraft, number])[] = [
  ["itemName", 500],
  ["fgCode", 100],
];
const DRAFT_MAX_LENGTH_SALES: readonly (readonly [keyof Bm02LineItemDraft, number])[] = [
  ["boxCategory", 200],
  ["boxStyle", 200],
  ["laminationTc", 500],
  ["outerCoating", 500],
  ["outerCoatingTc", 500],
  ["deliveryLocation", 500],
  ["burstWithDriverNote", 2000],
  ["compressionStrengthNote", 2000],
  ["salesLineNote", 4000],
];

/** Field lỗi định dạng của một dòng nháp (trống luôn qua). Field sales chỉ kiểm khi đã nạp. */
function invalidDraftFormatFields(row: Bm02LineItemDraft): string[] {
  const fields: string[] = [];
  const has = (v: string) => v.trim() !== "";
  const tooLong = (v: string, max: number) => v.trim().length > max;

  for (const key of DRAFT_HEADER_INT_FIELDS) {
    if (has(row[key]) && strictIntMin1(row[key]) == null) fields.push(key);
  }
  for (const [key, max] of DRAFT_MAX_LENGTH_HEADER) {
    if (tooLong(row[key] as string, max)) fields.push(key);
  }
  for (const key of DRAFT_DIMENSION_FIELDS) {
    if (has(row[key]) && strictPositiveDecimal(row[key]) == null) fields.push(key);
  }

  if (row.salesDetailLoaded) {
    for (const key of DRAFT_SALES_INT_FIELDS) {
      if (has(row[key]) && strictIntMin1(row[key]) == null) fields.push(key);
    }
    if (has(row.printColorCount)) {
      const n = strictInt(row.printColorCount);
      if (n == null || n > 7) fields.push("printColorCount");
    }
    if (
      row.moistureResistance !== MOISTURE_RESISTANCE_NONE &&
      has(row.moistureResistanceTc) &&
      strictPositiveDecimal(row.moistureResistanceTc) == null
    ) {
      fields.push("moistureResistanceTc");
    }
    for (const [key, max] of DRAFT_MAX_LENGTH_SALES) {
      if (tooLong(row[key] as string, max)) fields.push(key);
    }
    if (row.paperStructureNote.split("\n").some((part) => tooLong(part, 500))) {
      fields.push("paperStructureNote");
    }
    if (row.palletStackStrapped && row.palletStackUnstrapped) {
      fields.push("palletStackStrapped", "palletStackUnstrapped");
    }
    if (row.shrinkWrap && row.noShrinkWrap) fields.push("shrinkWrap", "noShrinkWrap");
  }
  return [...new Set(fields)];
}

/** Validation cho Lưu nháp: chỉ định dạng, field trống luôn qua. Cùng shape với catalog để tô đỏ. */
export function validateBm02DraftFormat(rows: Bm02LineItemDraft[]): LineItemValidation[] {
  const errors: LineItemValidation[] = [];
  for (const row of rows) {
    const fields = invalidDraftFormatFields(row);
    if (fields.length) errors.push({ lineNumber: row.lineNumber, fields });
  }
  return errors;
}

/** Banner khi Lưu nháp bị chặn vì sai định dạng. */
export function bm02DraftFormatBlockedMessage(
  errors: LineItemValidation[],
  rows?: Pick<Bm02LineItemDraft, "lineNumber">[],
): string {
  const first = errors[0];
  const fields = first?.fields.map(draftFieldLabel).join(", ") ?? "";
  if (!first || !fields) return "Sửa dữ liệu sai định dạng trước khi lưu nháp.";
  const pos = rows ? rows.findIndex((r) => r.lineNumber === first.lineNumber) + 1 : 0;
  return `SKU dòng ${pos > 0 ? pos : first.lineNumber}: sai định dạng ${fields}.`;
}

/** Body từng SKU của Lưu nháp (OpenAPI `DraftLineItemInput`). Giữ `lineNumber`, không ép giá trị bằng `!`. */
export function lineItemsToDraftInput(rows: Bm02LineItemDraft[]): DraftLineItemInput[] {
  return rows.map((row) => {
    const volume = strictIntMin1(row.productionVolume);
    const out: DraftLineItemInput = {
      lineNumber: row.lineNumber,
      fgCode: nullIfBlankText(row.fgCode),
      itemName: nullIfBlankText(row.itemName),
      quantity: strictIntMin1(row.quantity),
      quantityUnit: nullIfBlankText(row.quantityUnit),
      productionVolume: volume,
      productionVolumeUnit: volume != null ? nullIfBlankText(row.productionVolumeUnit) : null,
      innerLengthMm: strictPositiveDecimal(row.innerLengthMm),
      innerWidthMm: strictPositiveDecimal(row.innerWidthMm),
      innerHeightMm: strictPositiveDecimal(row.innerHeightMm),
      outerLengthMm: strictPositiveDecimal(row.outerLengthMm),
      outerWidthMm: strictPositiveDecimal(row.outerWidthMm),
      outerHeightMm: strictPositiveDecimal(row.outerHeightMm),
      layerCount: strictIntMin1(row.layerCount),
      fluteType: nullIfBlankText(row.fluteType),
      includesSalesDetail: row.salesDetailLoaded,
    };
    if (!row.salesDetailLoaded) return out;

    const paper = row.paperStructureNote.split("\n").map((part) => nullIfBlankText(part));
    const colors = strictInt(row.printColorCount);
    const noMoisture = row.moistureResistance === MOISTURE_RESISTANCE_NONE;
    const noLamination = row.lamination === LAMINATION_NONE;
    return {
      ...out,
      boxCategory: nullIfBlankText(row.boxCategory) ?? "Khác",
      boxStyle: nullIfBlankText(row.boxStyle),
      paperStructure1: paper[0] ?? null,
      paperStructure2: paper[1] ?? null,
      paperStructure3: paper[2] ?? null,
      paperStructure4: paper[3] ?? null,
      paperStructure5: paper[4] ?? null,
      paperStructure6: paper[5] ?? null,
      paperStructure7: paper[6] ?? null,
      burstWithDriverNote: nullIfBlankText(row.burstWithDriverNote),
      compressionStrengthNote: nullIfBlankText(row.compressionStrengthNote),
      productWeightG: strictIntMin1(row.productWeightG),
      printColorCount: colors,
      inkCoverageBand: colors == null || colors === 0 ? null : row.inkCoverageBand || null,
      moistureResistance: nullIfBlankText(row.moistureResistance),
      moistureResistanceTc: noMoisture ? null : strictPositiveDecimal(row.moistureResistanceTc),
      laminationKind: nullIfBlankText(row.lamination),
      laminationSpec: noLamination ? null : nullIfBlankText(row.laminationTc),
      outerCoating: nullIfBlankText(row.outerCoating),
      outerCoatingSpec: nullIfBlankText(row.outerCoatingTc),
      unitsPerBundle: strictIntMin1(row.unitsPerBundle),
      bundlesPerPallet: strictIntMin1(row.bundlesPerPallet),
      palletStackStrapped: row.palletStackStrapped,
      palletColumnStrap: row.palletColumnStrap,
      palletStackUnstrapped: row.palletStackUnstrapped,
      shrinkWrap: row.shrinkWrap,
      noShrinkWrap: row.noShrinkWrap,
      deliveryLocation: nullIfBlankText(row.deliveryLocation),
      salesLineNote: nullIfBlankText(row.salesLineNote),
    };
  });
}

export function lineItemsToInput(drafts: Bm02LineItemDraft[]): LineItemSalesInput[] {
  return drafts.map((row) => {
    // Mỗi chiều lọt lòng/phủ bì giữ độc lập: nhập 1–2 ô vẫn hiển thị đúng ô đã nhập.
    const innerL = numPositive(row.innerLengthMm);
    const innerW = numPositive(row.innerWidthMm);
    const innerH = numPositive(row.innerHeightMm);
    const outerL = numPositive(row.outerLengthMm);
    const outerW = numPositive(row.outerWidthMm);
    const outerH = numPositive(row.outerHeightMm);
    const innerFull = innerL != null && innerW != null && innerH != null;
    // Giữ null khi chưa nhập chiều nào (hành vi cũ, test hiện có dựa vào).
    // Nguồn D/R/C chọn theo cả bộ: lọt lòng đủ thì dùng lọt lòng, không thì dùng phủ bì.
    const lengthMm = (innerFull ? innerL : outerL) as number;
    const widthMm = (innerFull ? innerW : outerW) as number;
    const heightMm = (innerFull ? innerH : outerH) as number;

    return {
      lineNumber: row.lineNumber,
      itemCode: row.itemCode.trim() || defaultSkuCode(row.lineNumber),
      fgCode: row.fgCode.trim() || undefined,
      sapCode: row.sapCode.trim() || undefined,
      itemName: row.itemName.trim(),
      fluteType: row.fluteType.trim(),
      lengthMm,
      widthMm,
      heightMm,
      innerLengthMm: innerL ?? undefined,
      innerWidthMm: innerW ?? undefined,
      innerHeightMm: innerH ?? undefined,
      outerLengthMm: outerL ?? undefined,
      outerWidthMm: outerW ?? undefined,
      outerHeightMm: outerH ?? undefined,
      layerCount: intPositive(row.layerCount)!,
      productWeightG: parseOptionalMetricNumber(row.productWeightG),
      printColorCount: intNonNegative(row.printColorCount) ?? undefined,
      quantity: intPositive(row.quantity)!,
      quantityUnit: row.quantityUnit.trim() || DEFAULT_QUANTITY_UNIT,
      productionVolume: intPositive(row.productionVolume) ?? undefined,
      productionVolumeUnit:
        intPositive(row.productionVolume) != null && row.productionVolumeUnit
          ? row.productionVolumeUnit
          : undefined,
      deliveryLocation: row.deliveryLocation.trim() || undefined,
      salesLineNote: row.salesLineNote.trim() || undefined,
      burstWithDriverNote: row.burstWithDriverNote.trim() || undefined,
      burstWithoutDriverNote: row.burstWithoutDriverNote.trim() || undefined,
      compressionStrengthNote: row.compressionStrengthNote.trim() || undefined,
      paperStructureNote: row.paperStructureNote.trim() || undefined,
      unitsPerBundle: intPositive(row.unitsPerBundle) ?? undefined,
      bundlesPerPallet: intPositive(row.bundlesPerPallet) ?? undefined,
      palletStackStrapped: row.palletStackStrapped || undefined,
      // Chất xá removed from UI — never send true; BE handoff for palletColumnStrap / outerCoatingSpec.
      shrinkWrap: row.shrinkWrap || undefined,
      noShrinkWrap: row.noShrinkWrap || undefined,
      inkCoverageBand: row.inkCoverageBand || undefined,
      lineRemark: row.salesLineNote.trim() || undefined,
      boxCategory: row.boxCategory.trim() || "Khác",
      boxStyle: row.boxStyle.trim(),
      moistureResistance: row.moistureResistance.trim(),
      moistureResistanceTc:
        row.moistureResistance !== MOISTURE_RESISTANCE_NONE
          ? parseOptionalMetricNumber(row.moistureResistanceTc)
          : undefined,
      laminationKind: row.lamination.trim(),
      laminationSpec:
        row.lamination !== LAMINATION_NONE
          ? row.laminationTc.trim() || undefined
          : undefined,
      outerCoating: row.outerCoating.trim(),
    };
  });
}

export function totalLineItemQuantity(items: Pick<LineItemFlatView, "quantity">[]): number {
  return items.reduce((sum, item) => sum + (item.quantity ?? 0), 0);
}

type DimSource = {
  lengthMm?: number | null;
  widthMm?: number | null;
  heightMm?: number | null;
  innerLengthMm?: number | null;
  innerWidthMm?: number | null;
  innerHeightMm?: number | null;
  outerLengthMm?: number | null;
  outerWidthMm?: number | null;
  outerHeightMm?: number | null;
};

function dimTriple(l?: number | null, w?: number | null, h?: number | null): string | null {
  if (l == null && w == null && h == null) return null;
  return `${l ?? "—"}×${w ?? "—"}×${h ?? "—"}`;
}

/** Lọt lòng / phủ bì: in từng chiều đã nhập (thiếu → "—"). Fallback legacy lengthMm… chỉ khi không có chiều lọt lòng nào. */
export function lineDimensionParts(item: DimSource): { inner: string | null; outer: string | null } {
  const noInner =
    item.innerLengthMm == null && item.innerWidthMm == null && item.innerHeightMm == null;
  const inner = noInner
    ? dimTriple(item.lengthMm, item.widthMm, item.heightMm)
    : dimTriple(item.innerLengthMm, item.innerWidthMm, item.innerHeightMm);
  const outer = dimTriple(item.outerLengthMm, item.outerWidthMm, item.outerHeightMm);
  return { inner, outer };
}

function dimensionSnippets(item: LineItemFlatView): string[] {
  const { inner, outer } = lineDimensionParts(item);
  const parts: string[] = [];
  if (inner) parts.push(`lọt ${inner}`);
  if (outer) parts.push(`phủ ${outer}`);
  return parts;
}

/** Quy cách D×R×C cho lưới giá: lọt lòng (fallback legacy), kèm phủ bì nếu có; thiếu dữ liệu → "—". */
export function formatLineDimensions(item: LineItemFlatView): string {
  const { inner, outer } = lineDimensionParts(item);
  const parts: string[] = [];
  if (inner) parts.push(inner);
  if (outer) parts.push(`phủ ${outer}`);
  return parts.length ? parts.join(" · ") : "—";
}

export function formatLineItemsSummary(items: LineItemFlatView[]): string {
  if (!items.length) return "—";
  return items
    .slice()
    .sort((a, b) => a.lineNumber - b.lineNumber)
    .map((item) => {
      const dims = dimensionSnippets(item);
      const dimText = dims.length ? `${dims.join(" · ")} mm` : "— mm";
      const layer = item.layerCount != null ? ` · ${item.layerCount} lớp` : "";
      const sl = formatQuantityWithUnit(item.quantity, item.quantityUnit);
      const prod = formatProductionVolumeWithUnit(item.productionVolume, item.productionVolumeUnit);
      const prodSuffix = prod !== "—" ? ` · SL SX ${prod}` : "";
      return `${item.lineNumber}. ${item.itemName || "—"} · ${item.fluteType}${layer} · ${dimText} · SL ${sl}${prodSuffix}`;
    })
    .join("\n");
}

export function lineItemsExtendedTotal(items: LineItemFlatView[]): number | null {
  const priced = items.filter((item) => item.unitPrice != null && item.unitPrice >= 0);
  if (priced.length === 0) return null;
  return priced.reduce((sum, item) => sum + (item.unitPrice ?? 0) * (item.quantity ?? 0), 0);
}

function salesInputAsLineItem(row: LineItemSalesInput, index: number): LineItemFlatView {
  return {
    lineNumber: row.lineNumber ?? index + 1,
    itemCode: row.itemCode ?? null,
    fgCode: row.fgCode ?? null,
    sapCode: row.sapCode ?? null,
    itemName: row.itemName,
    fluteType: row.fluteType,
    lengthMm: row.lengthMm,
    widthMm: row.widthMm,
    heightMm: row.heightMm,
    innerLengthMm: row.innerLengthMm,
    innerWidthMm: row.innerWidthMm,
    innerHeightMm: row.innerHeightMm,
    outerLengthMm: row.outerLengthMm,
    outerWidthMm: row.outerWidthMm,
    outerHeightMm: row.outerHeightMm,
    layerCount: row.layerCount,
    productWeightG: row.productWeightG,
    printColorCount: row.printColorCount,
    quantity: row.quantity,
    quantityUnit: row.quantityUnit,
    productionVolume: row.productionVolume,
    productionVolumeUnit: row.productionVolumeUnit,
    deliveryLocation: row.deliveryLocation,
    salesLineNote: row.salesLineNote,
    burstWithDriverNote: row.burstWithDriverNote,
    burstWithoutDriverNote: row.burstWithoutDriverNote,
    compressionStrengthNote: row.compressionStrengthNote,
    paperStructureNote: row.paperStructureNote,
    unitsPerBundle: row.unitsPerBundle,
    bundlesPerPallet: row.bundlesPerPallet,
    palletStackStrapped: row.palletStackStrapped,
    palletStackUnstrapped: row.palletStackUnstrapped,
    shrinkWrap: row.shrinkWrap,
    noShrinkWrap: row.noShrinkWrap,
    inkCoverageBand: row.inkCoverageBand,
    lineRemark: row.lineRemark,
    boxCategory: row.boxCategory,
    boxStyle: row.boxStyle,
    moistureResistance: row.moistureResistance,
    moistureResistanceTc: row.moistureResistanceTc,
    laminationKind: row.laminationKind ?? row.lamination,
    laminationSpec: row.laminationSpec ?? row.laminationTc,
    outerCoating: row.outerCoating,
  };
}

/** Gộp GET `.../line-items/{n}/sales` vào dòng đã có từ GET `/quotations/{code}`. */
export function mergeSalesDetailIntoLineItem(
  line: LineItemFlatView,
  sales: QuotationLineItemSales,
): LineItemFlatView {
  const merged = mergeLineSalesDetailIntoRow(bm02LineItemFromFlat(line), sales);
  const [input] = lineItemsToInput([merged]);
  return salesInputAsLineItem(input, line.lineNumber - 1);
}

export function resolvedLineItems(detail: QuotationDetailResponse): LineItemFlatView[] {
  if (detail.lineItems?.length) {
    return detail.lineItems.map((row) =>
      isNestedQuotationLineItem(row) ? flattenQuotationLineItem(row) : row,
    );
  }
  return lineItemsToInput(lineItemsFromDetail(detail)).map(salesInputAsLineItem);
}

// Back-compat aliases
export type LineItemDraft = Bm02LineItemDraft;
export const emptyLineItemDraft = emptyBm02LineItemDraft;
export const validateLineItemDrafts = validateBm02LineItemDrafts;
export const lineItemDraftFromApi = bm02LineItemFromApi;
