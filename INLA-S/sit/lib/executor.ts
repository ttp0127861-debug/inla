import type { Browser, Page } from "@playwright/test";
import { expect, type SitCustomer } from "./sale-submit.ts";
import { apiCall } from "./fixtures.ts";
import { completeAsRnd, createRndQuotation } from "./rnd.ts";
import type {
  ExecutorLineItemInput,
  QuotationLineItemExecutor,
} from "./api/index.ts";

export * from "./prepare.ts";
export { ALL_ROLES, errorMessage, quotationAt, STATUSES, workflowStatusOf, type Status } from "./rnd.ts";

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
  browser: Browser,
  customer: SitCustomer,
  tracked: string[],
  name: string,
  layers: readonly number[] = [3, 5, 7],
): Promise<string> {
  const code = await createRndQuotation(browser, customer, tracked, name, layers, { qa: true });
  await completeAsRnd(browser, code, layers.length);
  return code;
}

export const executorLinePath = (code: string, n: number) => `/quotations/${code}/line-items/${n}/executor`;

export async function readExecutor(page: Page, code: string, n: number): Promise<QuotationLineItemExecutor> {
  const res = await apiCall(page, "GET", executorLinePath(code, n));
  expect(res.status, `GET line-items/${n}/executor ${code}: ${JSON.stringify(res.json)}`).toBe(200);
  return res.json as QuotationLineItemExecutor;
}

/* ------------------------------------------------------------ dựng body */

export const keep = (lineNumber: number): ExecutorLineItemInput => ({ lineNumber, includesExecutorDetail: false });

