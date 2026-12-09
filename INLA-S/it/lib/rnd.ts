import { expect } from "@playwright/test";
import { apiCall, asRole, ATTACHMENTS_BUCKET, putToUrl, session, type Session } from "./client.ts";
import { createDraftFor, workflowStatusOf, type SitCustomer } from "./data.ts";

export { asRole, eachRole, session } from "./client.ts";
export { errorMessage, workflowStatusOf } from "./data.ts";
export { inParallel, prepared } from "./test.ts";
import { bodyFor as qaBodyFor, createQaQuotation, fullQa, qaSalesLine, saveQaOk } from "./qa.ts";
import type { Role } from "./accounts.ts";
import type {
  Attachment,
  QuotationLineItemRnd,
  RndLineItemInput,
  RndPrintPlate,
  RndSaveResponse,
} from "./api/index.ts";

/**
 * Bộ SIT R&D (QUO-07): R&D lưu dữ liệu theo SKU bằng một `PUT /quotations/{code}/rnd` cho mọi dòng
 * (`RndSaveRequest`), tải tệp section `rnd` (presign → S3 → confirm), rồi Hoàn thành task chung `qa_rnd_review`.
 * Đúng sai kiểm qua API đọc (`GET …/line-items/{n}/rnd` gồm `attachments` như Sales, history, hộp việc). Không truy vấn DB.
 */

export const PLATE_COUNT = 7;
export const TRAME_VALUES = Array.from({ length: 11 }, (_, i) => String(50 + i * 5));
export const RND_MAX_FILES = 10;
export const OTHER_MAX_FILES = 5;

