import type {
  LineItem,
  QuotationDetailResponse,
  QaLineDataRow,
  QaSaveRequest,
  QaRunPaperStructure,
  RndLineDataRow,
  RndPrintPlate,
  RndSaveRequest,
} from "../api/quotations";
import { isPalletCartonsPerLayer, isPalletLayerCount, isPalletWrapRounds } from "./palletDiagram";
import { resolvedLineItems } from "./lineItems";
import { MOISTURE_RESISTANCE_NONE, MOISTURE_RESISTANCE_OPTIONS } from "./bm02ProductionOptions";
import { isRequiredText, strictDecimal } from "./bm02LineItems";
import { parseVndText } from "./closingForm";
import { shouldAttemptPerLineQaFetch } from "./quotationLineQaCache";
import { shouldAttemptPerLineRndFetch } from "./quotationLineRndCache";

/** Số ô lớp giấy cố định của một kết cấu (khớp `paperStructure1..7` của Sales). */
const PAPER_LAYER_COUNT = 7;
/** Số kết cấu giấy tối đa trên một dòng (QUO-06). */
export const QA_MAX_PAPER_STRUCTURES = 5;
const QA_LAYER_COUNTS = [2, 3, 5, 7];

/**
 * Một dòng QA trên form (QUO-06). `layerCount` = N của dòng Sales, chỉ dùng cho form và luật; không gửi API.
 * Kết cấu giấy giữ đủ 7 ô; form hiện N cột, payload chỉ gửi lớp 1..N.
 */
export type QaLinePayload = {
  lineNumber: number;
  layerCount: number | null;
  runBurstStandard: string;
  runCompressionStandard: string;
  runWeightLimitStandard: string;
  runEdgeCrushStandard: string;
  runSlipAngleStandard: string;
  runMoistureResistance: string;
  runMoistureResistanceTc: string;
  runQaNote: string;
  runPaperStructures: QaRunPaperStructure[];
};

/** N hợp lệ (2, 3, 5, 7) hoặc `null`. */
export function qaLayerCount(value: number | string | null | undefined): number | null {
  const n = Number(value);
  return QA_LAYER_COUNTS.includes(n) ? n : null;
}

export function emptyRunPaperStructure(): QaRunPaperStructure {
  return {
    paperTypes: Array.from({ length: PAPER_LAYER_COUNT }, () => ""),
    basisWeights: Array.from({ length: PAPER_LAYER_COUNT }, () => ""),
  };
}

function sevenLayers(values: Array<string | null | undefined> | undefined): string[] {
  return Array.from({ length: PAPER_LAYER_COUNT }, (_, index) => values?.[index] ?? "");
}

function normalizeRunPaperStructure(raw: QaRunPaperStructure | null | undefined): QaRunPaperStructure {
  return {
    paperTypes: sevenLayers(raw?.paperTypes),
    basisWeights: sevenLayers(raw?.basisWeights),
  };
}

/** Luôn có ít nhất 1 kết cấu để form có chỗ nhập. */
function withAtLeastOneStructure(sets: QaRunPaperStructure[]): QaRunPaperStructure[] {
  return sets.length > 0 ? sets : [emptyRunPaperStructure()];
}

function burstHintFromSales(line: LineItem): string {
  const parts = [line.burstWithDriverNote, line.burstWithoutDriverNote]
    .map((value) => value?.trim())
    .filter(Boolean);
  return parts.join(" / ");
}

/**
 * Prefill từ Sales vào ô QA còn trống: Bục, Nén, Trọng lượng, Chống thấm (+ TC). Ghi chú QA luôn để trống.
 * Giá trị prefill là dữ liệu thật: được lưu và tính vào dirty.
 */
