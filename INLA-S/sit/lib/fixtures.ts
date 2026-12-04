import { test as base, expect, type Browser, type Page } from "@playwright/test";
import { storageStatePath, type Role } from "./accounts.ts";
import { deleteDraftViaDashboard } from "./app.ts";
import { NetLog } from "./net.ts";

export const API_URL = (process.env.SIT_API_URL || "https://0awsflv60a.execute-api.ap-southeast-1.amazonaws.com").replace(/\/$/, "");
export const ATTACHMENTS_BUCKET = process.env.SIT_ATTACHMENTS_BUCKET || "inla-s-dev-quotation-attachments";

type Fixtures = {
  /** Request tới API Gateway và S3 của page mặc định (role sales). */
  net: NetLog;
  /** Mã nháp test đã tạo; cuối test tự xóa qua UI dashboard (bỏ mã khỏi danh sách nếu test tự xóa). */
  created: string[];
};

export const test = base.extend<Fixtures>({
  net: async ({ page }, use) => {
    await use(new NetLog(page));
  },
  created: async ({ browser }, use) => {
    const codes: string[] = [];
    await use(codes);
    await cleanupDrafts(browser, codes);
  },
});

export { expect };

/** Xóa các nháp còn lại bằng phiên Sales chủ, trong context riêng (page của test có thể đang offline/bị route). */
export async function cleanupDrafts(browser: Browser, codes: string[]): Promise<void> {
  if (!codes.length) return;
  const context = await browser.newContext({ storageState: storageStatePath("sales") });
  const page = await context.newPage();
  try {
    for (const code of codes.splice(0)) {
      try {
        await deleteDraftViaDashboard(page, code);
      } catch (error) {
        console.warn(`Không dọn được nháp ${code}:`, error instanceof Error ? error.message : error);
      }
    }
  } finally {
    await context.close();
  }
}

/** Page đăng nhập theo role khác (sales2, admin), đóng khi test xong. */
export async function pageAs(browser: Browser, role: Role): Promise<{ page: Page; close: () => Promise<void> }> {
  const context = await browser.newContext({ storageState: storageStatePath(role) });
  const page = await context.newPage();
  return { page, close: () => context.close() };
}

/** Gọi API bằng access token của phiên trong page (như frontend), trả status + JSON. */
export async function apiCall(
  page: Page,
  method: string,
  path: string,
  body?: unknown,
): Promise<{ status: number; json: unknown }> {
  if (page.url() === "about:blank") await page.goto("/dashboard");
  return page.evaluate(
    async ({ url, method, body }) => {
      const key = Object.keys(localStorage).find((k) => k.startsWith("CognitoIdentityServiceProvider.") && k.endsWith(".accessToken"));
      const token = key ? localStorage.getItem(key) : null;
      const res = await fetch(url, {
        method,
        headers: { authorization: `Bearer ${token}`, ...(body ? { "content-type": "application/json" } : {}) },
        body: body ? JSON.stringify(body) : undefined,
      });
      const text = await res.text();
      let json: unknown = null;
      try {
        json = text ? JSON.parse(text) : null;
      } catch {
        json = text;
      }
      return { status: res.status, json };
    },
    { url: `${API_URL}${path}`, method, body },
  );
}

/** Status khi tải object qua presign GET của app (200 = còn; 403/404 = không còn). */
export async function objectStatus(page: Page, objectKey: string): Promise<number> {
  const presigned = await apiCall(page, "POST", "/storage/presign", { action: "get", bucket: ATTACHMENTS_BUCKET, objectKey });
  expect(presigned.status, "presign get").toBe(200);
  const url = (presigned.json as { url: string }).url;
  return page.evaluate(async (u) => (await fetch(u)).status, url);
}
