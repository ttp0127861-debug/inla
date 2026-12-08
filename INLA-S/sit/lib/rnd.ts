import type { Browser, Page } from "@playwright/test";
import { apiCall, ATTACHMENTS_BUCKET, pageAs } from "./fixtures.ts";
import { cleanupAfterAll, createDraftFor, expect, test, type SitCustomer } from "./sale-submit.ts";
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

export async function putRnd(page: Page, code: string, body: unknown): Promise<{ status: number; json: unknown }> {
  return apiCall(page, "PUT", `/quotations/${code}/rnd`, body);
}

/** PUT phải 200; trả `lineItems` của response. */
export async function saveRndOk(page: Page, code: string, body: unknown): Promise<QuotationLineItemRnd[]> {
  const res = await putRnd(page, code, body);
  expect(res.status, `PUT /rnd: ${JSON.stringify(res.json)}`).toBe(200);
  return (res.json as RndSaveResponse).lineItems;
}

/** `GET …/line-items/{n}/rnd` (phải 200). */
export async function readRnd(page: Page, code: string, lineNumber: number): Promise<QuotationLineItemRnd> {
  const res = await apiCall(page, "GET", `/quotations/${code}/line-items/${lineNumber}/rnd`);
  expect(res.status, `GET line ${lineNumber} rnd: ${JSON.stringify(res.json)}`).toBe(200);
  return res.json as QuotationLineItemRnd;
}

export async function readAllRnd(page: Page, code: string, count: number): Promise<QuotationLineItemRnd[]> {
  const rows: QuotationLineItemRnd[] = [];
  for (let n = 1; n <= count; n++) rows.push(await readRnd(page, code, n));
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
  browser: Browser,
  customer: SitCustomer,
  tracked: string[],
  name: string,
  layers: readonly number[] = [3, 5],
  opts: { qa?: boolean } = {},
): Promise<string> {
  const code = await createQaQuotation(browser, customer, tracked, name, layers);
  if (opts.qa !== false) {
    await saveQaOk(await rolePage(browser, "qa"), code, qaBodyFor(layers.length, layers.map((n, i) => fullQa(i + 1, n))));
  }
  return code;
}

export async function workflowStatusOf(page: Page, code: string): Promise<string> {
  const res = await apiCall(page, "GET", `/quotations/${code}`);
  expect(res.status, `GET /quotations/${code}`).toBe(200);
  return (res.json as { quotation: { workflowStatus: string } }).quotation.workflowStatus;
}

export async function completeRnd(page: Page, code: string): Promise<{ status: number; json: unknown }> {
  return apiCall(page, "POST", `/quotations/${code}/tasks/qa_rnd_review/complete`, {});
}

/** Message lỗi của response 4xx (`error.message`). */
export const errorMessage = (json: unknown): string => (json as { error?: { message?: string } })?.error?.message ?? "";

/* ------------------------------------------------------------------ tệp */

const PNG = Buffer.from(
  "89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6300010000000500010d0a2db40000000049454e44ae426082",
  "hex",
);
const PDF = Buffer.from("%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n");

export const storageKey = (code: string, lineNumber: number, section: string, fileName: string) =>
  `quotations/${code}/${lineNumber}/${section}/${fileName}`;

export async function presign(
  page: Page,
  action: "put" | "get" | "delete",
  objectKey: string,
  put: { contentType: string; contentLength: number } = { contentType: "image/png", contentLength: PNG.length },
): Promise<{ status: number; json: unknown }> {
  const body = action === "put" ? { action, bucket: ATTACHMENTS_BUCKET, objectKey, ...put } : { action, bucket: ATTACHMENTS_BUCKET, objectKey };
  return apiCall(page, "POST", "/storage/presign", body);
}

export async function confirmAttachment(page: Page, code: string, body: Record<string, unknown>): Promise<{ status: number; json: unknown }> {
  return apiCall(page, "POST", `/quotations/${code}/attachments/confirm`, body);
}

/**
 * Tải một tệp thật như frontend: presign PUT (phải 200) → PUT lên S3 → confirm. Trả status của confirm.
 * `.png` gửi ảnh PNG 1×1, còn lại gửi PDF nhỏ.
 */
export async function uploadFile(
  page: Page,
  code: string,
  lineNumber: number,
  fileName: string,
  section = "rnd",
): Promise<{ status: number; json: unknown }> {
  const isPng = fileName.toLowerCase().endsWith(".png");
  const data = isPng ? PNG : PDF;
  const mimeType = isPng ? "image/png" : "application/pdf";
  const key = storageKey(code, lineNumber, section, fileName);
  const signed = await presign(page, "put", key, { contentType: mimeType, contentLength: data.length });
  expect(signed.status, `presign put ${key}: ${JSON.stringify(signed.json)}`).toBe(200);
  const url = (signed.json as { url: string }).url;
  const s3Status = await page.evaluate(
    async ({ url, bytes, mimeType }) =>
      (await fetch(url, { method: "PUT", headers: { "Content-Type": mimeType }, body: new Uint8Array(bytes) })).status,
    { url, bytes: [...data], mimeType },
  );
  expect(s3Status, `PUT S3 ${key}`).toBe(200);
  return confirmAttachment(page, code, { lineNumber, fileName, mimeType, section, size: data.length, storageKey: key });
}