function applySalesBm02QaPrefill(row: QaLinePayload, line: LineItem): QaLinePayload {
  const next = { ...row };
  const burst = burstHintFromSales(line);
  const compression = line.compressionStrengthNote?.trim() ?? "";
  const weight =
    line.productWeightG != null && Number.isFinite(line.productWeightG) ? String(line.productWeightG) : "";
  if (burst && !next.runBurstStandard.trim()) next.runBurstStandard = burst;
  if (compression && !next.runCompressionStandard.trim()) next.runCompressionStandard = compression;
  if (weight && !next.runWeightLimitStandard.trim()) next.runWeightLimitStandard = weight;
  const moisture = line.moistureResistance?.trim() ?? "";
  if (moisture && (MOISTURE_RESISTANCE_OPTIONS as readonly string[]).includes(moisture) && !next.runMoistureResistance.trim()) {
    next.runMoistureResistance = moisture;
    if (
      moisture !== MOISTURE_RESISTANCE_NONE &&
      !next.runMoistureResistanceTc.trim() &&
      line.moistureResistanceTc != null &&
      Number.isFinite(line.moistureResistanceTc)
    ) {
      next.runMoistureResistanceTc = String(line.moistureResistanceTc);
    }
  }
  return next;
}

/** Số bảng in cố định mỗi SKU (P1–P7). */
export const RND_PLATE_COUNT = 7;
/** Trame hợp lệ: 50, 55, …, 100 (khớp backend `RND_TRAME_VALUES`). */
export const RND_TRAME_VALUES = Array.from({ length: 11 }, (_, i) => String(50 + i * 5));
const RND_ANILOX_RE = /^\d{1,4}$/;

/** Một bảng in trên form: mọi ô là chuỗi (rỗng = chưa nhập). */
export type RndPlatePayload = {
  plateNo: number;
  colorSystem: string;
  formulaComposition: string;
  quota: string;
  trame: string;
  anilox: string;
};

export const RND_PLATE_FIELDS = ["colorSystem", "formulaComposition", "quota", "trame", "anilox"] as const;
export type RndPlateField = (typeof RND_PLATE_FIELDS)[number];

/** Field chữ R&D của một SKU (cột `quotation_line_items_rnd`). */
export const RND_TEXT_FIELDS = [
  "layoutCode",
  "layoutQuoteCode",
  "dieCode",
  "dieQuoteCode",
  "productionPlan",
  "rndNote",
  "fluteKind",
  "creasing",
  "sheetSize",
  "fluteOther",
  "printOtherNotes",
  "finishGlue",
  "finishStaple",
  "finishDieCut",
  "filmLamination",
  "bundlingMethod",
  "palletNotes",
] as const;
export type RndTextField = (typeof RND_TEXT_FIELDS)[number];

/** Một dòng R&D trên form (QUO-06/07): toàn bộ dữ liệu R&D theo SKU, gồm Sóng, In ấn P1–P7, Thành phẩm. */
export type RndLinePayload = { lineNumber: number; printingPlateCost: string; dieCost: string } & Record<
  RndTextField,
  string
> & {
    palletCartonsPerLayer: number | null;
    palletLayers: number | null;
    palletWrapRounds: number;
    printPlates: RndPlatePayload[];
  };

export const rndPlateHasData = (plate: RndPlatePayload): boolean => RND_PLATE_FIELDS.some((field) => plate[field].trim() !== "");

/**
 * Số bảng in (P1..Pn) form R&D hiện lúc đầu: thừa hưởng «Số màu mực» của Sales, nhưng không bao giờ giấu bảng đã có dữ liệu
 * (lấy số lớn hơn giữa số màu Sales và P có dữ liệu cao nhất). Sales chưa có số màu (hoặc chưa tải) thì chỉ theo dữ liệu.
 */
export function rndInitialPlateCount(printPlates: RndPlatePayload[], salesColorCount: number | null | undefined): number {
  const fromSales =
    salesColorCount != null && Number.isInteger(salesColorCount) ? Math.min(Math.max(salesColorCount, 0), RND_PLATE_COUNT) : 0;
  let highestFilled = 0;
  for (const plate of printPlates) if (rndPlateHasData(plate)) highestFilled = Math.max(highestFilled, plate.plateNo);
  return Math.max(fromSales, highestFilled);
}

