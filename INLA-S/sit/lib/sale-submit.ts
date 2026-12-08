import { expect, type Browser, type Locator, type Page } from "@playwright/test";
import { hasAccount, loadAccounts, storageStatePath, type Role } from "./accounts.ts";
import { apiCall, API_URL, pageAs, parkOnBlank, SUBMITTABLE_LINE, test as base } from "./fixtures.ts";
import { expandLine, lineField, lineNumberOf, lineRow, submitButton } from "./app.ts";
import type {
  Contact,
  ContactListResponse,
  ContactResponse,
  Customer,
  CustomerListResponse,
  CustomerResponse,
  QuotationLanding,
  QuotationLineItemSales,
  QuotationTask,
  Revision,
  HistoryResponse,
  TaskInboxResponse,
  WorkflowEvent,
} from "./api/index.ts";

export { expect };

/** Khách SIT riêng của sale-submit: tạo một lần, các lần sau dùng lại (không tạo thêm). */
export const SIT_CUSTOMER_NAME = "SIT sale-submit";
const SIT_CUSTOMER_TAX_ID = "9999000001";
const SIT_CONTACTS = [
  { fullName: "SIT Liên hệ chính", phone: "0900000001", isPrimary: true },
  { fullName: "SIT Liên hệ phụ", phone: "0900000002", isPrimary: false },
];

export type SitCustomer = {
  id: string;
  code: string;
  name: string;
  primaryContactId: string;
  secondContactId: string;
};

type Fixtures = {
  /**
   * Mã báo giá của test (nháp hoặc đã gửi). Cuối test: nháp thì Sales chủ xóa, đã gửi thì ADMIN cancel.
   * Báo giá đã gửi không xóa được, nên mọi mã phải được đẩy vào đây.
   */
  tracked: string[];
};

export const test = base.extend<Fixtures>({
  tracked: async ({ browser }, use) => {
    const codes: string[] = [];
    await use(codes);
    await cleanupTracked(browser, codes);
  },
});

