import type { Browser, Page } from "@playwright/test";
import { pageAs, parkOnBlank } from "./fixtures.ts";
import { cleanupAfterAll, test } from "./sale-submit.ts";
import type { Role } from "./accounts.ts";

/*
 * Dựng dữ liệu một lần mỗi file và dùng lại phiên API theo role (bộ qa, rnd): mỗi case chỉ còn phần kiểm,
 * timeout của case không phải gánh việc tạo báo giá.
 */

/**
 * Phiên API theo role, dùng lại trong cả worker: mỗi role một context, đỗ ở trang trống cùng origin (`parkOnBlank`,
 * token trong localStorage, app KHÔNG chạy), không mở / đóng context cho từng lần gọi. Chỉ dùng để gọi API (`apiCall`),
 * không dùng cho thao tác UI. App không chạy nên không tự đăng xuất khi rảnh 5 phút (đăng xuất sẽ thu hồi phiên chung
 * của role), nhưng cũng không tự làm mới token: phiên cũ hơn 40 phút (access token sống 60 phút) thì mở phiên mới.
 * Playwright đóng các context này khi worker kết thúc (đóng browser).
 */
const ROLE_PAGE_MAX_AGE_MS = 40 * 60_000;
const rolePages = new WeakMap<Browser, Map<Role, { page: Promise<Page>; openedAt: number }>>();

export function rolePage(browser: Browser, role: Role): Promise<Page> {
  let byRole = rolePages.get(browser);
  if (!byRole) rolePages.set(browser, (byRole = new Map()));
  const cached = byRole.get(role);
  if (cached && Date.now() - cached.openedAt < ROLE_PAGE_MAX_AGE_MS) return cached.page;
  if (cached) void cached.page.then((p) => p.context().close()).catch(() => undefined);
  const page = (async () => {
    const opened = await pageAs(browser, role);
    // Mở app một lần để Amplify làm mới token nếu cần (lưu lại vào localStorage), rồi rời app ngay.
    await opened.page.goto("/dashboard");
    await parkOnBlank(opened.page);
    return opened.page;
  })();
  page.catch(() => byRole!.delete(role));
  byRole.set(role, { page, openedAt: Date.now() });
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

/** Dựng `count` báo giá bằng `make(i)`, tối đa 4 cùng lúc (nhiều hơn thì Lambda dev bị giới hạn đồng thời, API Gateway 503). */
export const inParallel = <T>(count: number, make: (i: number) => Promise<T>): Promise<T[]> =>
  inPool(Array.from({ length: count }, (_, i) => i), 4, make);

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