/** Bớt bảng in từ P(visible) trở xuống còn (visible - 1): xóa trắng dữ liệu của bảng bị bớt để không giữ dữ liệu bị giấu. */
export function rndClearPlate(printPlates: RndPlatePayload[], plateNo: number): RndPlatePayload[] {
  return printPlates.map((plate) =>
    plate.plateNo === plateNo ? { plateNo, colorSystem: "", formulaComposition: "", quota: "", trame: "", anilox: "" } : plate,
  );
}

export function emptyRndPrintPlates(): RndPlatePayload[] {
  return Array.from({ length: RND_PLATE_COUNT }, (_, i) => ({
    plateNo: i + 1,
    colorSystem: "",
    formulaComposition: "",
    quota: "",
    trame: "",
    anilox: "",
  }));
}

export function emptyQaLinePayload(lineNumber: number, layerCount: number | null = null): QaLinePayload {
  return {
    lineNumber,
    layerCount: qaLayerCount(layerCount),
    runBurstStandard: "",
    runCompressionStandard: "",
    runWeightLimitStandard: "",
    runEdgeCrushStandard: "",
    runSlipAngleStandard: "",
    runMoistureResistance: "",
    runMoistureResistanceTc: "",
    runQaNote: "",
    runPaperStructures: [],
  };
}

export function emptyRndLinePayload(lineNumber: number): RndLinePayload {
  const texts = Object.fromEntries(RND_TEXT_FIELDS.map((key) => [key, ""])) as Record<RndTextField, string>;
  return {
    lineNumber,
    printingPlateCost: "",
    dieCost: "",
    ...texts,
    palletCartonsPerLayer: null,
    palletLayers: null,
    palletWrapRounds: 0,
    printPlates: emptyRndPrintPlates(),
  };
}

/** Dữ liệu đã lưu từ API (không prefill). Key cũ đã bỏ ở `052` bị bỏ qua; thiếu key mới → rỗng. */
function qaRowFromApi(row: QaLineDataRow): Partial<QaLinePayload> {
  return {
    runBurstStandard: row.runBurstStandard ?? "",
    runCompressionStandard: row.runCompressionStandard ?? "",
    runWeightLimitStandard: row.runWeightLimitStandard ?? "",
    runEdgeCrushStandard: row.runEdgeCrushStandard ?? "",
    runSlipAngleStandard: row.runSlipAngleStandard ?? "",
    runMoistureResistance: row.runMoistureResistance ?? "",
    runMoistureResistanceTc:
      row.runMoistureResistanceTc != null && Number.isFinite(Number(row.runMoistureResistanceTc))
        ? String(Number(row.runMoistureResistanceTc))
        : "",
    runQaNote: row.runQaNote ?? "",
    runPaperStructures: (row.runPaperStructures ?? []).map((item) => normalizeRunPaperStructure(item)),
  };
}

function savedQaApiRow(detail: QuotationDetailResponse, lineNumber: number): QaLineDataRow | undefined {
  return (detail.qaData?.qaLineData ?? []).find((row) => row.lineNumber === lineNumber);
}

/** Dòng QA như đã lưu (API hoặc rỗng), chưa prefill. */
export function qaSavedLinePayload(line: LineItem, api?: QaLineDataRow | null): QaLinePayload {
  const n = line.lineNumber;
  const merged: QaLinePayload = {
    ...emptyQaLinePayload(n, line.layerCount ?? null),
    ...(api ? qaRowFromApi(api) : {}),
    lineNumber: n,
    layerCount: qaLayerCount(line.layerCount),
  };
  return { ...merged, runPaperStructures: withAtLeastOneStructure(merged.runPaperStructures) };
}

