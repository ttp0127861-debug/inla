import { expect } from "@playwright/test";
import { hasAccount, loadAccounts, type Role } from "./accounts.ts";
import { API_URL, apiCall, ATTACHMENTS_BUCKET, session, urlStatus, type Session } from "./client.ts";
import type {
  Contact,
  ContactListResponse,
  ContactResponse,
  Customer,
  CustomerListResponse,
  CustomerResponse,
  HistoryResponse,
  QuotationLanding,
  QuotationLineItemSales,
  QuotationTask,
  Revision,
  TaskInboxResponse,
  WorkflowEvent,
} from "./api/index.ts";

/*
 * Helper dữ liệu chỉ gọi API (chuyển từ `sit/lib/fixtures.ts` và `sit/lib/sale-submit.ts`). Không truy vấn DB.
 */

export const CODE_RE = /QUO-\d{6}-\d{3}-\d{2,3}/;

/** Tiền tố tên SP của mỗi lần chạy, để lọc dữ liệu IT trên dev. */
export const RUN_TAG = `IT-${process.env.GITHUB_RUN_ID || new Date().toISOString().slice(0, 16).replace(/[-:T]/g, "")}`;

/** Message lỗi của response 4xx (`error.message`). */
export const errorMessage = (json: unknown): string => (json as { error?: { message?: string } })?.error?.message ?? "";

export function apiUrl(path: string): string {
  return `${API_URL}${path}`;
}

/* ------------------------------------------------------------------ tài khoản */

/** Case cần tài khoản `sales2` (test.sales2@inla.vn, nhóm SALES). Chưa có thì báo rõ thay vì lỗi đăng nhập. */
export function requireSales2(): void {
  if (!hasAccount("sales2")) {
    throw new Error("Thiếu tài khoản sales2 trong env/dev/.accounts (sales2=test.sales2@inla.vn, nhóm SALES). Tạo tài khoản rồi chạy lại.");
  }
}

/** Phiên của `sales2` (báo thiếu tài khoản trước khi đăng nhập). */
export function sales2Session(): Session {
  requireSales2();
  return session("sales2");
}

export function salesEmail(role: Role = "sales"): string {
  return loadAccounts()[role].email;
}

/* ------------------------------------------------------------------ khách SIT (dùng chung với SIT) */

