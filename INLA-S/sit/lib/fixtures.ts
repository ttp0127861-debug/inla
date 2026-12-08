import { test as base, expect, type Browser, type Page } from "@playwright/test";
import { loadAccounts, storageStatePath, type Role } from "./accounts.ts";
import { loginViaUi } from "./login.ts";
import { NetLog } from "./net.ts";
import type { QuotationLanding } from "./api/index.ts";

export const API_URL = (process.env.SIT_API_URL || "https://0awsflv60a.execute-api.ap-southeast-1.amazonaws.com").replace(/\/$/, "");
export const ATTACHMENTS_BUCKET = process.env.SIT_ATTACHMENTS_BUCKET || "inla-s-dev-quotation-attachments";

type Fixtures = {
  /** Request tới API Gateway và S3 của page mặc định (role sales). */
  net: NetLog;
  /** Mã nháp test đã tạo; cuối test tự xóa qua API (bỏ mã khỏi danh sách nếu test tự xóa). */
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

/**
 * Xóa các nháp còn lại bằng phiên Sales chủ, trong context riêng (page của test có thể đang offline/bị route).
 * Gọi thẳng `DELETE /quotations/{code}` (dưới 1 giây) thay vì qua UI: thao tác xóa trên UI đã có nhóm F kiểm.
 * 204 = đã xóa, 404 = test tự xóa trước đó.
 */
export async function cleanupDrafts(browser: Browser, codes: string[]): Promise<void> {
  if (!codes.length) return;
  const context = await browser.newContext({ storageState: storageStatePath("sales") });
  const page = await context.newPage();
  try {
    for (const code of codes.splice(0)) {
      try {
        const res = await apiCall(page, "DELETE", `/quotations/${code}`);
        if (res.status !== 204 && res.status !== 404) throw new Error(`DELETE trả ${res.status}`);
      } catch (error) {
        console.warn(`Không dọn được nháp ${code}:`, error instanceof Error ? error.message : error);
      }
    }
  } finally {
    await context.close();
  }
}

/** Page đăng nhập theo role khác (admin, director, executor, qa, rnd, accounting), đóng khi test xong. */
export async function pageAs(browser: Browser, role: Role): Promise<{ page: Page; close: () => Promise<void> }> {
  const context = await browser.newContext({ storageState: storageStatePath(role) });
  const page = await context.newPage();
  return { page, close: () => context.close() };
}

/**
 * Đưa page về một trang trống cùng origin với app (route giả `/__sit_blank`, không tải JS của app), để gọi API bằng
 * token trong localStorage mà app không chạy. Page giữ lâu mà để app chạy thì sau 5 phút không thao tác app tự đăng xuất
 * (IdleSessionMonitor): signOut thu hồi refresh token chung của role (mọi phiên cùng storageState), xóa token khỏi
 * localStorage, và mọi phiên khác của role đó bị 401/503 từ đó về sau.
 */
export async function parkOnBlank(page: Page): Promise<void> {
  await page.route("**/__sit_blank", (route) => route.fulfill({ status: 200, contentType: "text/html", body: "<!doctype html><title>SIT</title>" }));
  await page.goto("/__sit_blank");
}

/** Gọi API bằng access token của phiên trong page (như frontend), trả status + JSON. */
/**
 * 503/429 do API Gateway trả (body chỉ có `message`, ví dụ `{"message":"Service Unavailable"}`): Lambda chưa chạy
 * (bị giới hạn đồng thời khi SIT dựng nhiều báo giá song song), gửi lại an toàn. Lỗi do handler trả có `error.code`
 * nên không bị gửi lại.
 */
function isGatewayBusy(res: { status: number; json: unknown }): boolean {
  if (res.status !== 503 && res.status !== 429) return false;
  const json = res.json as { message?: unknown; error?: unknown } | null;
  return !!json && typeof json === "object" && "message" in json && !("error" in json);
}

export async function apiCall(
  page: Page,
  method: string,
  path: string,
  body?: unknown,
): Promise<{ status: number; json: unknown }> {
  let res = await apiCallOnce(page, method, path, body);
  for (let attempt = 1; attempt <= 4 && isGatewayBusy(res); attempt += 1) {
    await new Promise((r) => setTimeout(r, 1000 * 2 ** (attempt - 1)));
    res = await apiCallOnce(page, method, path, body);
  }
  return res;
}

async function apiCallOnce(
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
        signal: AbortSignal.timeout(20_000),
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
  return urlStatus(page, await presignGetUrl(page, objectKey));
}

/**
 * Xin URL presign GET (phải 200). s3 chỉ ký khi báo giá còn và còn dòng attachment khớp, nên muốn kiểm object
 * sau khi dòng/báo giá bị xóa thì lấy URL TRƯỚC khi xóa (hiệu lực 15 phút) rồi hỏi S3 bằng `urlStatus`.
 */
export async function presignGetUrl(page: Page, objectKey: string): Promise<string> {
  const presigned = await apiCall(page, "POST", "/storage/presign", { action: "get", bucket: ATTACHMENTS_BUCKET, objectKey });
  expect(presigned.status, "presign get").toBe(200);
  return (presigned.json as { url: string }).url;
}

/** Status khi GET thẳng URL presign đã có (200 = object còn; 404 = đã xóa). */
export async function urlStatus(page: Page, url: string): Promise<number> {
  return page.evaluate(async (u) => (await fetch(u)).status, url);
}

/** `GET /quotations/{code}` = `QuotationLandingResponse` (type sinh từ openapi). */
type QuotationDetail = QuotationLanding;

/**
 * Thay cho mục D của T19 (truy vấn DB): đọc trạng thái đã lưu qua API.
 * `GET /quotations/{code}` trả dòng và cột khách hàng của báo giá.
 */
export async function readDraft(page: Page, code: string): Promise<QuotationDetail> {
  const res = await apiCall(page, "GET", `/quotations/${code}`);
  expect(res.status, `GET /quotations/${code}`).toBe(200);
  return res.json as QuotationDetail;
}

/**
 * `GET …/line-items/{n}/sales`: 200 = dòng có bản ghi sales; 404 = dòng không còn.
 * `files` = file sales chưa xóa mềm (soft-delete làm file biến khỏi danh sách).
 */
export async function readLineSales(page: Page, code: string, lineNumber: number): Promise<{ status: number; files: string[] }> {
  const res = await apiCall(page, "GET", `/quotations/${code}/line-items/${lineNumber}/sales`);
  const files = ((res.json as { attachments?: { fileName: string }[] } | null)?.attachments ?? []).map((a) => a.fileName).sort();
  return { status: res.status, files };
}

/** Khách đang hoạt động của Sales có ít nhất `min` người liên hệ đang hoạt động (dùng cho case thiếu người liên hệ). */
export async function findCustomerWithContacts(page: Page, min: number): Promise<{ code: string; name: string } | null> {
  const list = await apiCall(page, "GET", "/customers?status=1&hasPrimaryContact=true&pageSize=50");
  expect(list.status, "GET /customers").toBe(200);
  for (const c of (list.json as { customers: { code: string; name: string }[] }).customers) {
    const contacts = await apiCall(page, "GET", `/customers/${encodeURIComponent(c.code)}/contacts?status=1&pageSize=100`);
    const active = ((contacts.json as { contacts?: { status: number }[] })?.contacts ?? []).filter((x) => x.status === 1);
    if (active.length >= min) return { code: c.code, name: c.name };
  }
  return null;
}

/**
 * Gọi API từ Node (`page.request`) bằng access token của phiên trong page, không qua `fetch` của trình duyệt.
 * Dùng cho route không tồn tại: API Gateway trả 404 không kèm header CORS nên `fetch` trong trang báo «Failed to fetch»
 * thay vì cho đọc status.
 */
export async function apiCallDirect(page: Page, method: string, path: string, body?: unknown): Promise<{ status: number; json: unknown }> {
  if (page.url() === "about:blank") await page.goto("/dashboard");
  const token = await page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("CognitoIdentityServiceProvider.") && k.endsWith(".accessToken"));
    return key ? localStorage.getItem(key) : null;
  });
  const res = await page.request.fetch(`${API_URL}${path}`, {
    method,
    headers: { authorization: `Bearer ${token}`, ...(body ? { "content-type": "application/json" } : {}) },
    data: body ? JSON.stringify(body) : undefined,
    timeout: 20_000,
  });
  const text = await res.text();
  let json: unknown = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = text;
  }
  return { status: res.status(), json };
}