/** Đã có dữ liệu QA lưu trên server (ít nhất một ô khác rỗng). */
function qaApiRowHasData(api: QaLineDataRow | null | undefined): boolean {
  if (!api) return false;
  const saved = qaRowFromApi(api);
  const texts = [
    saved.runBurstStandard,
    saved.runCompressionStandard,
    saved.runWeightLimitStandard,
    saved.runEdgeCrushStandard,
    saved.runSlipAngleStandard,
    saved.runMoistureResistance,
    saved.runMoistureResistanceTc,
    saved.runQaNote,
  ];
  if (texts.some((value) => (value ?? "").trim())) return true;
  return (saved.runPaperStructures ?? []).some((set) =>
    [...set.paperTypes, ...set.basisWeights].some((value) => value.trim()),
  );
}

/**
 * Dòng QA trên form = đã lưu + prefill Sales vào ô trống. Prefill chỉ áp khi dòng chưa có dữ liệu QA
 * nào trên server, để ô QA cố ý để trống không bị prefill lại sau khi lưu (dirty về false sau Lưu).
 */
export function composeQaLinePayload(line: LineItem, api?: QaLineDataRow | null): QaLinePayload {
  const saved = qaSavedLinePayload(line, api);
  return qaApiRowHasData(api) ? saved : applySalesBm02QaPrefill(saved, line);
}

/** Chữ ký đã lưu theo dòng, cho các dòng đã biết dữ liệu server (bulk `qaData` hoặc cache per-line). */
export function buildQaSavedSignatures(
  detail: QuotationDetailResponse,
  qaApiByLine?: (lineNumber: number) => QaLineDataRow | undefined,
): Record<number, string> {
  const out: Record<number, string> = {};
  const bulk = serverSupportsQaLinePersist(detail);
  for (const li of resolvedLineItems(detail)) {
    const api = qaApiByLine?.(li.lineNumber) ?? savedQaApiRow(detail, li.lineNumber);
    if (api || bulk) out[li.lineNumber] = qaLineSignature(qaSavedLinePayload(li, api));
  }
  return out;
}

/** One QA editor row per line; `qaApiByLine` = dữ liệu QA đã lưu theo dòng (cache GET per-line), nếu có. */
export function buildQaLineState(
  detail: QuotationDetailResponse,
  qaApiByLine?: (lineNumber: number) => QaLineDataRow | undefined,
): QaLinePayload[] {
  return resolvedLineItems(detail).map((li) =>
    composeQaLinePayload(li, qaApiByLine?.(li.lineNumber) ?? savedQaApiRow(detail, li.lineNumber)),
  );
}

/**
 * State ban đầu / dựng lại của form QA (chỉ màn sửa). Chưa biết dữ liệu server của dòng (chưa GET) → để trống, KHÔNG prefill Sales
 * (prefill chỉ áp sau khi GET xác nhận dòng chưa có dữ liệu QA, xem `composeQaLinePayload`). Đã biết → `composeQaLinePayload`.
 */
export function buildQaFormLineState(
  detail: QuotationDetailResponse,
  qaApiByLine?: (lineNumber: number) => QaLineDataRow | undefined,
  /** `false` (màn xem): luôn hiện đúng dữ liệu QA đã lưu, không prefill Sales. */
  prefill = true,
): QaLinePayload[] {
  return resolvedLineItems(detail).map((li) => {
    const api = qaApiByLine?.(li.lineNumber) ?? savedQaApiRow(detail, li.lineNumber);
    return api && prefill ? composeQaLinePayload(li, api) : qaSavedLinePayload(li, api);
  });
}

export function buildQaLinePayloadForLine(
  detail: QuotationDetailResponse,
  lineNumber: number,
  lineOverride?: LineItem,
  api?: QaLineDataRow,
): QaLinePayload | null {
  const lines = resolvedLineItems(detail);
  const li = lineOverride ?? lines.find((row) => row.lineNumber === lineNumber);
  if (!li) return null;
  return composeQaLinePayload(li, api ?? savedQaApiRow(detail, lineNumber));
}