/** Tải tệp R&D (phải 201). */
export async function uploadRndOk(page: Page, code: string, lineNumber: number, fileName: string): Promise<Attachment> {
  const res = await uploadFile(page, code, lineNumber, fileName, "rnd");
  expect(res.status, `confirm rnd ${fileName}: ${JSON.stringify(res.json)}`).toBe(201);
  return (res.json as { attachment: Attachment }).attachment;
}

/** File `rnd` đang sống của một dòng: `attachments` trong GET `…/line-items/{n}/rnd` (như Sales trong GET `…/sales`). */
export async function listFiles(page: Page, code: string, lineNumber: number): Promise<Attachment[]> {
  return (await readRnd(page, code, lineNumber)).attachments;
}

/**
 * Chỉ gọi confirm (không presign, không PUT S3): backend chỉ kiểm metadata + `storageKey`, nên dùng cho case đếm
 * giới hạn và luật loại / dung lượng tệp mà không tải hàng chục tệp thật.
 */
export async function confirmOnly(
  page: Page,
  code: string,
  lineNumber: number,
  fileName: string,
  meta: { section?: string; mimeType?: string; size?: number } = {},
): Promise<{ status: number; json: unknown }> {
  const section = meta.section ?? "rnd";
  const mimeType = meta.mimeType ?? (fileName.toLowerCase().endsWith(".png") ? "image/png" : "application/pdf");
  return confirmAttachment(page, code, {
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

export async function deleteFile(page: Page, code: string, attachmentId: string): Promise<{ status: number; json: unknown }> {
  return apiCall(page, "DELETE", `/quotations/${code}/attachments/${encodeURIComponent(attachmentId)}`);
}

/** Một tệp R&D cho mỗi dòng `1..count` (bằng phiên R&D đã mở). */
export async function uploadOnePerLine(page: Page, code: string, count: number, prefix = "rnd"): Promise<void> {
  for (let n = 1; n <= count; n++) await uploadRndOk(page, code, n, `${prefix}-${n}.pdf`);
}

/* ---------------------------------------------------- chuyển trạng thái */

/** R&D lưu đủ dữ liệu, tải 1 tệp mỗi dòng rồi Hoàn thành → `executor_consolidation`. QA phải hợp lệ sẵn. */
export async function completeAsRnd(browser: Browser, code: string, count: number): Promise<void> {
  const page = await rolePage(browser, "rnd");
  await saveRndOk(page, code, rndBody(count, Array.from({ length: count }, (_, i) => fullRnd(i + 1))));
  await uploadOnePerLine(page, code, count);
  const done = await completeRnd(page, code);
  expect(done.status, `complete qa_rnd_review: ${JSON.stringify(done.json)}`).toBe(200);
}

/** EXECUTOR nhập giá từng dòng + giá trị cuối, tải 1 tệp tổng hợp, Hoàn thành → `director_review`. */
export async function completeAsExecutor(browser: Browser, code: string, count: number): Promise<void> {
  const page = await rolePage(browser, "executor");
  {
    const put = await apiCall(page, "PUT", `/quotations/${code}/executor/consolidation`, {
      finalQuotationValue: 1_000_000,
      lineItems: Array.from({ length: count }, (_, i) => ({ lineNumber: i + 1, unitPrice: 1000 + i })),
    });
    expect(put.status, `PUT executor/consolidation: ${JSON.stringify(put.json)}`).toBe(200);
    const file = await uploadFile(page, code, 1, "tong-hop.pdf", "executor_consolidation");
    expect(file.status, `confirm executor_consolidation: ${JSON.stringify(file.json)}`).toBe(201);
    const done = await apiCall(page, "POST", `/quotations/${code}/tasks/executor_consolidation/complete`, {});
    expect(done.status, `complete executor_consolidation: ${JSON.stringify(done.json)}`).toBe(200);
  }
}

/** DIRECTOR quyết định mọi dòng → `approved` hoặc `rejected`. */
export async function decideAsDirector(browser: Browser, code: string, count: number, decision: "approved" | "rejected"): Promise<void> {
  const page = await rolePage(browser, "director");
  {
    const res = await apiCall(page, "POST", `/quotations/${code}/director/decision`, {
      lines: Array.from({ length: count }, (_, i) => ({
        lineNumber: i + 1,
        decision,
        ...(decision === "rejected" ? { rejectionReason: "SIT từ chối" } : { approvalNote: "SIT duyệt" }),
      })),
    });
    expect(res.status, `director decision: ${JSON.stringify(res.json)}`).toBe(200);
  }
}

/** Đưa báo giá `qa_rnd_review` (QA hợp lệ sẵn) tới trạng thái `target`. */
export async function advanceTo(
  browser: Browser,
  code: string,
  count: number,
  target: "executor_consolidation" | "director_review" | "approved" | "rejected" | "cancelled",
): Promise<void> {
  if (target === "cancelled") {
    const res = await apiCall(await rolePage(browser, "admin"), "POST", `/quotations/${code}/cancel`, {});
    expect(res.status, "ADMIN cancel").toBe(200);
    return;
  }
  await completeAsRnd(browser, code, count);
  if (target === "executor_consolidation") return;
  await completeAsExecutor(browser, code, count);
  if (target === "director_review") return;
  await decideAsDirector(browser, code, count, target);
}

/** Mọi role (sales2 chỉ khi có tài khoản thì do test tự thêm). */
export const ALL_ROLES: Role[] = ["sales", "qa", "rnd", "admin", "director", "executor", "accounting"];
export const NON_RND_ROLES: Role[] = ALL_ROLES.filter((r) => r !== "rnd");

/**
 * Phiên API theo role, dùng lại trong cả worker: mỗi role một context mở sẵn ở `/dashboard` (token trong localStorage),
 * không mở / đóng context cho từng lần gọi. Chỉ dùng để gọi API (`apiCall`), không dùng cho thao tác UI.
 * Playwright đóng các context này khi worker kết thúc (đóng browser).
 */
const rolePages = new WeakMap<Browser, Map<Role, Promise<Page>>>();

export function rolePage(browser: Browser, role: Role): Promise<Page> {
  let byRole = rolePages.get(browser);
  if (!byRole) rolePages.set(browser, (byRole = new Map()));
  let page = byRole.get(role);
  if (!page) {
    page = (async () => {
      const opened = await pageAs(browser, role);
      await opened.page.goto("/dashboard");
      return opened.page;
    })();
    page.catch(() => byRole!.delete(role));
    byRole.set(role, page);
  }
  return page;
}

/** Chạy `fn` lần lượt với phiên API của từng role. */
export async function eachRole(browser: Browser, roles: readonly Role[], fn: (page: Page, role: Role) => Promise<void>): Promise<void> {
  for (const role of roles) await fn(await rolePage(browser, role), role);
}

/** Chạy `fn` với phiên API của một role. */
export async function asRole<T>(browser: Browser, role: Role, fn: (page: Page) => Promise<T>): Promise<T> {
  return fn(await rolePage(browser, role));
}

export const STATUSES = [
  "draft",
  "qa_rnd_review",
  "executor_consolidation",
  "director_review",
  "approved",
  "rejected",
  "cancelled",
] as const;
export type Status = (typeof STATUSES)[number];

/**
 * Báo giá 1 dòng (3 lớp) ở trạng thái `status`: nháp tạo bằng Sales; còn lại gửi, QA lưu hợp lệ, rồi đi tiếp luồng
 * thật (R&D Hoàn thành, EXECUTOR Hoàn thành, DIRECTOR quyết định, hoặc ADMIN cancel). Mã vào `tracked` để dọn.
 */
export async function quotationAt(
  browser: Browser,
  customer: SitCustomer,
  tracked: string[],
  name: string,
  status: Status,
): Promise<string> {
  if (status === "draft") {
    const code = await asRole(browser, "sales", (page) => createDraftFor(page, customer, [qaSalesLine(1, 3, `${name} dòng 1`)]));
    tracked.push(code);
    return code;
  }
  const code = await createRndQuotation(browser, customer, tracked, name, [3]);
  if (status !== "qa_rnd_review") await advanceTo(browser, code, 1, status);
  const got = await asRole(browser, "sales", (page) => workflowStatusOf(page, code));
  expect(got, `${code} ở ${status}`).toBe(status);
  return code;
}

/**
 * Dữ liệu dùng chung của một file, dựng một lần trong `beforeAll` (timeout riêng, không tính vào 20 giây của mỗi case).
 * Mã báo giá đẩy vào `codes` được dọn (ADMIN cancel / xóa nháp) trong `afterAll`. Các bước độc lập nên chạy song song
 * bằng `Promise.all` để rút thời gian dựng.
 */
export function prepared<T>(fn: (browser: Browser, codes: string[]) => Promise<T>, timeout = 600_000): () => T {
  const codes: string[] = [];
  cleanupAfterAll(codes);
  let box: { value: T } | undefined;
  test.beforeAll(async ({ browser }) => {
    test.setTimeout(timeout);
    box = { value: await fn(browser, codes) };
  });
  return () => {
    if (!box) throw new Error("Chưa dựng xong dữ liệu dùng chung (beforeAll lỗi).");
    return box.value;
  };
}

/** Dựng `count` báo giá cùng lúc bằng `make(i)`. */
export const inParallel = <T>(count: number, make: (i: number) => Promise<T>): Promise<T[]> =>
  Promise.all(Array.from({ length: count }, (_, i) => make(i)));