/** Gọi API không kèm token (kiểm API Gateway trả 401). */
export async function apiNoAuth(page: Page, method: string, path: string, body?: unknown): Promise<number> {
  if (page.url() === "about:blank") await page.goto("/");
  return page.evaluate(
    async ({ url, method, body }) =>
      (
        await fetch(url, {
          method,
          headers: body ? { "content-type": "application/json" } : {},
          body: body ? JSON.stringify(body) : undefined,
        })
      ).status,
    { url: `${API_URL}${path}`, method, body },
  );
}

type ApiCustomer = { id: string; code: string; name: string };
type ApiContact = { id: string; status: number; isPrimary: boolean };

export async function customersOf(page: Page, query = "status=1&hasPrimaryContact=true&pageSize=100"): Promise<ApiCustomer[]> {
  const res = await apiCall(page, "GET", `/customers?${query}`);
  expect(res.status, "GET /customers").toBe(200);
  return (res.json as { customers: ApiCustomer[] }).customers;
}

export async function contactsOf(page: Page, customerCode: string): Promise<ApiContact[]> {
  const res = await apiCall(page, "GET", `/customers/${encodeURIComponent(customerCode)}/contacts?pageSize=100`);
  expect(res.status, `GET contacts ${customerCode}`).toBe(200);
  return (res.json as { contacts: ApiContact[] }).contacts;
}