/** Landing `lineItems` thiếu BM02 — cần GET `.../line-items/{n}/sales` để prefill QA từ Sales. */
export function qaLineItemNeedsSalesEnrichment(line: LineItem): boolean {
  const hasPaper = Boolean(line.paperStructureNote?.trim());
  const hasBurst = Boolean(line.burstWithDriverNote?.trim() || line.burstWithoutDriverNote?.trim());
  const hasCompression = Boolean(line.compressionStrengthNote?.trim());
  const hasWeight = line.productWeightG != null && Number.isFinite(line.productWeightG);
  const hasMoisture = Boolean(line.moistureResistance?.trim());
  return !(hasPaper || hasBurst || hasCompression || hasWeight || hasMoisture);
}

const cellText = (value: unknown): string => (value == null ? "" : String(value));

function platesFromApi(plates: RndPrintPlate[] | null | undefined): RndPlatePayload[] {
  const out = emptyRndPrintPlates();
  for (const plate of plates ?? []) {
    const index = Number(plate?.plateNo) - 1;
    if (!Number.isInteger(index) || index < 0 || index >= RND_PLATE_COUNT) continue;
    for (const field of RND_PLATE_FIELDS) out[index][field] = cellText(plate[field]);
  }
  return out;
}

function rndRowFromApi(row: RndLineDataRow): Omit<RndLinePayload, "lineNumber"> {
  const texts = Object.fromEntries(RND_TEXT_FIELDS.map((key) => [key, cellText(row[key])])) as Record<
    RndTextField,
    string
  >;
  return {
    printingPlateCost: rndCostText(row.printingPlateCost),
    dieCost: rndCostText(row.dieCost),
    ...texts,
    palletCartonsPerLayer: row.palletCartonsPerLayer ?? null,
    palletLayers: row.palletLayers ?? null,
    palletWrapRounds: row.palletWrapRounds ?? 0,
    printPlates: platesFromApi(row.printPlates),
  };
}

function savedRndApiRow(detail: QuotationDetailResponse, lineNumber: number): RndLineDataRow | undefined {
  return (detail.rndData?.rndLineData ?? []).find((row) => row.lineNumber === lineNumber);
}

/** Dòng R&D như đã lưu (API hoặc rỗng). */
export function rndSavedLinePayload(lineNumber: number, api?: RndLineDataRow | null): RndLinePayload {
  return api ? { ...rndRowFromApi(api), lineNumber } : emptyRndLinePayload(lineNumber);
}

/** One R&D editor row per line; `rndApiByLine` = dữ liệu R&D đã lưu theo dòng (cache GET per-line), nếu có. */
export function buildRndLineState(
  detail: QuotationDetailResponse,
  rndApiByLine?: (lineNumber: number) => RndLineDataRow | undefined,
): RndLinePayload[] {
  return resolvedLineItems(detail).map((li) =>
    rndSavedLinePayload(li.lineNumber, rndApiByLine?.(li.lineNumber) ?? savedRndApiRow(detail, li.lineNumber)),
  );
}

/** Chữ ký đã lưu theo dòng, cho các dòng đã biết dữ liệu server (bulk `rndData.rndLineData` hoặc cache per-line). */
export function buildRndSavedSignatures(
  detail: QuotationDetailResponse,
  rndApiByLine?: (lineNumber: number) => RndLineDataRow | undefined,
): Record<number, string> {
  const out: Record<number, string> = {};
  const bulk = serverSupportsRndLinePersist(detail);
  for (const li of resolvedLineItems(detail)) {
    const api = rndApiByLine?.(li.lineNumber) ?? savedRndApiRow(detail, li.lineNumber);
    if (api || bulk) out[li.lineNumber] = rndLineSignature(rndSavedLinePayload(li.lineNumber, api));
  }
  return out;
}

