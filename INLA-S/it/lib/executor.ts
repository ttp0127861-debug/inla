import { expect } from "@playwright/test";
import { apiCall, type Session } from "./client.ts";
import { readDetail, workflowStatusOf, type SitCustomer } from "./data.ts";
import { completeAsRnd, createRndQuotation } from "./rnd.ts";
import type {
  ExecutorConsolidationData,
  ExecutorLineItemInput,
  ExecutorSaveRequest,
  ExecutorSaveResponse,
  QuotationLineItemExecutor,
} from "./api/index.ts";

export { asRole, eachRole, session } from "./client.ts";
export { errorMessage, workflowStatusOf } from "./data.ts";
export { codesCleanedAfterAll, inParallel, inPool, prepared } from "./test.ts";
export { ALL_ROLES, quotationAt, STATUSES, type Status } from "./rnd.ts";

/*
 * EXECUTOR Tổng hợp (QUO-08, migration 054): một PUT gộp `…/executor/consolidation` (header + đúng tập dòng),
 * đọc từng SKU qua `GET …/line-items/{n}/executor`, Hoàn thành `POST …/tasks/executor_consolidation/complete`
 * kết thúc chu kỳ ở `approved` (≥ 1 SKU có giá) hoặc `rejected` (mọi SKU từ chối). Không qua Giám đốc (`055`).
 */

/** Chi phí R&D mà `completeAsRnd` lưu (`fullRnd(n)`): bản in 1_500_000 + n, khuôn 250_000 + n. */
export const rndPlateCost = (n: number) => 1_500_000 + n;
export const rndDieCost = (n: number) => 250_000 + n;

/** Báo giá đã qua R&D Hoàn thành (QA, R&D đủ, 1 tệp mỗi SKU) → `executor_consolidation`, `layers.length` SKU. */
export async function createExecutorQuotation(
  customer: SitCustomer,
  tracked: string[],
  name: string,
  layers: readonly number[] = [3, 5, 7],
): Promise<string> {
  const code = await createRndQuotation(customer, tracked, name, layers, { qa: true });
  await completeAsRnd(code, layers.length);
  return code;
}

export const consolidationPath = (code: string) => `/quotations/${code}/executor/consolidation`;
export const executorLinePath = (code: string, n: number) => `/quotations/${code}/line-items/${n}/executor`;
export const completePath = (code: string) => `/quotations/${code}/tasks/executor_consolidation/complete`;

export async function putExecutor(api: Session, code: string, body: unknown): Promise<{ status: number; json: unknown }> {
  return apiCall(api, "PUT", consolidationPath(code), body);
}

/** Lưu (phải 200); trả response. */
export async function saveExecutorOk(api: Session, code: string, body: ExecutorSaveRequest): Promise<ExecutorSaveResponse> {
  const res = await putExecutor(api, code, body);
  expect(res.status, `PUT executor/consolidation ${code}: ${JSON.stringify(res.json)}`).toBe(200);
  return res.json as ExecutorSaveResponse;
}

export async function readExecutor(api: Session, code: string, n: number): Promise<QuotationLineItemExecutor> {
  const res = await apiCall(api, "GET", executorLinePath(code, n));
  expect(res.status, `GET line-items/${n}/executor ${code}: ${JSON.stringify(res.json)}`).toBe(200);
  return res.json as QuotationLineItemExecutor;
}

export async function readAllExecutor(api: Session, code: string, count: number): Promise<QuotationLineItemExecutor[]> {
  return Promise.all(Array.from({ length: count }, (_, i) => readExecutor(api, code, i + 1)));
}

/** Header Tổng hợp của chu kỳ hiện tại (`executorConsolidation` trong `GET /quotations/{code}`). */
export async function consolidationOf(api: Session, code: string): Promise<ExecutorConsolidationData | null | undefined> {
  return (await readDetail(api, code)).executorConsolidation;
}

export async function completeExecutor(api: Session, code: string): Promise<{ status: number; json: unknown }> {
  return apiCall(api, "POST", completePath(code), {});
}

/* ------------------------------------------------------------ dựng body */

export const priced = (lineNumber: number, unitPrice: number | null, extra: Partial<ExecutorLineItemInput> = {}): ExecutorLineItemInput => ({
  lineNumber,
  unitPrice,
  ...extra,
});
export const rejectLine = (lineNumber: number, rejectionReason: string | null, extra: Partial<ExecutorLineItemInput> = {}): ExecutorLineItemInput => ({
  lineNumber,
  rejected: true,
  rejectionReason,
  ...extra,
});
export const keep = (lineNumber: number): ExecutorLineItemInput => ({ lineNumber, includesExecutorDetail: false });

/** Body đủ tập dòng `1..count`: dòng có trong `lines` gửi như vậy, dòng khác `includesExecutorDetail: false`. */
export function executorBody(
  count: number,
  lines: ExecutorLineItemInput[],
  header: Omit<ExecutorSaveRequest, "lineItems"> = { vatRate: 10 },
): ExecutorSaveRequest {
  const lineItems = Array.from({ length: count }, (_, i) => lines.find((l) => l.lineNumber === i + 1) ?? keep(i + 1));
  return { ...header, lineItems };
}

/** Hoàn thành phải 200 và báo giá sang `expected`. */
export async function completeExecutorOk(api: Session, code: string, expected: "approved" | "rejected"): Promise<void> {
  const res = await completeExecutor(api, code);
  expect(res.status, `complete executor_consolidation ${code}: ${JSON.stringify(res.json)}`).toBe(200);
  expect(await workflowStatusOf(api, code), `${code} sau Hoàn thành`).toBe(expected);
}