/** customerId + contactId hợp lệ của Sales (khách đang hoạt động, người liên hệ chính). */
export async function validDraftRefs(page: Page): Promise<{ customerId: string; contactId: string; customerCode: string }> {
  for (const c of await customersOf(page)) {
    const primary = (await contactsOf(page, c.code)).find((x) => x.status === 1 && x.isPrimary);
    if (primary) return { customerId: c.id, contactId: primary.id, customerCode: c.code };
  }
  throw new Error("Sales test cần ít nhất một khách đang hoạt động có người liên hệ chính.");
}

/** Body Lưu nháp tối thiểu hợp lệ (mọi trường dòng đều tùy chọn khi lưu nháp). */
export function draftBody(refs: { customerId: string; contactId: string }, lineItems: unknown[] = [{ lineNumber: 1 }]): Record<string, unknown> {
  return { customerId: refs.customerId, contactId: refs.contactId, lineItems };
}

/** Tạo nháp qua API (dùng cho case không cần UI); trả mã. Nhớ đẩy mã vào `created` để dọn. */
export async function createDraftViaApi(page: Page, body: Record<string, unknown>): Promise<string> {
  const res = await apiCall(page, "POST", "/quotations", body);
  expect(res.status, `POST /quotations ${JSON.stringify(res.json)}`).toBe(201);
  return (res.json as { quotation: { code: string } }).quotation.code;
}

/** Tổng số nháp Sales đang thấy (kiểm request lỗi không tạo nháp). */
export async function draftCount(page: Page): Promise<number> {
  const res = await apiCall(page, "GET", "/quotations?workflowStatus=draft&pageSize=1");
  expect(res.status, "GET /quotations?workflowStatus=draft").toBe(200);
  return (res.json as { total: number }).total;
}

const NON_DRAFT_STATUSES = ["qa_rnd_review", "executor_consolidation", "director_review", "approved", "rejected", "cancelled"];

/** Một dòng đủ điều kiện gửi (app `validateSalesLineRow` + DB `assert_quotation_submitted_rules`). */
export const SUBMITTABLE_LINE = {
  lineNumber: 1,
  itemName: "SIT báo giá đã gửi (giữ lại cho H7, I8)",
  quantity: 1000,
  quantityUnit: "/đơn hàng",
  innerLengthMm: 300,
  innerWidthMm: 200,
  innerHeightMm: 150,
  outerLengthMm: 320,
  outerWidthMm: 220,
  outerHeightMm: 170,
  productionVolume: 5000,
  productionVolumeUnit: "/tháng",
  layerCount: 3,
  fluteType: "B",
  boxCategory: "Thùng",
  boxStyle: "Thùng A1",
  paperStructure1: "Mặt Kraft 150 gsm",
  paperStructure2: "Sóng B 115 gsm",
  paperStructure3: "Lót Test 135 gsm",
  burstWithDriverNote: "10",
  compressionStrengthNote: "5",
  productWeightG: 250,
  printColorCount: 0,
  moistureResistance: "Không chống thấm",
  laminationKind: "Không cán màng",
  outerCoating: "Không",
  outerCoatingSpec: "Không",
  unitsPerBundle: 50,
  deliveryLocation: "Kho khách hàng",
};

/**
 * Báo giá không phải nháp của Sales để kiểm 409 / màn sửa bị khóa.
 * Chưa có thì tạo nháp qua API rồi gửi; báo giá này được giữ lại (không xóa được) và các lần chạy sau dùng lại.
 */
export async function nonDraftOf(page: Page): Promise<string> {
  for (const status of NON_DRAFT_STATUSES) {
    const res = await apiCall(page, "GET", `/quotations?workflowStatus=${status}&pageSize=1`);
    expect(res.status, `GET /quotations?workflowStatus=${status}`).toBe(200);
    const row = (res.json as { quotations: { code: string }[] }).quotations[0];
    if (row) return row.code;
  }
  const code = await createDraftViaApi(page, draftBody(await validDraftRefs(page), [SUBMITTABLE_LINE]));
  const submitted = await apiCall(page, "POST", `/quotations/${code}/submit`, {});
  if (submitted.status !== 200) {
    await apiCall(page, "DELETE", `/quotations/${code}`);
    throw new Error(`Không gửi được báo giá mẫu: ${submitted.status} ${JSON.stringify(submitted.json)}`);
  }
  return code;
}

/**
 * Phiên đăng nhập mới (token riêng), không dùng phiên lưu sẵn. Dùng cho test làm app đăng xuất
 * (401): `signOut()` có thể thu hồi refresh token, không được đụng phiên dùng chung của các test khác.
 */
export async function freshSession(browser: Browser, role: Role): Promise<{ page: Page; close: () => Promise<void> }> {
  const context = await browser.newContext({ storageState: { cookies: [], origins: [] } });
  const page = await context.newPage();
  await loginViaUi(page, loadAccounts()[role]);
  return { page, close: () => context.close() };
}

/** Mã các nháp Sales đang có (so trước/sau để tìm nháp sinh ra ngoài ý muốn). */
export async function draftCodes(page: Page): Promise<Set<string>> {
  const res = await apiCall(page, "GET", "/quotations?workflowStatus=draft&pageSize=100");
  expect(res.status).toBe(200);
  return new Set((res.json as { quotations: { code: string }[] }).quotations.map((q) => q.code));
}