/** TC chống thấm: cùng cách đọc số với Sales BM02 (`isRequiredText` + `strictDecimal`, dấu phẩy thành chấm). */
function positiveTc(text: string): boolean {
  if (!isRequiredText(text)) return false;
  const n = strictDecimal(text);
  return n != null && n > 0;
}

/**
 * Lỗi đầu tiên của một dòng QA, cùng luật và câu chữ với backend (`qaLineRules.js`), hoặc `null`.
 */
export function qaLineError(row: QaLinePayload): string | null {
  const n = row.lineNumber;
  const layers = qaLayerCount(row.layerCount);
  if (layers == null) return `Dòng ${n} — Số lớp của dòng Sales phải là 2, 3, 5 hoặc 7 trước khi QA lưu.`;
  if (!row.runBurstStandard.trim()) return `Dòng ${n} — Nhập Bục`;
  if (!row.runCompressionStandard.trim()) return `Dòng ${n} — Nhập Nén`;
  const moisture = row.runMoistureResistance.trim();
  if (!moisture) return `Dòng ${n} — Chọn Chống thấm`;
  if (!(MOISTURE_RESISTANCE_OPTIONS as readonly string[]).includes(moisture)) return `Dòng ${n} — Chống thấm không hợp lệ`;
  if (moisture === MOISTURE_RESISTANCE_NONE) {
    if (row.runMoistureResistanceTc.trim()) return `Dòng ${n} — TC chống thấm phải để trống khi Không chống thấm`;
  } else if (!positiveTc(row.runMoistureResistanceTc)) {
    return `Dòng ${n} — Nhập TC chống thấm (lớn hơn 0)`;
  }
  const sets = row.runPaperStructures;
  if (sets.length === 0) return `Dòng ${n} — Nhập ít nhất 1 kết cấu giấy`;
  if (sets.length > QA_MAX_PAPER_STRUCTURES) return `Dòng ${n} — Tối đa ${QA_MAX_PAPER_STRUCTURES} kết cấu giấy`;
  for (let si = 0; si < sets.length; si++) {
    const label = `Dòng ${n} — Kết cấu giấy ${si + 1}`;
    for (let li = 0; li < layers; li++) {
      if (!(sets[si].paperTypes[li] ?? "").trim()) return `${label}, lớp ${li + 1}: nhập loại giấy`;
      if (!(sets[si].basisWeights[li] ?? "").trim()) return `${label}, lớp ${li + 1}: nhập định lượng`;
    }
  }
  return null;
}

export function validateQaLines(rows: QaLinePayload[]): string[] {
  return rows.map(qaLineError).filter((error): error is string => error != null);
}

/** Chi phí VNĐ: cùng quy tắc `parseVndText` (chấm ngăn nghìn, phẩy thập phân), không nhận dấu âm/số mũ; rỗng → null. */
function rndCostValue(text: string): number | null {
  if (!text.trim()) return null;
  return /^[\d.,\s]+$/.test(text) ? parseVndText(text) : Number.NaN;
}

/** Chi phí đã lưu → chữ trong ô: phẩy thập phân, để `rndCostValue` không đọc nhầm «1.125» thành 1125. */
const rndCostText = (value: unknown): string => (value != null ? String(Number(value)).replace(".", ",") : "");

const validCost = (text: string): boolean => {
  const n = rndCostValue(text);
  return n != null && Number.isFinite(n) && n >= 0;
};

