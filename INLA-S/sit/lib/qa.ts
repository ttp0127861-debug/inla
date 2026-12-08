import type { Browser, Page } from "@playwright/test";
import { apiCall, pageAs } from "./fixtures.ts";
import { createDraftFor, expect, submittableLine, submitViaApi, type SitCustomer } from "./sale-submit.ts";
import { RUN_TAG } from "./app.ts";
import { inPool } from "./prepare.ts";
import type { AuditEvent, HistoryResponse, QaLineItemInput, QaSaveResponse, QuotationLineItemQa } from "./api/index.ts";

/**
 * Bộ SIT QA (QUO-06): QA lưu tiêu chuẩn kỹ thuật theo dòng bằng một `PUT /quotations/{code}/qa` cho mọi dòng
 * (`QaSaveRequest` trong `backend/quotation/openapi.yaml`). Đúng bảng kiểm qua API đọc: `GET …/line-items/{n}/qa`
 * và audit `GET /quotations/{code}/history`. Không truy vấn DB.
 */

/** Số lớp N của 4 dòng chuẩn: dòng 1..4 = 2, 3, 5, 7 lớp. */
export const QA_LAYERS = [2, 3, 5, 7] as const;
export const QA_MAX_SETS = 5;
export const PAPER_SLOTS = 7;

/** Sóng hợp lệ theo số lớp (backend `FLUTE_TYPES_BY_LAYER_COUNT`). */
const FLUTE_BY_LAYERS: Record<number, string> = { 2: "B", 3: "B", 5: "BC", 7: "CBE" };

export const MOISTURE_VALUES = ["Không chống thấm", "Chống thấm mặt ngoài", "Chống thấm mặt trong", "Chống thấm 2 mặt"] as const;
export const MOISTURE_NONE = "Không chống thấm" as const;

/** Kết cấu giấy Sales của lớp `i` (ⓘ kết cấu giấy hiện chuỗi này). */
export const salesPaper = (i: number) => `Sales lớp ${i} giấy ${100 + i}`;

/**
 * Dòng Sales đủ điều kiện gửi với N lớp: sóng hợp lệ, `paperStructure1..N` đủ, `N+1..7` trống,
 * Chống thấm 2 mặt + TC 140 (để form QA prefill và ⓘ Chống thấm có nội dung).
 */
export function qaSalesLine(lineNumber: number, layers: number, name: string, overrides: Record<string, unknown> = {}): Record<string, unknown> {
  const paper: Record<string, string | null> = {};
  for (let i = 1; i <= PAPER_SLOTS; i++) paper[`paperStructure${i}`] = i <= layers ? salesPaper(i) : null;
  return submittableLine(lineNumber, name, {
    layerCount: layers,
    fluteType: FLUTE_BY_LAYERS[layers],
    ...paper,
    moistureResistance: "Chống thấm 2 mặt",
    moistureResistanceTc: 140,
    ...overrides,
  });
}

/**
 * Báo giá đã gửi (qa_rnd_review) của khách SIT, mỗi dòng một số lớp trong `layers`. Mã được đẩy vào `tracked`
 * để fixture dọn (ADMIN cancel).
 */
export async function createQaQuotation(
  browser: Browser,
  customer: SitCustomer,
  tracked: string[],
  name: string,
  layers: readonly number[] = QA_LAYERS,
): Promise<string> {
  const sales = await pageAs(browser, "sales");
  try {
    const code = await createDraftFor(
      sales.page,
      customer,
      layers.map((n, index) => qaSalesLine(index + 1, n, `${name} dòng ${index + 1} (${n} lớp)`)),
    );
    tracked.push(code);
    const submitted = await submitViaApi(sales.page, code);
    expect(submitted.status, `submit ${code}: ${JSON.stringify(submitted.json)}`).toBe(200);
    return code;
  } finally {
    await sales.close();
  }
}