/** Mọi field chữ của một dòng R&D (cột `quotation_line_items_rnd`). */
export const RND_TEXT_KEYS = [
  "productionPlan",
  "rndNote",
  "layoutCode",
  "layoutQuoteCode",
  "dieCode",
  "dieQuoteCode",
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
export const RND_NUMBER_KEYS = ["printingPlateCost", "dieCost", "palletCartonsPerLayer", "palletLayers", "palletWrapRounds"] as const;
export const PLATE_KEYS = ["colorSystem", "formulaComposition", "quota", "trame", "anilox"] as const;

/** 7 bảng in đủ ô, khác nhau theo dòng và `tag`. */
export function fullPlates(lineNumber: number, tag = "R"): RndPrintPlate[] {
  return Array.from({ length: PLATE_COUNT }, (_, i) => ({
    plateNo: i + 1,
    colorSystem: `${tag} mực ${lineNumber}.${i + 1}`,
    formulaComposition: `${tag} công thức ${lineNumber}.${i + 1}`,
    quota: `${tag} định mức ${lineNumber}.${i + 1}`,
    trame: TRAME_VALUES[(lineNumber + i) % TRAME_VALUES.length] as RndPrintPlate["trame"],
    anilox: String(100 * (i + 1) + lineNumber),
  }));
}

/** Payload R&D đầy đủ, hợp lệ cho một dòng: mọi field chữ, chi phí, pallet và 7 bảng in. */
export function fullRnd(lineNumber: number, opts: { tag?: string } = {}): RndLineItemInput {
  const tag = opts.tag ?? "R";
  const texts = Object.fromEntries(RND_TEXT_KEYS.map((k) => [k, `${tag} ${k} ${lineNumber}`]));
  return {
    lineNumber,
    includesRndDetail: true,
    ...texts,
    printingPlateCost: 1_500_000 + lineNumber,
    dieCost: 250_000 + lineNumber,
    palletCartonsPerLayer: 10 + (lineNumber % 7),
    palletLayers: 4 + (lineNumber % 4),
    palletWrapRounds: lineNumber % 11,
    printPlates: fullPlates(lineNumber, tag),
  };
}

/** Payload R&D tối thiểu hợp lệ (chỉ field bắt buộc; chi phí 0 hợp lệ). */
export function minimalRnd(lineNumber: number): RndLineItemInput {
  return {
    lineNumber,
    printingPlateCost: 0,
    dieCost: 0,
    productionPlan: `PA ${lineNumber}`,
    palletCartonsPerLayer: 12,
    palletLayers: 5,
    palletWrapRounds: 0,
  };
}

/** Dòng giữ nguyên (`includesRndDetail: false`). */
export const keepRnd = (lineNumber: number): RndLineItemInput => ({ lineNumber, includesRndDetail: false });

/** Body đủ mọi dòng `1..count`: dòng có trong `lines` gửi như vậy, dòng còn lại `keepRnd`. */
export function rndBody(count: number, lines: RndLineItemInput[]): { lineItems: RndLineItemInput[] } {
  return {
    lineItems: Array.from({ length: count }, (_, i) => lines.find((l) => l.lineNumber === i + 1) ?? keepRnd(i + 1)),
  };
}

export async function putRnd(api: Session, code: string, body: unknown): Promise<{ status: number; json: unknown }> {
  return apiCall(api, "PUT", `/quotations/${code}/rnd`, body);
}

/** PUT phải 200; trả `lineItems` của response. */
export async function saveRndOk(api: Session, code: string, body: unknown): Promise<QuotationLineItemRnd[]> {
  const res = await putRnd(api, code, body);
  expect(res.status, `PUT /rnd: ${JSON.stringify(res.json)}`).toBe(200);
  return (res.json as RndSaveResponse).lineItems;
}

/** `GET …/line-items/{n}/rnd` (phải 200). */
export async function readRnd(api: Session, code: string, lineNumber: number): Promise<QuotationLineItemRnd> {
  const res = await apiCall(api, "GET", `/quotations/${code}/line-items/${lineNumber}/rnd`);
  expect(res.status, `GET line ${lineNumber} rnd: ${JSON.stringify(res.json)}`).toBe(200);
  return res.json as QuotationLineItemRnd;
}

export async function readAllRnd(api: Session, code: string, count: number): Promise<QuotationLineItemRnd[]> {
  const rows: QuotationLineItemRnd[] = [];
  for (let n = 1; n <= count; n++) rows.push(await readRnd(api, code, n));
  return rows;
}

const textOf = (v: unknown): string | null => (v == null ? null : String(v).trim() || null);
const numOf = (v: unknown): number | null => (v == null || v === "" ? null : Number(v));

/** Bảng in đã lưu chuẩn hóa: đủ 7 phần tử theo `plateNo`, ô trống = null. */
export function platesOf(row: { printPlates?: RndPrintPlate[] | null }): RndPrintPlate[] {
  const byNo = new Map((row.printPlates ?? []).map((p) => [p.plateNo, p]));
  return Array.from({ length: PLATE_COUNT }, (_, i) => {
    const p = byNo.get(i + 1);
    return {
      plateNo: i + 1,
      colorSystem: textOf(p?.colorSystem),
      formulaComposition: textOf(p?.formulaComposition),
      quota: textOf(p?.quota),
      trame: textOf(p?.trame) as RndPrintPlate["trame"],
      anilox: textOf(p?.anilox),
    };
  });
}

/**
 * Dữ liệu R&D đã lưu khớp payload đã gửi: mọi field (vắng = null; chữ so sau khi cắt khoảng trắng), 7 bảng in
 * (bảng không gửi = trống), response luôn đủ 7 bảng theo thứ tự `plateNo`.
 */
export function expectRndStored(got: QuotationLineItemRnd, sent: RndLineItemInput): void {
  const label = `dòng ${sent.lineNumber}`;
  expect(got.lineNumber, label).toBe(sent.lineNumber);
  for (const key of RND_TEXT_KEYS) {
    expect.soft(textOf(got[key]), `${label} ${key}`).toBe(textOf(sent[key]));
  }
  for (const key of RND_NUMBER_KEYS) {
    expect.soft(numOf(got[key]), `${label} ${key}`).toBe(numOf(sent[key]));
  }
  expect.soft((got.printPlates ?? []).map((p) => p.plateNo), `${label} đủ 7 bảng in theo thứ tự`).toEqual([1, 2, 3, 4, 5, 6, 7]);
  expect.soft(platesOf(got), `${label} bảng in`).toEqual(platesOf(sent));
}

/* ------------------------------------------------------------ báo giá */

/**
 * Báo giá đã gửi (qa_rnd_review) với `layers.length` dòng; mặc định QA đã lưu dữ liệu hợp lệ mọi dòng
 * (Hoàn thành cần). Mã được đẩy vào `tracked` để fixture dọn (ADMIN cancel).
 */
export async function createRndQuotation(
  customer: SitCustomer,
  tracked: string[],
  name: string,
  layers: readonly number[] = [3, 5],
  opts: { qa?: boolean } = {},
): Promise<string> {
  const code = await createQaQuotation(customer, tracked, name, layers);
  if (opts.qa !== false) {
    await saveQaOk(session("qa"), code, qaBodyFor(layers.length, layers.map((n, i) => fullQa(i + 1, n))));
  }
  return code;
}

export async function completeRnd(api: Session, code: string): Promise<{ status: number; json: unknown }> {
  return apiCall(api, "POST", `/quotations/${code}/tasks/qa_rnd_review/complete`, {});
}

/* ------------------------------------------------------------------ tệp */

const PNG = Buffer.from(
  "89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6300010000000500010d0a2db40000000049454e44ae426082",
  "hex",
);
const PDF = Buffer.from("%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n");

export const storageKey = (code: string, lineNumber: number, section: string, fileName: string) =>
  `quotations/${code}/${lineNumber}/${section}/${fileName}`;

export async function presign(
  api: Session,
  action: "put" | "get" | "delete",
  objectKey: string,
  put: { contentType: string; contentLength: number } = { contentType: "image/png", contentLength: PNG.length },
): Promise<{ status: number; json: unknown }> {
  const body = action === "put" ? { action, bucket: ATTACHMENTS_BUCKET, objectKey, ...put } : { action, bucket: ATTACHMENTS_BUCKET, objectKey };
  return apiCall(api, "POST", "/storage/presign", body);
}

export async function confirmAttachment(api: Session, code: string, body: Record<string, unknown>): Promise<{ status: number; json: unknown }> {
  return apiCall(api, "POST", `/quotations/${code}/attachments/confirm`, body);
}

/**
 * Tải một tệp thật như frontend: presign PUT (phải 200) → PUT lên S3 → confirm. Trả status của confirm.
 * `.png` gửi ảnh PNG 1×1, còn lại gửi PDF nhỏ.
 */
export async function uploadFile(
  api: Session,
  code: string,
  lineNumber: number,
  fileName: string,
  section = "rnd",
): Promise<{ status: number; json: unknown }> {
  const isPng = fileName.toLowerCase().endsWith(".png");
  const data = isPng ? PNG : PDF;
  const mimeType = isPng ? "image/png" : "application/pdf";
  const key = storageKey(code, lineNumber, section, fileName);
  const signed = await presign(api, "put", key, { contentType: mimeType, contentLength: data.length });
  expect(signed.status, `presign put ${key}: ${JSON.stringify(signed.json)}`).toBe(200);
  const url = (signed.json as { url: string }).url;
  const s3Status = await putToUrl(url, data, mimeType);
  expect(s3Status, `PUT S3 ${key}`).toBe(200);
  return confirmAttachment(api, code, { lineNumber, fileName, mimeType, section, size: data.length, storageKey: key });
}

/** Tải tệp R&D (phải 201). */
export async function uploadRndOk(api: Session, code: string, lineNumber: number, fileName: string): Promise<Attachment> {
  const res = await uploadFile(api, code, lineNumber, fileName, "rnd");
  expect(res.status, `confirm rnd ${fileName}: ${JSON.stringify(res.json)}`).toBe(201);
  return (res.json as { attachment: Attachment }).attachment;
}

/** File `rnd` đang sống của một dòng: `attachments` trong GET `…/line-items/{n}/rnd` (như Sales trong GET `…/sales`). */
export async function listFiles(api: Session, code: string, lineNumber: number): Promise<Attachment[]> {
  return (await readRnd(api, code, lineNumber)).attachments;
}

/**
 * Chỉ gọi confirm (không presign, không PUT S3): backend chỉ kiểm metadata + `storageKey`, nên dùng cho case đếm
 * giới hạn và luật loại / dung lượng tệp mà không tải hàng chục tệp thật.
 */
export async function confirmOnly(
  api: Session,
  code: string,
  lineNumber: number,
  fileName: string,
  meta: { section?: string; mimeType?: string; size?: number } = {},
): Promise<{ status: number; json: unknown }> {
  const section = meta.section ?? "rnd";
  const mimeType = meta.mimeType ?? (fileName.toLowerCase().endsWith(".png") ? "image/png" : "application/pdf");
  return confirmAttachment(api, code, {
    lineNumber,
    fileName,
    mimeType,
    section,
    size: meta.size ?? 1024,
    storageKey: storageKey(code, lineNumber, section, fileName),
  });
}

/** Id tệp của API xóa: `{lineNumber}:{section}:{fileName}`. */
export const attachmentId = (lineNumber: number, fileName: string, section = "rnd") => `${lineNumber}:${section}:${fileName}`;

export async function deleteFile(api: Session, code: string, attachmentId: string): Promise<{ status: number; json: unknown }> {
  return apiCall(api, "DELETE", `/quotations/${code}/attachments/${encodeURIComponent(attachmentId)}`);
}

/** Một tệp R&D cho mỗi dòng `1..count` (bằng phiên R&D đã mở). */
export async function uploadOnePerLine(api: Session, code: string, count: number, prefix = "rnd"): Promise<void> {
  for (let n = 1; n <= count; n++) await uploadRndOk(api, code, n, `${prefix}-${n}.pdf`);
}

/* ---------------------------------------------------- chuyển trạng thái */

/** R&D lưu đủ dữ liệu, tải 1 tệp mỗi dòng rồi Hoàn thành → `executor_consolidation`. QA phải hợp lệ sẵn. */
export async function completeAsRnd(code: string, count: number): Promise<void> {
  const api = session("rnd");
  await saveRndOk(api, code, rndBody(count, Array.from({ length: count }, (_, i) => fullRnd(i + 1))));
  await uploadOnePerLine(api, code, count);
  const done = await completeRnd(api, code);
  expect(done.status, `complete qa_rnd_review: ${JSON.stringify(done.json)}`).toBe(200);
}

/**
 * EXECUTOR Hoàn thành (QUO-08, `054`): `approved` → nhập đơn giá > 0 mọi SKU; `rejected` → từ chối mọi SKU kèm lý do.
 * Hoàn thành kết thúc chu kỳ ở `approved` / `rejected` (không qua Director, không cần tệp).
 */
export async function completeAsExecutor(
  code: string,
  count: number,
  outcome: "approved" | "rejected" = "approved",
): Promise<void> {
  const api = session("executor");
  const lineItems = Array.from({ length: count }, (_, i) =>
    outcome === "approved"
      ? { lineNumber: i + 1, unitPrice: 1000 + i }
      : { lineNumber: i + 1, rejected: true, rejectionReason: "SIT từ chối" },
  );
  const put = await apiCall(api, "PUT", `/quotations/${code}/executor/consolidation`, { vatRate: 10, lineItems });
  expect(put.status, `PUT executor/consolidation: ${JSON.stringify(put.json)}`).toBe(200);
  const done = await apiCall(api, "POST", `/quotations/${code}/tasks/executor_consolidation/complete`, {});
  expect(done.status, `complete executor_consolidation: ${JSON.stringify(done.json)}`).toBe(200);
}

/** Đưa báo giá `qa_rnd_review` (QA hợp lệ sẵn) tới trạng thái `target`. */
export async function advanceTo(
  code: string,
  count: number,
  target: "executor_consolidation" | "approved" | "rejected" | "cancelled",
): Promise<void> {
  if (target === "cancelled") {
    const res = await apiCall(session("admin"), "POST", `/quotations/${code}/cancel`, {});
    expect(res.status, "ADMIN cancel").toBe(200);
    return;
  }
  await completeAsRnd(code, count);
  if (target === "executor_consolidation") return;
  await completeAsExecutor(code, count, target);
}

/** Mọi role (sales2 chỉ khi có tài khoản thì do test tự thêm). */
export const ALL_ROLES: Role[] = ["sales", "qa", "rnd", "admin", "director", "executor", "accounting"];
export const NON_RND_ROLES: Role[] = ALL_ROLES.filter((r) => r !== "rnd");

export const STATUSES = [
  "draft",
  "qa_rnd_review",
  "executor_consolidation",
  "approved",
  "rejected",
  "cancelled",
] as const;
export type Status = (typeof STATUSES)[number];

/**
 * Báo giá 1 dòng (3 lớp) ở trạng thái `status`: nháp tạo bằng Sales; còn lại gửi, QA lưu hợp lệ, rồi đi tiếp luồng
 * thật (R&D Hoàn thành, EXECUTOR Hoàn thành, hoặc ADMIN cancel). Không còn `director_review` (`055`). Mã vào `tracked` để dọn.
 */
export async function quotationAt(
  customer: SitCustomer,
  tracked: string[],
  name: string,
  status: Status,
): Promise<string> {
  if (status === "draft") {
    const code = await asRole("sales", (api) => createDraftFor(api, customer, [qaSalesLine(1, 3, `${name} dòng 1`)]));
    tracked.push(code);
    return code;
  }
  const code = await createRndQuotation(customer, tracked, name, [3]);
  if (status !== "qa_rnd_review") await advanceTo(code, 1, status);
  const got = await asRole("sales", (api) => workflowStatusOf(api, code));
  expect(got, `${code} ở ${status}`).toBe(status);
  return code;
}