/** Lỗi đầu tiên của một dòng R&D, cùng luật và câu chữ với backend (`rndLineRules.js`), hoặc `null`. */
export function rndLineError(row: RndLinePayload): string | null {
  const n = row.lineNumber;
  if (!validCost(row.printingPlateCost)) return `Dòng ${n} — Nhập Chi phí bản in (số ≥ 0)`;
  if (!validCost(row.dieCost)) return `Dòng ${n} — Nhập Chi phí khuôn bế (số ≥ 0)`;
  if (!row.productionPlan.trim()) return `Dòng ${n} — Nhập Phương án sản xuất`;
  if (!isPalletCartonsPerLayer(row.palletCartonsPerLayer)) return `Dòng ${n} — Chọn số thùng/lớp pallet (10–16)`;
  if (!isPalletLayerCount(row.palletLayers)) return `Dòng ${n} — Chọn số lớp pallet (4–7)`;
  if (!isPalletWrapRounds(row.palletWrapRounds)) return `Dòng ${n} — Số vòng màng phim không hợp lệ (0–10)`;
  for (const plate of row.printPlates) {
    const label = `Dòng ${n} — Bảng in P${plate.plateNo}`;
    const anilox = plate.anilox.trim();
    if (anilox && !RND_ANILOX_RE.test(anilox)) return `${label}: Anilox chỉ gồm chữ số, tối đa 4 ký tự`;
    const trame = plate.trame.trim();
    if (trame && !RND_TRAME_VALUES.includes(trame)) return `${label}: Trame phải là 50, 55, …, 100`;
  }
  return null;
}

export function validateRndLines(rows: RndLinePayload[]): string[] {
  return rows.map(rndLineError).filter((error): error is string => error != null);
}

/** GET detail exposes `qaLineData` key — required before PUT line-array matches backend. */
export function serverSupportsQaLinePersist(detail: QuotationDetailResponse): boolean {
  const q = detail.qaData;
  return q != null && "qaLineData" in q;
}

export function serverSupportsRndLinePersist(detail: QuotationDetailResponse): boolean {
  const r = detail.rndData;
  return r != null && "rndLineData" in r;
}

/** Cho phép nhập form QA khi role được edit — bulk hoặc per-line GET chưa bị 404. */
export function qaLineFormEditable(detail: QuotationDetailResponse, canEditRole: boolean): boolean {
  if (!canEditRole) return false;
  return serverSupportsQaLinePersist(detail) || shouldAttemptPerLineQaFetch();
}

/** Cho phép nhập form R&D khi role được edit — bulk hoặc per-line GET chưa bị 404. */
export function rndLineFormEditable(detail: QuotationDetailResponse, canEditRole: boolean): boolean {
  if (!canEditRole) return false;
  return serverSupportsRndLinePersist(detail) || shouldAttemptPerLineRndFetch();
}

/** Payload PUT: chỉ lớp 1..N của mỗi kết cấu; TC là số, `null` khi «Không chống thấm» hoặc trống. */
export function qaLinePayloadToApiRow(row: QaLinePayload): QaLineDataRow {
  const layers = qaLayerCount(row.layerCount) ?? PAPER_LAYER_COUNT;
  const moisture = row.runMoistureResistance.trim();
  const tc = moisture === MOISTURE_RESISTANCE_NONE ? null : strictDecimal(row.runMoistureResistanceTc);
  return {
    lineNumber: row.lineNumber,
    runBurstStandard: row.runBurstStandard.trim() || null,
    runCompressionStandard: row.runCompressionStandard.trim() || null,
    runWeightLimitStandard: row.runWeightLimitStandard.trim() || null,
    runEdgeCrushStandard: row.runEdgeCrushStandard.trim() || null,
    runSlipAngleStandard: row.runSlipAngleStandard.trim() || null,
    runMoistureResistance: moisture || null,
    runMoistureResistanceTc: tc,
    runQaNote: row.runQaNote.trim() || null,
    runPaperStructures: row.runPaperStructures.map((item) => ({
      paperTypes: sevenLayers(item.paperTypes).slice(0, layers).map((value) => value.trim()),
      basisWeights: sevenLayers(item.basisWeights).slice(0, layers).map((value) => value.trim()),
    })),
  };
}