/** Một kết cấu giấy hợp lệ cho N lớp (chỉ gửi lớp 1..N). `tag` để phân biệt các bộ. */
export function paperSet(layers: number, tag = "A"): { paperTypes: string[]; basisWeights: string[] } {
  return {
    paperTypes: Array.from({ length: layers }, (_, i) => `${tag}${i + 1}`),
    basisWeights: Array.from({ length: layers }, (_, i) => String(100 + 10 * i + tag.charCodeAt(0) % 10)),
  };
}

/** Payload QA đầy đủ, hợp lệ cho một dòng N lớp (mọi field). */
export function fullQa(lineNumber: number, layers: number, opts: { sets?: number; tag?: string } = {}): QaLineItemInput {
  const tag = opts.tag ?? "Q";
  return {
    lineNumber,
    includesQaDetail: true,
    runBurstStandard: `${tag} bục ${lineNumber}`,
    runCompressionStandard: `${tag} nén ${lineNumber}`,
    runWeightLimitStandard: `${tag} trọng lượng ${lineNumber}`,
    runEdgeCrushStandard: `${tag} nén cạnh ${lineNumber}`,
    runSlipAngleStandard: `${tag} góc ${lineNumber}`,
    runMoistureResistance: "Chống thấm mặt ngoài",
    runMoistureResistanceTc: 12.5,
    runQaNote: `${tag} ghi chú ${lineNumber}`,
    runPaperStructures: Array.from({ length: opts.sets ?? 1 }, (_, s) => paperSet(layers, String.fromCharCode(65 + s))),
  };
}

/** Payload QA tối thiểu hợp lệ (chỉ field bắt buộc). */
export function minimalQa(lineNumber: number, layers: number): QaLineItemInput {
  return {
    lineNumber,
    runBurstStandard: "8",
    runCompressionStandard: "350",
    runMoistureResistance: MOISTURE_NONE,
    runMoistureResistanceTc: null,
    runPaperStructures: [paperSet(layers)],
  };
}

/** Dòng giữ nguyên (`includesQaDetail: false`). */
export const keep = (lineNumber: number): QaLineItemInput => ({ lineNumber, includesQaDetail: false });

/** Body đủ mọi dòng `1..count`: dòng có trong `lines` gửi như vậy, dòng còn lại `keep`. */
export function bodyFor(count: number, lines: QaLineItemInput[]): { lineItems: QaLineItemInput[] } {
  return {
    lineItems: Array.from({ length: count }, (_, i) => lines.find((l) => l.lineNumber === i + 1) ?? keep(i + 1)),
  };
}

export async function putQa(page: Page, code: string, body: unknown): Promise<{ status: number; json: unknown }> {
  return apiCall(page, "PUT", `/quotations/${code}/qa`, body);
}

/** PUT phải 200; trả `lineItems` của response. */
export async function saveQaOk(page: Page, code: string, body: unknown): Promise<QuotationLineItemQa[]> {
  const res = await putQa(page, code, body);
  expect(res.status, `PUT /qa: ${JSON.stringify(res.json)}`).toBe(200);
  return (res.json as QaSaveResponse).lineItems;
}

/** `GET …/line-items/{n}/qa` (phải 200). */
export async function readQa(page: Page, code: string, lineNumber: number): Promise<QuotationLineItemQa> {
  const res = await apiCall(page, "GET", `/quotations/${code}/line-items/${lineNumber}/qa`);
  expect(res.status, `GET line ${lineNumber} qa`).toBe(200);
  return res.json as QuotationLineItemQa;
}

export async function readAllQa(page: Page, code: string, count: number): Promise<QuotationLineItemQa[]> {
  const rows: QuotationLineItemQa[] = [];
  for (let n = 1; n <= count; n++) rows.push(await readQa(page, code, n));
  return rows;
}

