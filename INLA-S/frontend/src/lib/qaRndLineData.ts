import type {
  LineItem,
  QuotationDetailResponse,
  QaLineDataRow,
  QaSaveRequest,
  QaRunPaperStructure,
  RndData,
  RndLineDataRow,
} from "../api/quotations";
import { isPalletCartonsPerLayer, isPalletLayerCount, isPalletWrapRounds } from "./palletDiagram";
import { resolvedLineItems } from "./lineItems";
import { MOISTURE_RESISTANCE_NONE, MOISTURE_RESISTANCE_OPTIONS } from "./bm02ProductionOptions";
import { isRequiredText, strictDecimal } from "./bm02LineItems";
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
 * Prefill từ Sales vào ô QA còn trống: Bục, Nén, Trọng lượng, Chống thấm (+ TC), Ghi chú.
 * Giá trị prefill là dữ liệu thật: được lưu và tính vào dirty.
 */
function applySalesBm02QaPrefill(row: QaLinePayload, line: LineItem): QaLinePayload {
  const next = { ...row };
  const burst = burstHintFromSales(line);
  const compression = line.compressionStrengthNote?.trim() ?? "";
  const note = line.paperStructureNote?.trim() ?? "";
  const weight =
    line.productWeightG != null && Number.isFinite(line.productWeightG) ? String(line.productWeightG) : "";
  if (burst && !next.runBurstStandard.trim()) next.runBurstStandard = burst;
  if (compression && !next.runCompressionStandard.trim()) next.runCompressionStandard = compression;
  if (weight && !next.runWeightLimitStandard.trim()) next.runWeightLimitStandard = weight;
  if (note && !next.runQaNote.trim()) next.runQaNote = note;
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

export type RndLinePayload = {
  lineNumber: number;
  printingPlateCost: string;
  dieCost: string;
  layoutCode: string;
  layoutQuoteCode: string;
  dieCode: string;
  dieQuoteCode: string;
  productionPlan: string;
  rndNote: string;
  palletCartonsPerLayer: number | null;
  palletLayers: number | null;
  palletWrapRounds: number;
};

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
  return {
    lineNumber,
    printingPlateCost: "",
    dieCost: "",
    layoutCode: "",
    layoutQuoteCode: "",
    dieCode: "",
    dieQuoteCode: "",
    productionPlan: "",
    rndNote: "",
    palletCartonsPerLayer: null,
    palletLayers: null,
    palletWrapRounds: 0,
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

function legacyRndFields(rnd: RndData | null | undefined): Omit<RndLinePayload, "lineNumber"> {
  return {
    printingPlateCost: rnd?.printingPlateCost != null ? String(rnd.printingPlateCost) : "",
    dieCost: rnd?.dieCost != null ? String(rnd.dieCost) : "",
    layoutCode: rnd?.layoutCode ?? "",
    layoutQuoteCode: rnd?.layoutQuoteCode ?? "",
    dieCode: rnd?.dieCode ?? "",
    dieQuoteCode: rnd?.dieQuoteCode ?? "",
    productionPlan: rnd?.productionPlan ?? "",
    rndNote: rnd?.rndNote ?? "",
    palletCartonsPerLayer: rnd?.palletCartonsPerLayer ?? null,
    palletLayers: rnd?.palletLayers ?? null,
    palletWrapRounds: rnd?.palletWrapRounds ?? 0,
  };
}

function rndRowFromApi(row: RndLineDataRow): Partial<RndLinePayload> {
  return {
    printingPlateCost: row.printingPlateCost != null ? String(row.printingPlateCost) : "",
    dieCost: row.dieCost != null ? String(row.dieCost) : "",
    layoutCode: row.layoutCode ?? "",
    layoutQuoteCode: row.layoutQuoteCode ?? "",
    dieCode: row.dieCode ?? "",
    dieQuoteCode: row.dieQuoteCode ?? "",
    productionPlan: row.productionPlan ?? "",
    rndNote: row.rndNote ?? "",
    palletCartonsPerLayer: row.palletCartonsPerLayer ?? null,
    palletLayers: row.palletLayers ?? null,
    palletWrapRounds: row.palletWrapRounds ?? 0,
  };
}

export function buildRndLineState(detail: QuotationDetailResponse): RndLinePayload[] {
  const lines = resolvedLineItems(detail);
  const rnd = detail.rndData;
  const legacy = rnd ? legacyRndFields(rnd) : ({} as Omit<RndLinePayload, "lineNumber">);
  const perLine = new Map((rnd?.rndLineData ?? []).map((row) => [row.lineNumber, row]));

  return lines.map((li) => {
    const n = li.lineNumber;
    const fromApi = perLine.get(n);
    return {
      ...emptyRndLinePayload(n),
      ...legacy,
      ...(fromApi ? rndRowFromApi(fromApi) : {}),
      lineNumber: n,
    };
  });
}

export type RndLineCosts = Record<number, { printingPlateCost: number | null; dieCost: number | null }>;

const costOrNull = (v: string): number | null => (v.trim() === "" ? null : Number(v));

export function rndLineCostsByLine(detail: QuotationDetailResponse): RndLineCosts {
  const out: RndLineCosts = {};
  for (const row of buildRndLineState(detail)) {
    out[row.lineNumber] = { printingPlateCost: costOrNull(row.printingPlateCost), dieCost: costOrNull(row.dieCost) };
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

export function validateRndLines(rows: RndLinePayload[]): string[] {
  const errors: string[] = [];
  for (const row of rows) {
    const n = row.lineNumber;
    if (!row.productionPlan.trim()) errors.push(`Dòng ${n} — Phương án sản xuất (RND-11)`);
    if (!isPalletCartonsPerLayer(row.palletCartonsPerLayer)) {
      errors.push(`Dòng ${n} — Chọn số thùng/lớp pallet (10–16)`);
    }
    if (!isPalletLayerCount(row.palletLayers)) {
      errors.push(`Dòng ${n} — Chọn số lớp pallet (4–7)`);
    }
    if (!isPalletWrapRounds(row.palletWrapRounds)) {
      errors.push(`Dòng ${n} — Số vòng màng phim không hợp lệ (0–10)`);
    }
  }
  return errors;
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


export function mergeRndLinePayloadFromPerLineGet(row: RndLinePayload, api: RndLineDataRow): RndLinePayload {
  return { ...row, ...rndRowFromApi(api), lineNumber: row.lineNumber };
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

export function rndLinePayloadToApiRow(row: RndLinePayload): RndLineDataRow {
  return {
    lineNumber: row.lineNumber,
    printingPlateCost: row.printingPlateCost === "" ? 0 : Number(row.printingPlateCost),
    dieCost: row.dieCost === "" ? 0 : Number(row.dieCost),
    layoutCode: row.layoutCode.trim() || undefined,
    layoutQuoteCode: row.layoutQuoteCode.trim() || undefined,
    dieCode: row.dieCode.trim() || undefined,
    dieQuoteCode: row.dieQuoteCode.trim() || undefined,
    productionPlan: row.productionPlan.trim() || undefined,
    rndNote: row.rndNote.trim() || undefined,
    palletCartonsPerLayer: row.palletCartonsPerLayer ?? undefined,
    palletLayers: row.palletLayers ?? undefined,
    palletWrapRounds: row.palletWrapRounds,
  };
}

export function rndDataFromLinePayloads(lines: RndLinePayload[]): RndData {
  return { rndLineData: lines.map(rndLinePayloadToApiRow) };
}