/** Dọn: GET bằng Sales chủ để biết trạng thái (mọi mã trong `tracked` đều do `sales` tạo). Nháp → DELETE, còn lại → ADMIN cancel. */
export async function cleanupTracked(browser: Browser, codes: string[]): Promise<void> {
  if (!codes.length) return;
  const sales = await pageAs(browser, "sales");
  const admin = await pageAs(browser, "admin");
  try {
    // Dọn song song (tối đa 6 mã cùng lúc): mỗi mã là 1 GET + 1 DELETE/cancel. Đỗ trang trống trước để các lệnh song song
    // không cùng điều hướng (apiCall tự mở /dashboard khi trang còn trống).
    await Promise.all([parkOnBlank(sales.page), parkOnBlank(admin.page)]);
    const queue = [...new Set(codes.splice(0))];
    const one = async (code: string) => {
      try {
        const got = await apiCall(sales.page, "GET", `/quotations/${code}`);
        if (got.status === 404) return;
        const status = (got.json as { quotation?: { workflowStatus?: string } })?.quotation?.workflowStatus;
        if (status === "draft") {
          await apiCall(sales.page, "DELETE", `/quotations/${code}`);
        } else if (status !== "cancelled") {
          const res = await apiCall(admin.page, "POST", `/quotations/${code}/cancel`, {});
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
  } finally {
    await sales.close();
    await admin.close();
  }
}

/** Case cần tài khoản `sales2` (test.sales2@inla.vn, nhóm SALES). Chưa có thì báo rõ thay vì lỗi đăng nhập. */
export function requireSales2(): void {
  if (!hasAccount("sales2")) {
    throw new Error("Thiếu tài khoản sales2 trong env/dev/.accounts (sales2=test.sales2@inla.vn, nhóm SALES). Tạo tài khoản rồi chạy lại.");
  }
}

export async function pageAsSales2(browser: Browser): Promise<{ page: Page; close: () => Promise<void> }> {
  requireSales2();
  return pageAs(browser, "sales2");
}

export function salesEmail(role: Role = "sales"): string {
  return loadAccounts()[role].email;
}

/* ------------------------------------------------------------------ khách SIT */

async function listSitContacts(admin: Page, code: string): Promise<Contact[]> {
  const res = await apiCall(admin, "GET", `/customers/${encodeURIComponent(code)}/contacts?pageSize=100`);
  expect(res.status, `GET contacts ${code}`).toBe(200);
  return (res.json as ContactListResponse).contacts;
}

/**
 * Khách SIT ở trạng thái chuẩn: đang hoạt động, 2 liên hệ đang hoạt động (1 chính), quan hệ với `sales` đang hiệu lực.
 * Có rồi thì dùng lại và đưa về trạng thái chuẩn (các case nhóm E, F có thể làm đổi). Chưa có thì tạo.
 *
 * Liên hệ đã khóa KHÔNG mở lại được (API không có activate, PUT không nhận `status`, liên hệ khóa không làm chính được),
 * nên chỉ xét liên hệ đang hoạt động theo tên; thiếu thì tạo liên hệ mới cùng tên. Case cần khóa liên hệ dùng
 * liên hệ tạm (`addTempContact`), không khóa hai liên hệ cố định.
 */
export async function ensureSitCustomer(admin: Page): Promise<SitCustomer> {
  const found = await apiCall(admin, "GET", `/customers?q=${encodeURIComponent(SIT_CUSTOMER_NAME)}&pageSize=50`);
  expect(found.status, "GET /customers").toBe(200);
  const rows = (found.json as CustomerListResponse).customers;
  // SS-C2 đổi tên tạm thành `SIT sale-submit <marker>`; lần chạy bị ngắt giữa chừng thì đưa tên về đây.
  let customer: Customer | undefined = rows.find((c) => c.name === SIT_CUSTOMER_NAME) ?? rows.find((c) => c.name.startsWith(`${SIT_CUSTOMER_NAME} `));
  if (customer && customer.name !== SIT_CUSTOMER_NAME) {
    const renamed = await apiCall(admin, "PUT", `/customers/${customer.code}`, { name: SIT_CUSTOMER_NAME });
    expect(renamed.status, `PUT tên khách SIT ${JSON.stringify(renamed.json)}`).toBe(200);
    customer = { ...customer, name: SIT_CUSTOMER_NAME };
  }
  if (!customer) {
    const created = await apiCall(admin, "POST", "/customers", {
      customerType: "business",
      name: SIT_CUSTOMER_NAME,
      taxId: SIT_CUSTOMER_TAX_ID,
      province: "Hà Nội",
      phone: "0900000000",
      contacts: SIT_CONTACTS,
    });
    expect(created.status, `POST /customers ${JSON.stringify(created.json)}`).toBe(201);
    customer = (created.json as CustomerResponse).customer;
  }
  if (customer.status !== 1) {
    expect((await apiCall(admin, "POST", `/customers/${customer.code}/activate`, {})).status).toBe(200);
  }
  const activeNamed = async (fullName: string) =>
    (await listSitContacts(admin, customer!.code)).find((c) => c.fullName === fullName && c.status === 1);
  // Liên hệ phụ trước (tạo không phải chính), liên hệ chính sau: PUT isPrimary=true hạ liên hệ chính cũ (kể cả liên hệ tạm).
  for (const wanted of [SIT_CONTACTS[1]!, SIT_CONTACTS[0]!]) {
    let row = await activeNamed(wanted.fullName);
    if (!row) {
      const res = await apiCall(admin, "POST", `/customers/${customer.code}/contacts`, { ...wanted, isPrimary: false });
      expect(res.status, `POST contact ${wanted.fullName} ${JSON.stringify(res.json)}`).toBe(201);
      row = await activeNamed(wanted.fullName);
    }
    if (row && wanted.isPrimary && !row.isPrimary) {
      const res = await apiCall(admin, "PUT", `/customers/${customer.code}/contacts/${row.id}`, { isPrimary: true });
      expect(res.status, `PUT contact ${wanted.fullName} ${JSON.stringify(res.json)}`).toBe(200);
    }
  }
  const rel = await apiCall(admin, "POST", `/customers/${customer.code}/sales`, { salesUsername: salesEmail("sales") });
  expect([201, 409], `add sales relation ${JSON.stringify(rel.json)}`).toContain(rel.status);

  const primary = await activeNamed(SIT_CONTACTS[0]!.fullName);
  const second = await activeNamed(SIT_CONTACTS[1]!.fullName);
  expect(primary?.isPrimary, "liên hệ chính của khách SIT").toBe(true);
  expect(second, "liên hệ phụ của khách SIT").toBeTruthy();
  return { id: customer.id, code: customer.code, name: customer.name, primaryContactId: primary!.id, secondContactId: second!.id };
}

/** Thêm liên hệ tạm (đang hoạt động, không phải chính) cho case cần khóa liên hệ; trả id. Liên hệ tạm bị khóa sau case. */
export async function addTempContact(admin: Page, customerCode: string, fullName: string): Promise<string> {
  const res = await apiCall(admin, "POST", `/customers/${customerCode}/contacts`, { fullName, phone: "0900000009", isPrimary: false });
  expect(res.status, `POST contact tạm ${JSON.stringify(res.json)}`).toBe(201);
  return (res.json as ContactResponse).contact.id;
}

/** Khách SIT thứ hai «SIT sale-submit khác»: chỉ để có liên hệ thuộc khách khác (SS-E contact-*). Không gán quan hệ với Sales. */
export const SIT_OTHER_CUSTOMER_NAME = "SIT sale-submit khác";
const SIT_OTHER_TAX_ID = "9999000002";
const SIT_OTHER_CONTACT = { fullName: "SIT Liên hệ khách khác", phone: "0900000003", isPrimary: true };

export type SitOtherCustomer = { id: string; code: string; contactId: string };

/** Khách thứ hai đang hoạt động, có liên hệ chính «SIT Liên hệ khách khác» đang hoạt động. Có rồi thì dùng lại; chưa có thì ADMIN tạo. */
export async function ensureOtherSitCustomer(admin: Page): Promise<SitOtherCustomer> {
  const found = await apiCall(admin, "GET", `/customers?q=${encodeURIComponent(SIT_OTHER_CUSTOMER_NAME)}&pageSize=50`);
  expect(found.status, "GET /customers").toBe(200);
  let customer: Customer | undefined = (found.json as CustomerListResponse).customers.find((c) => c.name === SIT_OTHER_CUSTOMER_NAME);
  if (!customer) {
    const created = await apiCall(admin, "POST", "/customers", {
      customerType: "business",
      name: SIT_OTHER_CUSTOMER_NAME,
      taxId: SIT_OTHER_TAX_ID,
      province: "Hà Nội",
      phone: "0900000000",
      contacts: [SIT_OTHER_CONTACT],
    });
    expect(created.status, `POST /customers ${JSON.stringify(created.json)}`).toBe(201);
    customer = (created.json as CustomerResponse).customer;
  }
  if (customer.status !== 1) {
    expect((await apiCall(admin, "POST", `/customers/${customer.code}/activate`, {})).status).toBe(200);
  }
  const activeNamed = async () =>
    (await listSitContacts(admin, customer!.code)).find((c) => c.fullName === SIT_OTHER_CONTACT.fullName && c.status === 1);
  let contact = await activeNamed();
  if (!contact) {
    const res = await apiCall(admin, "POST", `/customers/${customer.code}/contacts`, SIT_OTHER_CONTACT);
    expect(res.status, `POST contact ${JSON.stringify(res.json)}`).toBe(201);
    contact = await activeNamed();
  }
  expect(contact, "liên hệ của khách SIT thứ hai").toBeTruthy();
  return { id: customer.id, code: customer.code, contactId: contact!.id };
}

/** ADMIN thử chuyển liên hệ sang khách khác (`UpdateContactRequest.customerId`, không làm liên hệ chính ở khách đích); trả kết quả để case tự kiểm. */
export async function tryMoveContact(admin: Page, fromCustomerCode: string, contactId: string, toCustomerId: string): Promise<{ status: number; json: unknown }> {
  return apiCall(admin, "PUT", `/customers/${fromCustomerCode}/contacts/${contactId}`, { customerId: toCustomerId, isPrimary: false });
}

export async function setPrimaryContact(admin: Page, customerCode: string, contactId: string): Promise<void> {
  const res = await apiCall(admin, "PUT", `/customers/${customerCode}/contacts/${contactId}`, { isPrimary: true });
  expect(res.status, `PUT isPrimary ${JSON.stringify(res.json)}`).toBe(200);
}

export async function deactivateContact(admin: Page, customerCode: string, contactId: string): Promise<void> {
  const res = await apiCall(admin, "POST", `/customers/${customerCode}/contacts/${contactId}/deactivate`, {});
  expect(res.status, `deactivate contact ${JSON.stringify(res.json)}`).toBe(200);
}

/** Mã báo giá của Sales cho khách SIT ở các trạng thái `statuses`, đọc hết mọi trang (lọc `q` theo tên khách). */
export async function sitQuotationCodes(page: Page, statuses: string[] = ["draft", "qa_rnd_review"]): Promise<Set<string>> {
  const out = new Set<string>();
  for (const status of statuses) {
    for (let p = 1; p <= 50; p += 1) {
      const res = await apiCall(page, "GET", `/quotations?workflowStatus=${status}&q=${encodeURIComponent(SIT_CUSTOMER_NAME)}&page=${p}&pageSize=100`);
      expect(res.status, `GET /quotations ${status} trang ${p}`).toBe(200);
      const rows = (res.json as { quotations: { code: string }[] }).quotations;
      for (const r of rows) out.add(r.code);
      if (rows.length < 100) break;
    }
  }
  return out;
}

/** Duyệt mọi trang của một endpoint danh sách, trả true khi JSON một trang có chứa `needle`. */
export async function anyPageContains(page: Page, path: string, needle: string): Promise<boolean> {
  const sep = path.includes("?") ? "&" : "?";
  for (let p = 1; p <= 50; p += 1) {
    const res = await apiCall(page, "GET", `${path}${sep}page=${p}&pageSize=100`);
    expect(res.status, `GET ${path} trang ${p}`).toBe(200);
    const text = JSON.stringify(res.json);
    if (text.includes(needle)) return true;
    const json = res.json as Record<string, unknown>;
    const rows = Object.values(json).find(Array.isArray) as unknown[] | undefined;
    if (!rows || rows.length < 100) return false;
  }
  return false;
}

/** Banner lỗi của form báo giá (`SalesFormNotice` tone error: role=alert, data-testid `quote-error`). */
export function errorBanner(page: Page): Locator {
  return page.getByTestId("quote-error");
}

export async function removeSalesRelation(admin: Page, customerCode: string, username: string): Promise<void> {
  const res = await apiCall(admin, "POST", `/customers/${customerCode}/sales/${encodeURIComponent(username)}/remove`, {});
  expect(res.status, `remove relation ${JSON.stringify(res.json)}`).toBe(200);
}

export async function addSalesRelation(admin: Page, customerCode: string, username: string): Promise<void> {
  const res = await apiCall(admin, "POST", `/customers/${customerCode}/sales`, { salesUsername: username });
  expect([201, 409], `add relation ${JSON.stringify(res.json)}`).toContain(res.status);
}

/* ------------------------------------------------------------------ dữ liệu qua API */

/** Một dòng đủ điều kiện gửi, đã gắn tên theo lần chạy. */
export function submittableLine(lineNumber: number, name: string, overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return { ...SUBMITTABLE_LINE, lineNumber, itemName: name, ...overrides };
}

/**
 * Dòng đủ điều kiện gửi (frontend và backend dùng chung một bộ rule: phủ bì ≥ 2 chiều, sản lượng, thùng/bó, TC lớp phủ ngoài).
 * Dùng cho nháp tạo qua API rồi mở màn sửa bấm «Lưu & xử lý».
 */
export function uiReadyLine(lineNumber: number, name: string, overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return submittableLine(lineNumber, name, overrides);
}

export async function createDraftFor(page: Page, customer: SitCustomer, lines: Record<string, unknown>[], contactId = customer.primaryContactId): Promise<string> {
  const res = await apiCall(page, "POST", "/quotations", { customerId: customer.id, contactId, lineItems: lines });
  expect(res.status, `POST /quotations ${JSON.stringify(res.json)}`).toBe(201);
  return (res.json as { quotation: { code: string } }).quotation.code;
}

export async function submitViaApi(page: Page, code: string): Promise<{ status: number; json: unknown }> {
  return apiCall(page, "POST", `/quotations/${code}/submit`, {});
}

/**
 * `GET /quotations/{code}` là màn landing (`QuotationLandingResponse` trong openapi): header báo giá + dòng tóm tắt.
 * KHÔNG có `currentCycle`, `tasks`, `customerSnapshot`, loại chu kỳ hay field mở rộng của dòng (số màu, cờ pallet…):
 * task đọc qua `openTasksOf`, field mở rộng của dòng qua `lineSalesOf`.
 */
type Detail = QuotationLanding;

export async function readDetail(page: Page, code: string): Promise<Detail> {
  const res = await apiCall(page, "GET", `/quotations/${code}`);
  expect(res.status, `GET /quotations/${code}`).toBe(200);
  return res.json as Detail;
}

/** `GET …/line-items/{n}/sales`: field mở rộng BM02 của một dòng (`QuotationLineItemSales`). */
export async function lineSalesOf(page: Page, code: string, lineNumber: number): Promise<QuotationLineItemSales> {
  const res = await apiCall(page, "GET", `/quotations/${code}/line-items/${lineNumber}/sales`);
  expect(res.status, `GET line-items/${lineNumber}/sales ${code}`).toBe(200);
  return res.json as QuotationLineItemSales;
}

export type OpenTask = QuotationTask;

/**
 * Task của báo giá `code` trong hộp việc `GET /tasks` của phiên `page`, duyệt mọi trang rồi lọc theo mã.
 * Hộp việc lọc theo role (spec delta 2026-12-08 task-inbox-by-role): SALES chỉ thấy `sales_draft` / `sales_closing`
 * trên báo giá của mình; QA, R&D thấy `qa_rnd_review`; EXECUTOR thấy `executor_consolidation`; ADMIN thấy mỗi báo giá
 * một dòng với task mới nhất của vòng hiện tại (kể cả task đã xong). API không có endpoint đọc task theo báo giá.
 */
export async function openTasksOf(page: Page, code: string): Promise<OpenTask[]> {
  const out: OpenTask[] = [];
  for (let p = 1; p <= 50; p += 1) {
    const res = await apiCall(page, "GET", `/tasks?page=${p}&pageSize=100`);
    expect(res.status, `GET /tasks trang ${p}`).toBe(200);
    const json = res.json as TaskInboxResponse;
    for (const row of json.tasks) if (row.quotation.code === code && row.task) out.push(row.task);
    if (p * 100 >= json.total) break;
  }
  return out;
}

/**
 * Task QA + R&D đang mở của báo giá `code`, đọc qua hộp việc của QA (SALES không còn thấy task này từ 2026-12-08).
 * Task trùng (nếu có) hiện thành hai dòng, nên đếm được «đúng 1 task chung».
 */
export async function qaRndInboxTasksOf(page: Page, code: string): Promise<OpenTask[]> {
  const browser = page.context().browser();
  expect(browser, "page phải thuộc một browser").toBeTruthy();
  // Nạp động: prepare.ts import ngược sale-submit.ts.
  const { rolePage } = await import("./prepare.ts");
  return openTasksOf(await rolePage(browser!, "qa"), code);
}

export async function revisionsOf(page: Page, code: string): Promise<Revision[]> {
  const res = await apiCall(page, "GET", `/quotations/${code}/revisions`);
  expect(res.status, `GET revisions ${code}`).toBe(200);
  return (res.json as { revisions: Revision[] }).revisions;
}

export async function eventsOf(page: Page, code: string): Promise<WorkflowEvent[]> {
  const res = await apiCall(page, "GET", `/quotations/${code}/history?pageSize=100`);
  expect(res.status, `GET history ${code}`).toBe(200);
  return (res.json as HistoryResponse).events;
}

/**
 * Submit bị từ chối: báo giá vẫn là nháp, chưa chụp snapshot khách/liên hệ, không có revision, không có sự kiện submit.
 * Task của nháp không đọc được qua API (hộp việc chỉ gồm bước đang chạy); submit chạy trong một transaction,
 * nên còn draft + không revision + không sự kiện submit là bằng chứng quan sát được qua API rằng không có gì được ghi.
 */
export async function expectStillDraft(page: Page, code: string): Promise<void> {
  const d = await readDetail(page, code);
  expect(d.quotation.workflowStatus, `${code} phải còn draft`).toBe("draft");
  expect(d.quotation.customerId, "còn khách sống (chưa chụp snapshot)").toBeTruthy();
  expect(d.quotation.customerSnapshotId ?? null, "chưa có snapshot khách").toBeNull();
  expect(d.quotation.contactSnapshotId ?? null, "chưa có snapshot liên hệ").toBeNull();
  expect(await revisionsOf(page, code), "không có revision").toHaveLength(0);
  const submits = (await eventsOf(page, code)).filter((e) => e.actionType === "submit");
  expect(submits, "không có sự kiện submit").toHaveLength(0);
}

/**
 * Trạng thái sau submit thành công, đọc qua API (không truy vấn DB): qa_rnd_review, đã chụp snapshot khách và liên hệ,
 * đúng một sự kiện submit draft → qa_rnd_review, và đúng 1 task chung QA + R&D `qa_rnd_review` 5 giờ đang mở.
 * Hợp đồng không có field loại chu kỳ; SLA 5 giờ chỉ áp cho chu kỳ `new` (re_submit là 2 giờ, xem backend sla.js),
 * nên số giờ SLA là bằng chứng chu kỳ new đọc được qua API.
 */
export async function expectSubmitted(page: Page, code: string): Promise<Detail> {
  const d = await readDetail(page, code);
  expect(d.quotation.workflowStatus).toBe("qa_rnd_review");
  expect(d.quotation.currentCycleId, "có chu kỳ hiện tại").toBeTruthy();
  expect(d.quotation.customerSnapshotId, "đã chụp snapshot khách").toBeTruthy();
  expect(d.quotation.contactSnapshotId, "đã chụp snapshot liên hệ").toBeTruthy();
  const submits = (await eventsOf(page, code)).filter((e) => e.actionType === "submit");
  expect(submits, "đúng một sự kiện submit").toHaveLength(1);
  expect(submits[0]).toMatchObject({ fromStatus: "draft", toStatus: "qa_rnd_review" });
  expect(await openTasksOf(page, code), "task Soạn nháp đã đóng, Sales không còn việc trên báo giá này").toEqual([]);
  const tasks = (await qaRndInboxTasksOf(page, code)).map((t) => [t.taskType, t.slaDurationHours]).sort();
  expect(tasks, "đúng 1 task chung QA + R&D 5 giờ (SLA chu kỳ new)").toEqual([["qa_rnd_review", 5]]);
  return d;
}

/* ------------------------------------------------------------------ điền form BM02 qua UI */

export type LineSpec = {
  name: string;
  quantity: string;
  quantityUnit?: string;
  productionVolume?: string;
  productionVolumeUnit?: string;
  /** Lọt lòng [dài, rộng, cao]; bỏ trống nếu chỉ nhập phủ bì. */
  inner?: [string, string, string];
  outer?: [string, string, string];
  layerCount?: "2" | "3" | "5" | "7";
  flute?: string;
  boxCategory?: string;
  boxStyle: string;
  /** Kết cấu giấy theo từng lớp; đúng `layerCount` phần tử. */
  paper: string[];
  burst: string;
  compression: string;
  weight: string;
  printColors?: string;
  inkBand?: string;
  moisture?: string;
  moistureTc?: string;
  lamination?: string;
  laminationTc?: string;
  outerCoating: string;
  outerCoatingTc?: string;
  delivery: string;
  note?: string;
  /** Thùng/bó (bắt buộc ở frontend). */
  unitsPerBundle: string;
  strapped?: boolean;
  /** Bó/pallet (bắt buộc khi chất pallet). */
  bundlesPerPallet?: string;
};

/**
 * Dòng hợp lệ tối thiểu theo rule submit của frontend (`bm02LineItems.ts`), backend dùng cùng rule: sản lượng, ít nhất 2 chiều
 * phủ bì, thùng/bó, TC lớp phủ ngoài và các ô bắt buộc. Lọt lòng không bắt buộc ở cả hai bên.
 */
export function validLineSpec(name: string, overrides: Partial<LineSpec> = {}): LineSpec {
  return {
    name,
    quantity: "1000",
    productionVolume: "5000",
    outer: ["320", "220", "170"],
    unitsPerBundle: "50",
    layerCount: "3",
    flute: "B",
    boxStyle: "Thùng A1",
    paper: ["Mặt Kraft 150 gsm", "Sóng B 115 gsm", "Lót Test 135 gsm"],
    burst: "10",
    compression: "5",
    weight: "250",
    outerCoating: "Không",
    outerCoatingTc: "Không",
    delivery: "Kho khách hàng",
    ...overrides,
  };
}

/** Phần chi tiết của dòng đã mở (hàng ngay sau dòng tóm tắt). */
export function detailOf(page: Page, index: number): Locator {
  return lineRow(page, index).locator("xpath=following-sibling::tr[1]");
}

/**
 * Điền một dòng SKU qua UI: ô trên bảng tóm tắt, rồi mở dòng và điền phần chi tiết.
 * Chỉ thao tác thật trên giao diện; không gọi API.
 */
export async function fillLineViaUi(page: Page, index: number, spec: LineSpec): Promise<void> {
  const n = await lineNumberOf(page, index);
  const f = (name: string) => lineField(page, n, name);
  await f("itemName").fill(spec.name);
  await f("quantity").fill(spec.quantity);
  if (spec.quantityUnit) await f("quantityUnit").selectOption(spec.quantityUnit);
  if (spec.productionVolume) await f("productionVolume").fill(spec.productionVolume);
  if (spec.productionVolumeUnit) await f("productionVolumeUnit").selectOption(spec.productionVolumeUnit);
  const dims = async (kind: "inner" | "outer", v?: [string, string, string]) => {
    if (!v) return;
    await f(`${kind}LengthMm`).fill(v[0]);
    await f(`${kind}WidthMm`).fill(v[1]);
    await f(`${kind}HeightMm`).fill(v[2]);
  };
  await dims("inner", spec.inner);
  await dims("outer", spec.outer);
  if (spec.layerCount) await f("layerCount").selectOption(spec.layerCount);
  if (spec.flute) await f("fluteType").selectOption(spec.flute);

  await expandLine(page, index);
  if (spec.boxCategory) {
    await f("boxCategory").click();
    await page.getByRole("listbox", { name: "Loại thùng" }).getByRole("button", { name: new RegExp(`^${spec.boxCategory}`) }).click();
  }
  await f("boxStyle").fill(spec.boxStyle);
  for (const [i, text] of spec.paper.entries()) await f(`paperLayer${i + 1}`).fill(text);
  await f("burst").fill(spec.burst);
  await f("compression").fill(spec.compression);
  await f("productWeightG").fill(spec.weight);
  if (spec.printColors) await f("printColorCount").selectOption(spec.printColors);
  if (spec.inkBand) await f("inkCoverageBand").selectOption(spec.inkBand);
  if (spec.moisture) await f("moistureResistance").selectOption(spec.moisture);
  if (spec.moistureTc) await f("moistureResistanceTc").fill(spec.moistureTc);
  if (spec.lamination) await f("lamination").selectOption(spec.lamination);
  if (spec.laminationTc) await f("laminationTc").fill(spec.laminationTc);
  await f("outerCoating").fill(spec.outerCoating);
  if (spec.outerCoatingTc) await f("outerCoatingTc").fill(spec.outerCoatingTc);
  await f("unitsPerBundle").fill(spec.unitsPerBundle);
  if (spec.strapped) {
    await f("palletStackStrapped").check();
    await f("bundlesPerPallet").fill(spec.bundlesPerPallet ?? "10");
  }
  await f("deliveryLocation").fill(spec.delivery);
  if (spec.note) await f("salesLineNote").fill(spec.note);
}

/** Chọn khách SIT trên form tạo mới (và liên hệ nếu cần chọn tay). `contactName` để chọn liên hệ cụ thể. */
export async function openNewFormForSitCustomer(page: Page, contactName?: string): Promise<void> {
  await page.goto("/quotations/new");
  const customer = page.getByTestId("quote-customer");
  await expect(customer).toBeEnabled();
  await customer.click();
  await customer.fill(SIT_CUSTOMER_NAME);
  await page.getByRole("option").filter({ hasText: SIT_CUSTOMER_NAME }).first().click();
  const select = page.getByTestId("quote-contact");
  await expect(select).toBeVisible({ timeout: 15_000 });
  if (contactName) await select.selectOption({ label: contactName });
  else await select.selectOption({ label: SIT_CONTACTS[0]!.fullName });
  await expect(page.getByRole("button", { name: "Thêm dòng SKU" })).toBeVisible();
}

/** Bấm "Lưu & xử lý" và chờ sang màn xem `/quotations/{code}`; trả mã. */
export async function submitAndWait(page: Page, timeout = 45_000): Promise<string> {
  await submitButton(page).click();
  await expect(page).toHaveURL(/\/quotations\/QUO-\d{6}-\d{3}-\d{2,3}$/, { timeout });
  return page.url().match(/QUO-\d{6}-\d{3}-\d{2,3}/)![0];
}

/** Khách SIT dùng cho cả file spec: chuẩn bị (hoặc tạo) trong beforeAll, trả hàm đọc. */
export function useSitCustomer(): () => SitCustomer {
  let value: SitCustomer | undefined;
  test.beforeAll(async ({ browser }) => {
    test.setTimeout(60_000);
    const admin = await pageAs(browser, "admin");
    try {
      value = await ensureSitCustomer(admin.page);
    } finally {
      await admin.close();
    }
  });
  return () => {
    if (!value) throw new Error("Chưa chuẩn bị được khách SIT.");
    return value;
  };
}

/** Dọn các mã dùng chung giữa nhiều test của một file (tạo trong beforeAll). */
export function cleanupAfterAll(codes: string[]): void {
  test.afterAll(async ({ browser }) => {
    // Hook dùng timeout của case (20 giây ở qa, rnd); dọn nhiều mã cần lâu hơn.
    test.setTimeout(300_000);
    await cleanupTracked(browser, codes);
  });
}

export function apiUrl(path: string): string {
  return `${API_URL}${path}`;
}

export { storageStatePath, submitButton };