/** Khách test riêng: tạo một lần, các lần sau dùng lại (dùng chung với bộ SIT). */
export const SIT_CUSTOMER_NAME = "SIT sale-submit";
const SIT_CUSTOMER_TAX_ID = "9999000001";
export const SIT_CONTACTS = [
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

async function listSitContacts(admin: Session, code: string): Promise<Contact[]> {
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
export async function ensureSitCustomer(admin: Session): Promise<SitCustomer> {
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
export async function addTempContact(admin: Session, customerCode: string, fullName: string): Promise<string> {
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
export async function ensureOtherSitCustomer(admin: Session): Promise<SitOtherCustomer> {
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
export async function tryMoveContact(admin: Session, fromCustomerCode: string, contactId: string, toCustomerId: string): Promise<{ status: number; json: unknown }> {
  return apiCall(admin, "PUT", `/customers/${fromCustomerCode}/contacts/${contactId}`, { customerId: toCustomerId, isPrimary: false });
}

export async function setPrimaryContact(admin: Session, customerCode: string, contactId: string): Promise<void> {
  const res = await apiCall(admin, "PUT", `/customers/${customerCode}/contacts/${contactId}`, { isPrimary: true });
  expect(res.status, `PUT isPrimary ${JSON.stringify(res.json)}`).toBe(200);
}

export async function deactivateContact(admin: Session, customerCode: string, contactId: string): Promise<void> {
  const res = await apiCall(admin, "POST", `/customers/${customerCode}/contacts/${contactId}/deactivate`, {});
  expect(res.status, `deactivate contact ${JSON.stringify(res.json)}`).toBe(200);
}

export async function removeSalesRelation(admin: Session, customerCode: string, username: string): Promise<void> {
  const res = await apiCall(admin, "POST", `/customers/${customerCode}/sales/${encodeURIComponent(username)}/remove`, {});
  expect(res.status, `remove relation ${JSON.stringify(res.json)}`).toBe(200);
}

export async function addSalesRelation(admin: Session, customerCode: string, username: string): Promise<void> {
  const res = await apiCall(admin, "POST", `/customers/${customerCode}/sales`, { salesUsername: username });
  expect([201, 409], `add relation ${JSON.stringify(res.json)}`).toContain(res.status);
}

/** Mã báo giá của Sales cho khách SIT ở các trạng thái `statuses`, đọc hết mọi trang (lọc `q` theo tên khách). */
export async function sitQuotationCodes(api: Session, statuses: string[] = ["draft", "qa_rnd_review"]): Promise<Set<string>> {
  const out = new Set<string>();
  for (const status of statuses) {
    for (let p = 1; p <= 50; p += 1) {
      const res = await apiCall(api, "GET", `/quotations?workflowStatus=${status}&q=${encodeURIComponent(SIT_CUSTOMER_NAME)}&page=${p}&pageSize=100`);
      expect(res.status, `GET /quotations ${status} trang ${p}`).toBe(200);
      const rows = (res.json as { quotations: { code: string }[] }).quotations;
      for (const r of rows) out.add(r.code);
      if (rows.length < 100) break;
    }
  }
  return out;
}

/** Duyệt mọi trang của một endpoint danh sách, trả true khi JSON một trang có chứa `needle`. */
export async function anyPageContains(api: Session, path: string, needle: string): Promise<boolean> {
  const sep = path.includes("?") ? "&" : "?";
  for (let p = 1; p <= 50; p += 1) {
    const res = await apiCall(api, "GET", `${path}${sep}page=${p}&pageSize=100`);
    expect(res.status, `GET ${path} trang ${p}`).toBe(200);
    const text = JSON.stringify(res.json);
    if (text.includes(needle)) return true;
    const json = res.json as Record<string, unknown>;
    const rows = Object.values(json).find(Array.isArray) as unknown[] | undefined;
    if (!rows || rows.length < 100) return false;
  }
  return false;
}

/* ------------------------------------------------------------------ khách bất kỳ của Sales (bộ draft) */

type ApiCustomer = { id: string; code: string; name: string };
type ApiContact = { id: string; status: number; isPrimary: boolean };

export async function customersOf(api: Session, query = "status=1&hasPrimaryContact=true&pageSize=100"): Promise<ApiCustomer[]> {
  const res = await apiCall(api, "GET", `/customers?${query}`);
  expect(res.status, "GET /customers").toBe(200);
  return (res.json as { customers: ApiCustomer[] }).customers;
}

export async function contactsOf(api: Session, customerCode: string): Promise<ApiContact[]> {
  const res = await apiCall(api, "GET", `/customers/${encodeURIComponent(customerCode)}/contacts?pageSize=100`);
  expect(res.status, `GET contacts ${customerCode}`).toBe(200);
  return (res.json as { contacts: ApiContact[] }).contacts;
}

/** Khách đang hoạt động của Sales có ít nhất `min` người liên hệ đang hoạt động (dùng cho case thiếu người liên hệ). */
export async function findCustomerWithContacts(api: Session, min: number): Promise<{ code: string; name: string } | null> {
  const list = await apiCall(api, "GET", "/customers?status=1&hasPrimaryContact=true&pageSize=50");
  expect(list.status, "GET /customers").toBe(200);
  for (const c of (list.json as { customers: { code: string; name: string }[] }).customers) {
    const contacts = await apiCall(api, "GET", `/customers/${encodeURIComponent(c.code)}/contacts?status=1&pageSize=100`);
    const active = ((contacts.json as { contacts?: { status: number }[] })?.contacts ?? []).filter((x) => x.status === 1);
    if (active.length >= min) return { code: c.code, name: c.name };
  }
  return null;
}

/** customerId + contactId hợp lệ của Sales (khách đang hoạt động, người liên hệ chính). */
export async function validDraftRefs(api: Session): Promise<{ customerId: string; contactId: string; customerCode: string }> {
  for (const c of await customersOf(api)) {
    const primary = (await contactsOf(api, c.code)).find((x) => x.status === 1 && x.isPrimary);
    if (primary) return { customerId: c.id, contactId: primary.id, customerCode: c.code };
  }
  throw new Error("Sales test cần ít nhất một khách đang hoạt động có người liên hệ chính.");
}

/* ------------------------------------------------------------------ nháp và gửi */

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

/** Một dòng đủ điều kiện gửi, đã gắn tên theo lần chạy. */
export function submittableLine(lineNumber: number, name: string, overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return { ...SUBMITTABLE_LINE, lineNumber, itemName: name, ...overrides };
}

/** Body Lưu nháp tối thiểu hợp lệ (mọi trường dòng đều tùy chọn khi lưu nháp). */
export function draftBody(refs: { customerId: string; contactId: string }, lineItems: unknown[] = [{ lineNumber: 1 }]): Record<string, unknown> {
  return { customerId: refs.customerId, contactId: refs.contactId, lineItems };
}

/** Tạo nháp qua API; trả mã. Nhớ đẩy mã vào `created` / `tracked` để dọn. */
export async function createDraftViaApi(api: Session, body: Record<string, unknown>): Promise<string> {
  const res = await apiCall(api, "POST", "/quotations", body);
  expect(res.status, `POST /quotations ${JSON.stringify(res.json)}`).toBe(201);
  return (res.json as { quotation: { code: string } }).quotation.code;
}

export async function createDraftFor(api: Session, customer: SitCustomer, lines: Record<string, unknown>[], contactId = customer.primaryContactId): Promise<string> {
  const res = await apiCall(api, "POST", "/quotations", { customerId: customer.id, contactId, lineItems: lines });
  expect(res.status, `POST /quotations ${JSON.stringify(res.json)}`).toBe(201);
  return (res.json as { quotation: { code: string } }).quotation.code;
}

export async function submitViaApi(api: Session, code: string): Promise<{ status: number; json: unknown }> {
  return apiCall(api, "POST", `/quotations/${code}/submit`, {});
}

/** Tổng số nháp Sales đang thấy (kiểm request lỗi không tạo nháp). */
export async function draftCount(api: Session): Promise<number> {
  const res = await apiCall(api, "GET", "/quotations?workflowStatus=draft&pageSize=1");
  expect(res.status, "GET /quotations?workflowStatus=draft").toBe(200);
  return (res.json as { total: number }).total;
}

/** Mã các nháp Sales đang có (so trước/sau để tìm nháp sinh ra ngoài ý muốn). */
export async function draftCodes(api: Session): Promise<Set<string>> {
  const res = await apiCall(api, "GET", "/quotations?workflowStatus=draft&pageSize=100");
  expect(res.status).toBe(200);
  return new Set((res.json as { quotations: { code: string }[] }).quotations.map((q) => q.code));
}

const NON_DRAFT_STATUSES = ["qa_rnd_review", "executor_consolidation", "approved", "rejected", "cancelled"];

/**
 * Báo giá không phải nháp của Sales để kiểm 409.
 * Chưa có thì tạo nháp qua API rồi gửi; báo giá này được giữ lại (không xóa được) và các lần chạy sau dùng lại.
 */
export async function nonDraftOf(api: Session): Promise<string> {
  for (const status of NON_DRAFT_STATUSES) {
    const res = await apiCall(api, "GET", `/quotations?workflowStatus=${status}&pageSize=1`);
    expect(res.status, `GET /quotations?workflowStatus=${status}`).toBe(200);
    const row = (res.json as { quotations: { code: string }[] }).quotations[0];
    if (row) return row.code;
  }
  const code = await createDraftViaApi(api, draftBody(await validDraftRefs(api), [SUBMITTABLE_LINE]));
  const submitted = await apiCall(api, "POST", `/quotations/${code}/submit`, {});
  if (submitted.status !== 200) {
    await apiCall(api, "DELETE", `/quotations/${code}`);
    throw new Error(`Không gửi được báo giá mẫu: ${submitted.status} ${JSON.stringify(submitted.json)}`);
  }
  return code;
}

/* ------------------------------------------------------------------ đọc */

/**
 * `GET /quotations/{code}` là màn landing (`QuotationLandingResponse` trong openapi): header báo giá + dòng tóm tắt.
 * KHÔNG có `currentCycle`, `tasks`, `customerSnapshot`, loại chu kỳ hay field mở rộng của dòng:
 * task đọc qua hộp việc (`openTasksOf`), field mở rộng của dòng qua `lineSalesOf`.
 */
export type Detail = QuotationLanding;

export async function readDetail(api: Session, code: string): Promise<Detail> {
  const res = await apiCall(api, "GET", `/quotations/${code}`);
  expect(res.status, `GET /quotations/${code}`).toBe(200);
  return res.json as Detail;
}

/** Như `readDetail` (tên cũ của bộ draft). */
export const readDraft = readDetail;

export async function workflowStatusOf(api: Session, code: string): Promise<string> {
  return (await readDetail(api, code)).quotation.workflowStatus as string;
}

/** `GET …/line-items/{n}/sales`: field mở rộng BM02 của một dòng (`QuotationLineItemSales`). */
export async function lineSalesOf(api: Session, code: string, lineNumber: number): Promise<QuotationLineItemSales> {
  const res = await apiCall(api, "GET", `/quotations/${code}/line-items/${lineNumber}/sales`);
  expect(res.status, `GET line-items/${lineNumber}/sales ${code}`).toBe(200);
  return res.json as QuotationLineItemSales;
}

/**
 * `GET …/line-items/{n}/sales`: 200 = dòng có bản ghi sales; 404 = dòng không còn.
 * `files` = file sales chưa xóa mềm (soft-delete làm file biến khỏi danh sách).
 */
export async function readLineSales(api: Session, code: string, lineNumber: number): Promise<{ status: number; files: string[] }> {
  const res = await apiCall(api, "GET", `/quotations/${code}/line-items/${lineNumber}/sales`);
  const files = ((res.json as { attachments?: { fileName: string }[] } | null)?.attachments ?? []).map((a) => a.fileName).sort();
  return { status: res.status, files };
}

export type OpenTask = QuotationTask;

/**
 * Task của báo giá `code` trong hộp việc `GET /tasks` của phiên `api`, duyệt mọi trang rồi lọc theo mã.
 * Hộp việc lọc theo role (spec delta 2026-12-08 task-inbox-by-role): SALES chỉ thấy `sales_draft` / `sales_closing`
 * trên báo giá của mình; QA, R&D thấy `qa_rnd_review`; EXECUTOR thấy `executor_consolidation`; ADMIN thấy mỗi báo giá
 * một dòng với task mới nhất của vòng hiện tại (kể cả task đã xong). API không có endpoint đọc task theo báo giá.
 */
export async function openTasksOf(api: Session, code: string): Promise<OpenTask[]> {
  const out: OpenTask[] = [];
  for (let p = 1; p <= 50; p += 1) {
    const res = await apiCall(api, "GET", `/tasks?page=${p}&pageSize=100`);
    expect(res.status, `GET /tasks trang ${p}`).toBe(200);
    const json = res.json as TaskInboxResponse;
    for (const row of json.tasks) if (row.quotation.code === code && row.task) out.push(row.task);
    if (p * 100 >= json.total) break;
  }
  return out;
}

/**
 * Task QA + R&D đang mở của báo giá `code`, đọc qua hộp việc của QA (SALES không còn thấy task này từ 2026-12-08).
 * Task trùng (nếu có) hiện thành hai dòng, nên đếm được «đúng 1 task chung». Tham số `_api` giữ để đọc giống chỗ gọi cũ.
 */
export async function qaRndInboxTasksOf(_api: Session, code: string): Promise<OpenTask[]> {
  return openTasksOf(session("qa"), code);
}

export async function revisionsOf(api: Session, code: string): Promise<Revision[]> {
  const res = await apiCall(api, "GET", `/quotations/${code}/revisions`);
  expect(res.status, `GET revisions ${code}`).toBe(200);
  return (res.json as { revisions: Revision[] }).revisions;
}

export async function eventsOf(api: Session, code: string): Promise<WorkflowEvent[]> {
  const res = await apiCall(api, "GET", `/quotations/${code}/history?pageSize=100`);
  expect(res.status, `GET history ${code}`).toBe(200);
  return (res.json as HistoryResponse).events;
}

/**
 * Submit bị từ chối: báo giá vẫn là nháp, chưa chụp snapshot khách/liên hệ, không có revision, không có sự kiện submit.
 * Submit chạy trong một transaction, nên còn draft + không revision + không sự kiện submit là bằng chứng quan sát được
 * qua API rằng không có gì được ghi.
 */
export async function expectStillDraft(api: Session, code: string): Promise<void> {
  const d = await readDetail(api, code);
  expect(d.quotation.workflowStatus, `${code} phải còn draft`).toBe("draft");
  expect(d.quotation.customerId, "còn khách sống (chưa chụp snapshot)").toBeTruthy();
  expect(d.quotation.customerSnapshotId ?? null, "chưa có snapshot khách").toBeNull();
  expect(d.quotation.contactSnapshotId ?? null, "chưa có snapshot liên hệ").toBeNull();
  expect(await revisionsOf(api, code), "không có revision").toHaveLength(0);
  const submits = (await eventsOf(api, code)).filter((e) => e.actionType === "submit");
  expect(submits, "không có sự kiện submit").toHaveLength(0);
}

/**
 * Trạng thái sau submit thành công, đọc qua API (không truy vấn DB): qa_rnd_review, đã chụp snapshot khách và liên hệ,
 * đúng một sự kiện submit draft → qa_rnd_review, task Soạn nháp đã đóng (Sales không còn việc) và đúng 1 task chung
 * QA + R&D `qa_rnd_review` 5 giờ đang mở. Hợp đồng không có field loại chu kỳ; SLA 5 giờ chỉ áp cho chu kỳ `new`
 * (re_submit là 2 giờ), nên số giờ SLA là bằng chứng chu kỳ new đọc được qua API. `api` là phiên Sales chủ.
 */
export async function expectSubmitted(api: Session, code: string): Promise<Detail> {
  const d = await readDetail(api, code);
  expect(d.quotation.workflowStatus).toBe("qa_rnd_review");
  expect(d.quotation.currentCycleId, "có chu kỳ hiện tại").toBeTruthy();
  expect(d.quotation.customerSnapshotId, "đã chụp snapshot khách").toBeTruthy();
  expect(d.quotation.contactSnapshotId, "đã chụp snapshot liên hệ").toBeTruthy();
  const submits = (await eventsOf(api, code)).filter((e) => e.actionType === "submit");
  expect(submits, "đúng một sự kiện submit").toHaveLength(1);
  expect(submits[0]).toMatchObject({ fromStatus: "draft", toStatus: "qa_rnd_review" });
  expect(await openTasksOf(api, code), "task Soạn nháp đã đóng, Sales không còn việc trên báo giá này").toEqual([]);
  const tasks = (await qaRndInboxTasksOf(api, code)).map((t) => [t.taskType, t.slaDurationHours]).sort();
  expect(tasks, "đúng 1 task chung QA + R&D 5 giờ (SLA chu kỳ new)").toEqual([["qa_rnd_review", 5]]);
  return d;
}

/* ------------------------------------------------------------------ S3 qua presign của app */

/**
 * Xin URL presign GET (phải 200). s3 chỉ ký khi báo giá còn và còn dòng attachment khớp, nên muốn kiểm object
 * sau khi dòng/báo giá bị xóa thì lấy URL TRƯỚC khi xóa (hiệu lực 15 phút) rồi hỏi S3 bằng `urlStatus`.
 */
export async function presignGetUrl(api: Session, objectKey: string): Promise<string> {
  const presigned = await apiCall(api, "POST", "/storage/presign", { action: "get", bucket: ATTACHMENTS_BUCKET, objectKey });
  expect(presigned.status, "presign get").toBe(200);
  return (presigned.json as { url: string }).url;
}

/** Status khi tải object qua presign GET của app (200 = còn; 403/404 = không còn). */
export async function objectStatus(api: Session, objectKey: string): Promise<number> {
  return urlStatus(await presignGetUrl(api, objectKey));
}
