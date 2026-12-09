import { test as base, expect } from "@playwright/test";
import { apiCall, session } from "./client.ts";
import { ensureSitCustomer, type SitCustomer } from "./data.ts";

export { expect };

/*
 * Fixture của IT: không dùng `page` / `browser` (không mở trình duyệt). Gọi API bằng `session(role)` của `client.ts`.
 */

type Fixtures = {
  /**
   * Mã báo giá của case (nháp hoặc đã gửi). Cuối case: nháp thì Sales chủ xóa, đã gửi thì ADMIN cancel.
   * Báo giá đã gửi không xóa được, nên mọi mã phải được đẩy vào đây.
   */
  tracked: string[];
  /** Như `tracked` (tên của bộ draft). */
  created: string[];
};

export const test = base.extend<Fixtures>({
  // eslint-disable-next-line no-empty-pattern
  tracked: async ({}, use) => {
    const codes: string[] = [];
    await use(codes);
    await cleanupTracked(codes);
  },
  // eslint-disable-next-line no-empty-pattern
  created: async ({}, use) => {
    const codes: string[] = [];
    await use(codes);
    await cleanupTracked(codes);
  },
});

/**
 * Dọn: GET bằng Sales chủ để biết trạng thái (mọi mã đều do `sales` tạo; mã không đọc được bằng `sales` thì thử `sales2`).
 * Nháp → DELETE, còn lại → ADMIN cancel. Tối đa 6 mã cùng lúc.
 */
export async function cleanupTracked(codes: string[]): Promise<void> {
  if (!codes.length) return;
  const sales = session("sales");
  const admin = session("admin");
  const queue = [...new Set(codes.splice(0))];
  const one = async (code: string) => {
    try {
      const got = await apiCall(sales, "GET", `/quotations/${code}`);
      if (got.status === 404) return;
      const status = (got.json as { quotation?: { workflowStatus?: string } })?.quotation?.workflowStatus;
      if (status === "draft") {
        const del = await apiCall(sales, "DELETE", `/quotations/${code}`);
        // Nháp gửi lại (re_submit) không xóa cứng được (409): Sales chủ Hủy.
        if (del.status === 409) await apiCall(sales, "POST", `/quotations/${code}/cancel`, {});
      } else if (status !== "cancelled") {
        const res = await apiCall(admin, "POST", `/quotations/${code}/cancel`, {});
        if (res.status !== 200 && res.status !== 409) throw new Error(`cancel trả ${res.status}`);
      }
    } catch (error) {
      console.warn(`Không dọn được ${code}:`, error instanceof Error ? error.message : error);
    }
  };
  await Promise.all(
    Array.from({ length: Math.min(6, queue.length) }, async () => {
      for (let code = queue.shift(); code; code = queue.shift()) await one(code);
    }),
  );
}

/** Dọn các mã dùng chung giữa nhiều case của một file (tạo trong beforeAll). */
export function cleanupAfterAll(codes: string[]): void {
  test.afterAll(async () => {
    // Hook dùng timeout của case; dọn nhiều mã cần lâu hơn.
    test.setTimeout(300_000);
    await cleanupTracked(codes);
  });
}

/** Mã báo giá do case tạo trong lúc chạy: dọn một lần trong `afterAll` thay vì tính vào timeout của từng case. */
export function codesCleanedAfterAll(): string[] {
  const codes: string[] = [];
  cleanupAfterAll(codes);
  return codes;
}

/**
 * Dữ liệu dùng chung của một file, dựng một lần trong `beforeAll` (timeout riêng, không tính vào timeout của mỗi case).
 * Mã báo giá đẩy vào `codes` được dọn (ADMIN cancel / xóa nháp) trong `afterAll`. Các bước độc lập nên chạy song song
 * bằng `inPool` / `inParallel` để rút thời gian dựng.
 */
export function prepared<T>(fn: (codes: string[]) => Promise<T>, timeout = 600_000): () => T {
  const codes: string[] = [];
  cleanupAfterAll(codes);
  let box: { value: T } | undefined;
  test.beforeAll(async () => {
    test.setTimeout(timeout);
    box = { value: await fn(codes) };
  });
  return () => {
    if (!box) throw new Error("Chưa dựng xong dữ liệu dùng chung (beforeAll lỗi).");
    return box.value;
  };
}

/** Chạy `fn` cho từng phần tử, tối đa `limit` việc cùng lúc (giữ thứ tự kết quả). */
export async function inPool<T, R>(items: readonly T[], limit: number, fn: (item: T, i: number) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]!, i);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}

/** Dựng `count` báo giá bằng `make(i)`, tối đa 4 cùng lúc (nhiều hơn thì Lambda dev bị giới hạn đồng thời, API Gateway 503). */
export const inParallel = <T>(count: number, make: (i: number) => Promise<T>): Promise<T[]> =>
  inPool(Array.from({ length: count }, (_, i) => i), 4, make);

/** Khách SIT dùng cho cả file spec: chuẩn bị (hoặc tạo) trong beforeAll, trả hàm đọc. */
export function useSitCustomer(): () => SitCustomer {
  let value: SitCustomer | undefined;
  test.beforeAll(async () => {
    test.setTimeout(60_000);
    value = await ensureSitCustomer(session("admin"));
  });
  return () => {
    if (!value) throw new Error("Chưa chuẩn bị được khách SIT.");
    return value;
  };
}