/** Một kết cấu giấy thành chuỗi đọc: «Lớp 1: Kraft 150 · Lớp 2: …» (lớp 1..N; trống → ""). */
export function qaPaperStructureSummary(set: QaRunPaperStructure, layerCount: number | null): string {
  const layers = qaLayerCount(layerCount) ?? PAPER_LAYER_COUNT;
  const parts: string[] = [];
  for (let index = 0; index < layers; index++) {
    const text = [set.paperTypes[index], set.basisWeights[index]].map((v) => (v ?? "").trim()).filter(Boolean).join(" ");
    if (text) parts.push(`Lớp ${index + 1}: ${text}`);
  }
  return parts.join(" · ");
}

/** Chữ ký so sánh dirty: form đang nhập vs dữ liệu đã lưu, theo đúng payload sẽ gửi. */
export function qaLineSignature(row: QaLinePayload): string {
  return JSON.stringify(qaLinePayloadToApiRow(row));
}

/**
 * Body `PUT /quotations/{code}/qa`: mọi dòng của form, theo thứ tự dòng. Dòng trong `detailLineNumbers` (dirty)
 * gửi `includesQaDetail: true` kèm đủ field; dòng còn lại (kể cả chưa mở) chỉ `{ lineNumber, includesQaDetail: false }`.
 */
export function qaSaveBody(lines: QaLinePayload[], detailLineNumbers: Iterable<number>): QaSaveRequest {
  const detail = new Set(detailLineNumbers);
  return {
    lineItems: [...lines]
      .sort((a, b) => a.lineNumber - b.lineNumber)
      .map((row) =>
        detail.has(row.lineNumber)
          ? { ...qaLinePayloadToApiRow(row), includesQaDetail: true }
          : { lineNumber: row.lineNumber, includesQaDetail: false },
      ),
  };
}

/** Payload PUT một dòng R&D: chữ rỗng → null, chi phí là số (rỗng → null), đủ 7 bảng in. */
export function rndLinePayloadToApiRow(row: RndLinePayload): RndLineDataRow {
  const texts = Object.fromEntries(RND_TEXT_FIELDS.map((key) => [key, row[key].trim() || null])) as Record<
    RndTextField,
    string | null
  >;
  const cost = (text: string) => {
    const n = rndCostValue(text);
    return n != null && Number.isFinite(n) ? n : null;
  };
  return {
    lineNumber: row.lineNumber,
    printingPlateCost: cost(row.printingPlateCost),
    dieCost: cost(row.dieCost),
    ...texts,
    palletCartonsPerLayer: row.palletCartonsPerLayer,
    palletLayers: row.palletLayers,
    palletWrapRounds: row.palletWrapRounds,
    printPlates: row.printPlates.map((plate) => ({
      plateNo: plate.plateNo,
      colorSystem: plate.colorSystem.trim() || null,
      formulaComposition: plate.formulaComposition.trim() || null,
      quota: plate.quota.trim() || null,
      trame: plate.trame.trim() || null,
      anilox: plate.anilox.trim() || null,
    })),
  };
}

/** Chữ ký so sánh dirty R&D: form đang nhập vs dữ liệu đã lưu, theo đúng payload sẽ gửi. */
export function rndLineSignature(row: RndLinePayload): string {
  return JSON.stringify(rndLinePayloadToApiRow(row));
}

/**
 * Body `PUT /quotations/{code}/rnd`: mọi dòng, theo thứ tự dòng. Dòng trong `detailLineNumbers` (dirty) gửi
 * `includesRndDetail: true` kèm đủ field; dòng còn lại chỉ `{ lineNumber, includesRndDetail: false }`.
 */
export function rndSaveBody(lines: RndLinePayload[], detailLineNumbers: Iterable<number>): RndSaveRequest {
  const detail = new Set(detailLineNumbers);
  return {
    lineItems: [...lines]
      .sort((a, b) => a.lineNumber - b.lineNumber)
      .map((row) =>
        detail.has(row.lineNumber)
          ? { ...rndLinePayloadToApiRow(row), includesRndDetail: true }
          : { lineNumber: row.lineNumber, includesRndDetail: false },
      ),
  };
}
