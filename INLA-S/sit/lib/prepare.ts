import type { Browser, Page } from "@playwright/test";
import { pageAs } from "./fixtures.ts";
import { cleanupAfterAll, test } from "./sale-submit.ts";
import type { Role } from "./accounts.ts";

/*
 * Dựng dữ liệu một lần mỗi file và dùng lại phiên API theo role (bộ qa, rnd): mỗi case chỉ còn phần kiểm,
 * timeout của case không phải gánh việc tạo báo giá.
 */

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

/** Chạy `fn` cho từng phần tử, tối đa `limit` việc cùng lúc (giữ thứ tự kết quả). Dùng khi dựng nhiều báo giá một lúc. */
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

/**
 * Mã báo giá do case UI tạo trong lúc chạy: đẩy vào mảng này thay vì fixture `tracked`, để việc dọn (ADMIN cancel / xóa nháp)
 * chạy một lần trong `afterAll` thay vì tính vào timeout của từng case.
 */
export function codesCleanedAfterAll(): string[] {
  const codes: string[] = [];
  cleanupAfterAll(codes);
  return codes;
}

/** Phiên API dùng lại của `role` theo dạng `{ page, close }` của `pageAs` (close không làm gì: phiên dùng lại). */
export async function apiSession(browser: Browser, role: Role): Promise<{ page: Page; close: () => Promise<void> }> {
  return { page: await rolePage(browser, role), close: async () => {} };
}