/** Ô giấy đã lưu: server đệm mỗi bộ đủ 7 ô; ô trống có thể là "" hoặc null nên quy về "". */
export function cells(values: (string | null | undefined)[] | undefined): string[] {
  return Array.from({ length: PAPER_SLOTS }, (_, i) => (values?.[i] ?? "").trim());
}

/**
 * Dữ liệu QA đã lưu khớp payload đã gửi: từng field (field vắng = null), từng bộ giấy lớp 1..N khớp và N+1..7 trống.
 */
export function expectStored(got: QuotationLineItemQa, sent: QaLineItemInput, layers: number): void {
  const label = `dòng ${sent.lineNumber}`;
  expect(got.lineNumber, label).toBe(sent.lineNumber);
  for (const key of [
    "runBurstStandard",
    "runCompressionStandard",
    "runWeightLimitStandard",
    "runEdgeCrushStandard",
    "runSlipAngleStandard",
    "runMoistureResistance",
    "runQaNote",
  ] as const) {
    expect.soft(got[key] ?? null, `${label} ${key}`).toBe(sent[key] ?? null);
  }
  const tc = got.runMoistureResistanceTc;
  expect.soft(tc == null ? null : Number(tc), `${label} runMoistureResistanceTc`).toBe(sent.runMoistureResistanceTc ?? null);
  const sentSets = sent.runPaperStructures ?? [];
  expect(got.runPaperStructures?.length ?? 0, `${label} số bộ giấy`).toBe(sentSets.length);
  sentSets.forEach((set, s) => {
    const stored = got.runPaperStructures![s];
    const types = cells(stored.paperTypes);
    const weights = cells(stored.basisWeights);
    expect.soft(types.slice(0, layers), `${label} bộ ${s + 1} loại giấy 1..${layers}`).toEqual(set.paperTypes);
    expect.soft(weights.slice(0, layers), `${label} bộ ${s + 1} định lượng 1..${layers}`).toEqual(set.basisWeights);
    expect.soft(types.slice(layers).concat(weights.slice(layers)).every((c) => c === ""), `${label} bộ ${s + 1} lớp ${layers + 1}..7 trống`).toBe(true);
  });
}

/* ------------------------------------------------------------------ audit */

/** Tổng số audit của báo giá (`HistoryResponse.total`). */
export async function auditTotal(page: Page, code: string): Promise<number> {
  const res = await apiCall(page, "GET", `/quotations/${code}/history?page=1&pageSize=1`);
  expect(res.status, "GET history").toBe(200);
  return (res.json as HistoryResponse).total;
}

/** Các audit mới sinh ra kể từ mốc `before` (mới nhất trước). */
export async function auditSince(page: Page, code: string, before: number): Promise<AuditEvent[]> {
  const total = await auditTotal(page, code);
  const count = total - before;
  if (count <= 0) return [];
  expect(count, "số audit mới (≤ 100 để đọc một trang)").toBeLessThanOrEqual(100);
  const res = await apiCall(page, "GET", `/quotations/${code}/history?page=1&pageSize=${count}`);
  expect(res.status, "GET history").toBe(200);
  return (res.json as HistoryResponse).auditEvents;
}

/**
 * Dựng song song các báo giá qa_rnd_review theo `specs` (tên case → số lớp của từng dòng), tên `${RUN_TAG} {case}`.
 * Dùng trong `prepared` (beforeAll) để case không phải tự tạo báo giá.
 */
export async function createQaQuotations(
  browser: Browser,
  customer: SitCustomer,
  codes: string[],
  specs: Record<string, readonly number[]>,
): Promise<Record<string, string>> {
  const keys = Object.keys(specs);
  // Tối đa 4 báo giá cùng lúc: dựng nhiều hơn làm Lambda dev bị giới hạn đồng thời (API Gateway 503).
  const list = await inPool(keys, 4, (key) => createQaQuotation(browser, customer, codes, `${RUN_TAG} ${key}`, specs[key]));
  return Object.fromEntries(keys.map((key, i) => [key, list[i]]));
}
